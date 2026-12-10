const $ = id => document.getElementById(id);
const clean = s => (s || '').replace(/[\\/:*?"<>|]/g, '_').replace(/[. ]+$/, '').trim();

// Угадывает название открытого чата (выполняется на странице Max).
function guessChatName() {
  let best = null, bestScore = 0;
  for (const el of document.querySelectorAll('*')) {
    if (el.scrollHeight <= el.clientHeight + 50) continue;
    if (!/(auto|scroll|overlay)/.test(getComputedStyle(el).overflowY)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 250 || r.height < 200) continue;
    const score = r.width * r.height * (r.left > 100 ? 2 : 1);
    if (score > bestScore) { bestScore = score; best = el; }
  }
  if (best) {
    const r = best.getBoundingClientRect();
    const c = [...document.querySelectorAll('h1,h2,h3,[class*="title" i],[class*="name" i]')].find(e => {
      const b = e.getBoundingClientRect(), t = (e.textContent || '').trim();
      return t && t.length < 80 && b.height > 0 && b.bottom <= r.top + 5 && b.left >= r.left - 20;
    });
    if (c) return c.textContent.trim();
  }
  return document.title.replace(/\s*[-|–].*$/, '').trim() || 'Чат Max';
}

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !/max\.ru/i.test(tab.url)) { $('notMax').hidden = false; return; }

  $('form').hidden = false;
  const input = $('folder');
  const sync = () => { $('pathName').textContent = clean(input.value) || 'Чат Max'; };
  input.addEventListener('input', sync);

  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: guessChatName });
    input.value = clean(res && res.result) || 'Чат Max';
  } catch (e) { input.value = 'Чат Max'; }
  sync();
  input.focus(); input.select();

  const start = async () => {
    $('go').disabled = true;
    const folder = clean(input.value) || 'Чат Max';
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: f => { window.__maxPhotoFolder = f; }, args: [folder] });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      window.close();
    } catch (e) {
      $('err').textContent = 'Не получилось запустить: ' + e.message;
      $('err').hidden = false;
      $('go').disabled = false;
    }
  };
  $('go').onclick = start;
  input.addEventListener('keydown', e => { if (e.key === 'Enter') start(); });
})();
