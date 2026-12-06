/* Guest console: quota-bound generation with a device-local history. */
// Old bookmarks pointed at / with a login token in the hash; keep them working
// by handing the token to the admin entry instead of silently dropping it.
if (/^#token=/.test(location.hash)) location.replace('/admin' + location.hash);

const STORAGE_KEY = 'c2a_guest_tasks_v1';
const POLL_MS = 2000;
const POLL_LIMIT = 150;

const $ = id => document.getElementById(id);
const promptEl = $('prompt');
const modelEl = $('model');
const sizeEl = $('size');
const imageEl = $('image');
const generateEl = $('generate');
const quotaEl = $('quota');
const messageEl = $('message');
const resultCard = $('result-card');
const resultEl = $('result');
const historyEl = $('history');
const clearEl = $('clear');

let busy = false;

function localTasks() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value.filter(id => typeof id === 'string').slice(0, 60) : [];
  } catch {
    return [];
  }
}

function saveLocalTasks(ids) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids.slice(0, 60)));
  } catch {
    // A full or blocked storage simply means no local history on this device.
  }
}

function rememberTask(id) {
  const ids = localTasks().filter(item => item !== id);
  ids.unshift(id);
  saveLocalTasks(ids);
}

function forgetTask(id) {
  saveLocalTasks(localTasks().filter(item => item !== id));
}

function showMessage(text) {
  messageEl.textContent = text || '';
  messageEl.hidden = !text;
}

function setQuota(quota) {
  if (!quota) return;
  quotaEl.textContent = `今日剩余 ${quota.remaining} / ${quota.limit} 张`;
}

async function request(url, options = {}) {
  const response = await fetch(url, {credentials: 'same-origin', ...options, headers: {'Content-Type': 'application/json', ...(options.headers || {})}});
  let body = {};
  try {
    body = await response.json();
  } catch {
    throw new Error('服务返回了无法识别的内容');
  }
  if (!response.ok) {
    const error = new Error(body.error || '请求失败');
    if (body.quota) error.quota = body.quota;
    throw error;
  }
  return body;
}

async function readImageFile(file) {
  if (!file) return '';
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('参考图片仅支持 PNG、JPEG、WebP');
  if (file.size > 6 * 1024 * 1024) throw new Error('参考图片不能超过 6MB');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

function renderResult(task) {
  const file = (task.files || [])[0];
  resultCard.hidden = false;
  resultEl.className = 'g-result';
  resultEl.replaceChildren();
  if (!file) {
    const note = document.createElement('p');
    note.className = 'g-empty';
    note.textContent = task.status === 'failed' ? '生成失败，可以调整提示词后重试。' : '正在生成，结果会显示在这里。';
    resultEl.append(note);
    return;
  }
  const img = document.createElement('img');
  img.src = file.url;
  img.alt = '生成结果';
  const links = document.createElement('div');
  links.className = 'g-result-links';
  const link = document.createElement('a');
  link.href = file.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = '在新标签打开原图';
  links.append(link);
  resultEl.append(img, links);
}

async function poll(taskId) {
  for (let i = 0; i < POLL_LIMIT; i += 1) {
    const task = await request(`/guest-api/tasks/${taskId}`);
    setQuota(task.quota);
    renderResult(task);
    if (['succeeded', 'partial', 'failed', 'interrupted'].includes(task.status)) {
      if (task.status === 'failed') showMessage('生成失败，已保留记录，可以重试。');
      await renderHistory();
      return task;
    }
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
  }
  showMessage('生成仍在后台进行，稍后刷新本机记录查看。');
  return null;
}

async function generate() {
  if (busy) return;
  busy = true;
  generateEl.disabled = true;
  showMessage('');
  try {
    const prompt = promptEl.value.trim();
    if (!prompt) throw new Error('请填写提示词');
    const image = await readImageFile(imageEl.files && imageEl.files[0]);
    resultCard.hidden = false;
    resultEl.replaceChildren();
    const note = document.createElement('p');
    note.className = 'g-empty';
    note.textContent = '正在提交…';
    resultEl.append(note);
    const body = {prompt, model: modelEl.value, size: sizeEl.value};
    if (image) body.image = image;
    const reply = await request('/guest-api/generate', {method: 'POST', body: JSON.stringify(body)});
    setQuota(reply.quota);
    rememberTask(reply.taskId);
    await poll(reply.taskId);
  } catch (error) {
    if (error.quota) setQuota(error.quota);
    showMessage(error.message);
    if (resultCard.hidden === false && !resultEl.childElementCount) resultCard.hidden = true;
  } finally {
    busy = false;
    generateEl.disabled = false;
  }
}

async function renderHistory() {
  const ids = localTasks();
  if (!ids.length) {
    historyEl.replaceChildren();
    const empty = document.createElement('p');
    empty.className = 'g-empty';
    empty.textContent = '还没有记录。生成成功后会自动出现在这里。';
    historyEl.append(empty);
    return;
  }
  const cards = [];
  for (const id of ids) {
    try {
      const task = await request(`/guest-api/tasks/${id}`);
      const file = (task.files || [])[0];
      if (!file) continue;
      const figure = document.createElement('figure');
      const img = document.createElement('img');
      img.src = file.url;
      img.alt = '历史生成结果';
      img.loading = 'lazy';
      const caption = document.createElement('figcaption');
      caption.textContent = new Date(task.createdAt).toLocaleString();
      figure.append(img, caption);
      cards.push(figure);
    } catch (error) {
      if (error.message.includes('任务不存在')) forgetTask(id);
    }
  }
  historyEl.replaceChildren(...cards);
  if (!cards.length) {
    const empty = document.createElement('p');
    empty.className = 'g-empty';
    empty.textContent = '还没有可显示的记录。';
    historyEl.append(empty);
  }
}

async function refreshQuota() {
  try {
    const reply = await request('/guest-api/quota');
    setQuota(reply.quota);
  } catch (error) {
    quotaEl.textContent = '额度暂时不可用';
  }
}

generateEl.addEventListener('click', generate);
clearEl.addEventListener('click', () => {
  saveLocalTasks([]);
  renderHistory();
});

refreshQuota();
renderHistory();