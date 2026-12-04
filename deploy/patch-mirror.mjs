#!/usr/bin/env node
/**
 * Deployment patch, part 2: optional GitHub mirror for the runtime downloader.
 *
 *  P6 lib/platform-backend.js  rewrite Node fetch downloads through C2A_GITHUB_MIRROR_PREFIX
 *  P7 lib/platform-backend.js  let that mirror host pass the trusted-host check
 *
 * Both default to off, so an image built without the variables keeps upstream
 * behaviour. Applied after deploy-patch.mjs and before the Docker build.
 */
import fs from 'node:fs';

const file = 'lib/platform-backend.js';
let src = fs.readFileSync(file, 'utf8');

const a1 = `export async function downloadAsset(url,filename,{maxBytes=50000000,sha256='',fetcher=globalThis.fetch,proxy=downloadProxy(),runner=spawn,onSpawn}={}){
  checkedDownloadUrl(url);`;
const b1 = `function mirrorRewrite(url){
  const prefix=process.env.C2A_GITHUB_MIRROR_PREFIX||'';
  if(!prefix)return url;
  const checked=checkedDownloadUrl(url);
  return new URL(String(prefix).replace(/\\/+$/,'')+'/'+checked.href);
}
export async function downloadAsset(url,filename,{maxBytes=50000000,sha256='',fetcher=globalThis.fetch,proxy=downloadProxy(),runner=spawn,onSpawn}={}){
  checkedDownloadUrl(url);`;

const a2 = `      const response=await fetcher(url,{redirect:'follow',signal:AbortSignal.timeout(180000)});
      if(!response.ok||!response.body)throw Error(\`下载失败 HTTP \${response.status}: \${url}\`);
      checkedDownloadUrl(response.url||url);`;
const b2 = `      const effective=proxy?url:mirrorRewrite(url);
      const response=await fetcher(effective,{redirect:'follow',signal:AbortSignal.timeout(180000)});
      if(!response.ok||!response.body)throw Error(\`下载失败 HTTP \${response.status}: \${effective}\`);
      // deploy-patch P7: allow hosts added through C2A_TRUSTED_DOWNLOAD_HOSTS (empty = upstream behaviour)
      const extraHosts=(process.env.C2A_TRUSTED_DOWNLOAD_HOSTS||'').split(',').map(x=>x.trim()).filter(Boolean);
      {const u=new URL(response.url||effective);if(u.protocol!=='https:'||u.username||u.password||u.port||!(DOWNLOAD_HOSTS.has(u.hostname)||extraHosts.includes(u.hostname)))throw Error('下载地址必须是受信任的 HTTPS 地址');}`;

for (const [name, from, to] of [['P6 mirror rewrite', a1, b1], ['P7 trusted hosts', a2, b2]]) {
  const first = src.indexOf(from);
  if (first < 0) throw new Error(`anchor not found: ${name}`);
  if (src.indexOf(from, first + 1) >= 0) throw new Error(`anchor hit multiple: ${name}`);
  src = src.slice(0, first) + to + src.slice(first + from.length);
  console.log('OK', name);
}
fs.writeFileSync(file, src);
console.log('[deploy-patch] mirror patches applied');
