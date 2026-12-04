#!/usr/bin/env node
/**
 * Deployment patch, applied once to a clean checkout before the image build.
 *
 * The upstream app targets a single local machine: the admin web server and the
 * Python API bind 127.0.0.1, and Host/Origin checks only accept loopback. Serving
 * it behind a TLS reverse proxy needs the changes below. Every switch is driven
 * by environment variables and defaults to the upstream behaviour, so an image
 * built without those variables behaves exactly like upstream.
 *
 *  P1 lib/platform-backend.js   port probe follows C2A_BIND_API
 *  P2 lib/platform-backend.js   uvicorn --host comes from C2A_BIND_API (default 127.0.0.1)
 *  P3 lib/platform-backend.js   inject UV_DEFAULT_INDEX / UV_PYTHON_INSTALL_MIRROR mirrors
 *  P4 lib/standalone-server.js  listen host from C2A_BIND_WEB; Host allowlist adds
 *                               C2A_ALLOWED_HOSTS; same-origin set adds C2A_PUBLIC_ORIGIN;
 *                               session cookie gains Secure when C2A_COOKIE_SECURE=1
 *  P5 src/client/dashboard.js   baseUrl falls back to the page origin (build.mjs copies
 *                               this into web/dashboard.js, so the source must be patched)
 *
 * Each replacement must match exactly once, otherwise the build fails. A failed
 * build is preferred over shipping an image with stale local-only behaviour.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

function patch(rel, edits) {
  const file = path.join(root, rel);
  let src = fs.readFileSync(file, 'utf8');
  for (const [name, from, to] of edits) {
    const first = src.indexOf(from);
    if (first < 0) throw new Error(`[deploy-patch] ${rel} :: ${name} :: anchor not found`);
    if (src.indexOf(from, first + 1) >= 0) throw new Error(`[deploy-patch] ${rel} :: ${name} :: anchor matched more than once`);
    src = src.slice(0, first) + to + src.slice(first + from.length);
    console.log(`[deploy-patch] OK ${rel} :: ${name}`);
  }
  fs.writeFileSync(file, src);
}

// ---- P1: port probe follows the bind address ----
patch('lib/platform-backend.js', [[
  'P1 checkPortFree bind',
  `export function checkPortFree(port){return new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',e=>reject(Error(\`端口 \${port} 不可用：\${e.code||e.message}\`)));s.listen({host:'127.0.0.1',port,exclusive:true},()=>s.close(resolve));});}`,
  `export function checkPortFree(port){const bind=process.env.C2A_BIND_API||'127.0.0.1';return new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',e=>reject(Error(\`端口 \${port} 不可用：\${e.code||e.message}\`)));s.listen({host:bind,port,exclusive:true},()=>s.close(resolve));});}`,
]]);

// ---- P2: uvicorn bind address ----
patch('lib/platform-backend.js', [[
  'P2 uvicorn host',
  `const args=['run','--no-sync','uvicorn','dsh_backend_entry:app','--host','127.0.0.1','--port',String(this.port),'--no-access-log'];`,
  `const args=['run','--no-sync','uvicorn','dsh_backend_entry:app','--host',(process.env.C2A_BIND_API||'127.0.0.1'),'--port',String(this.port),'--no-access-log'];`,
]]);

// ---- P3: package mirrors, injected only when the variables are set ----
patch('lib/platform-backend.js', [[
  'P3 uv mirrors',
  `    return {...env,UV_PROJECT_ENVIRONMENT:path.join(this.paths.source,'.venv'),`,
  `    if(process.env.C2A_PIP_INDEX_URL)env.UV_DEFAULT_INDEX=process.env.C2A_PIP_INDEX_URL;
    if(process.env.C2A_PYTHON_INSTALL_MIRROR)env.UV_PYTHON_INSTALL_MIRROR=process.env.C2A_PYTHON_INSTALL_MIRROR;
    return {...env,UV_PROJECT_ENVIRONMENT:path.join(this.paths.source,'.venv'),`,
]]);

// ---- P4: make the standalone server public-facing (purely additive) ----
patch('lib/standalone-server.js', [
  [
    'P4a listen host',
    `        server.listen({host: '127.0.0.1', port: Number(webPort), exclusive: true}, () => {`,
    `        server.listen({host: (process.env.C2A_BIND_WEB || '127.0.0.1'), port: Number(webPort), exclusive: true}, () => {`,
  ],
  [
    'P4b host allowlist',
    `      if (!origin || req.headers.host !== new URL(origin).host) throw fault('无效的本机 Host', 403);`,
    `      // deploy-patch P4b: C2A_ALLOWED_HOSTS (comma separated) admits the proxy Host; empty = loopback only
      const extraHosts = (process.env.C2A_ALLOWED_HOSTS || '').split(',').map(x => x.trim()).filter(Boolean);
      if (!origin || (req.headers.host !== new URL(origin).host && !extraHosts.includes(req.headers.host))) throw fault('无效的本机 Host', 403);`,
  ],
  [
    'P4c api cross-site gate',
    `        if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') throw fault('禁止跨站管理请求', 403);`,
    `        // deploy-patch P4c: same-origin set adds C2A_PUBLIC_ORIGIN (the browser Origin is the TLS domain)
        const publicOrigin = (process.env.C2A_PUBLIC_ORIGIN || '').replace(/\\/+$/, '');
        if ((req.headers.origin && req.headers.origin !== origin && !(publicOrigin && req.headers.origin === publicOrigin)) || req.headers['sec-fetch-site'] === 'cross-site') throw fault('禁止跨站管理请求', 403);`,
  ],
  [
    'P4d requirePost origin',
    `    if (req.headers.origin !== origin) throw fault('只允许管理页面的同源请求', 403);`,
    `    // deploy-patch P4d: accept C2A_PUBLIC_ORIGIN as same origin
    {
      const po = (process.env.C2A_PUBLIC_ORIGIN || '').replace(/\\/+$/, '');
      if (req.headers.origin !== origin && !(po && req.headers.origin === po)) throw fault('只允许管理页面的同源请求', 403);
    }`,
  ],
  [
    'P4e cookie secure',
    `HttpOnly; SameSite=Strict; Path=/`,
    `HttpOnly; SameSite=Strict\${process.env.C2A_COOKIE_SECURE === '1' ? '; Secure' : ''}; Path=/`,
  ],
]);

// ---- P5: dashboard baseUrl follows the page origin ----
patch('src/client/dashboard.js', [[
  'P5 default url',
  `  const DEFAULT_URL=options.baseUrl||'http://127.0.0.1:38650';`,
  `  const DEFAULT_URL=options.baseUrl||((globalThis.location&&location.origin&&location.origin!=='null'&&/^https?:/.test(location.origin))?location.origin:'http://127.0.0.1:38650');`,
]]);

console.log('[deploy-patch] all patches applied');
