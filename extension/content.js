// Запускается на странице web.max.ru по кнопке расширения.
// Долистывает чат до начала, собирает все фото с датой и временем и отправляет их на скачивание.
(async () => {
  'use strict';
  if (window.__maxPhotoDlRunning) return;
  window.__maxPhotoDlRunning = true;

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pad = n => String(n).padStart(2, '0');
  const MONTHS = [/^янв/, /^фев/, /^мар/, /^апр/, /^ма[йя]/, /^июн/, /^июл/, /^авг/, /^сен/, /^окт/, /^ноя/, /^дек/];
  const WEEKDAYS = [/^воскр/, /^понед/, /^втор/, /^сред/, /^четв/, /^пятн/, /^субб/];
  const TIME_RE = /(?:^|\s)(\d{1,2}):(\d{2})$/;

  let stopped = false;
  let scroller = null, reverse = false, carryDate = null;
  const found = new Map(); // src -> {src, date, time}
  const folder = window.__maxPhotoFolder || 'Чат Max';

  // ---------- карточка прогресса (в Shadow DOM, чтобы стили Max её не трогали) ----------
  document.getElementById('max-photo-card')?.remove();
  const host = document.createElement('div');
  host.id = 'max-photo-card';
  host.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    :host { all: initial; }
    .card {
      --bg:#fff; --fg:#16171a; --muted:#8a8f98; --track:#eceef2; --line:rgba(0,0,0,.06);
      --a1:#5b5ff5; --a2:#7c4dff; --ok:#30a46c; --err:#e5484d;
      box-sizing: border-box; width: 300px; padding: 16px; border-radius: 16px; background: var(--bg); color: var(--fg);
      box-shadow: 0 10px 30px rgba(16,18,27,.14), 0 0 0 1px var(--line);
      font: 13px/1.45 Inter, "Segoe UI", system-ui, -apple-system, sans-serif; -webkit-font-smoothing: antialiased;
      animation: in .25s ease-out;
    }
    @media (prefers-color-scheme: dark) {
      .card { --bg:#1d1e22; --fg:#f1f2f4; --muted:#8b9099; --track:#2c2e34; --line:rgba(255,255,255,.07); box-shadow: 0 10px 30px rgba(0,0,0,.45), 0 0 0 1px var(--line); }
    }
    @keyframes in { from { opacity:0; transform: translateY(8px); } }
    .top { display:flex; align-items:center; gap:10px; }
    .dot { width:28px; height:28px; border-radius:9px; flex:none; display:grid; place-items:center;
           background: linear-gradient(135deg, var(--a1), var(--a2)); color:#fff; }
    .dot svg { width:16px; height:16px; }
    .titles { flex:1; min-width:0; }
    .title { font-size:14px; font-weight:600; letter-spacing:-.01em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .sub { color:var(--muted); font-size:12px; }
    .x { border:0; background:none; color:var(--muted); cursor:pointer; padding:4px; border-radius:6px; line-height:0; }
    .x:hover { background: var(--track); color: var(--fg); }
    .x svg { width:14px; height:14px; }
    .bar { height:4px; border-radius:4px; background:var(--track); margin:14px 0 10px; overflow:hidden; position:relative; }
    .fill { position:absolute; inset:0 auto 0 0; width:0; border-radius:4px; background: linear-gradient(90deg, var(--a1), var(--a2)); transition: width .3s ease; }
    .bar.indet .fill { width:35%; animation: slide 1.2s ease-in-out infinite; }
    @keyframes slide { from { left:-35%; } to { left:100%; } }
    .bar.done .fill { width:100%; background: var(--ok); }
    .row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .count { font-variant-numeric: tabular-nums; color: var(--muted); font-size:12px; }
    .count b { color: var(--fg); font-weight:600; }
    .btn { border:0; border-radius:8px; padding:6px 12px; font: inherit; font-size:12px; font-weight:600; cursor:pointer;
           background: var(--track); color: var(--fg); transition: opacity .15s; }
    .btn:hover { opacity:.8; }
    .btn.primary { background: linear-gradient(135deg, var(--a1), var(--a2)); color:#fff; }
    .err { color: var(--err); }
    [hidden] { display:none !important; }
  </style>
  <div class="card">
    <div class="top">
      <div class="dot" id="icon"></div>
      <div class="titles">
        <div class="title" id="title">Подготовка…</div>
        <div class="sub" id="sub"></div>
      </div>
      <button class="x" id="close" title="Закрыть"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>
    </div>
    <div class="bar indet" id="bar"><div class="fill" id="fill"></div></div>
    <div class="row">
      <div class="count" id="count">Найдено фото: <b>0</b></div>
      <button class="btn" id="stop">Остановить</button>
      <button class="btn primary" id="open" hidden>Открыть папку</button>
    </div>
  </div>`;
  document.documentElement.appendChild(host);

  const ICON_DL = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v8M4.5 6.5L8 10l3.5-3.5M3 13.5h10"/></svg>';
  const ICON_OK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7"/></svg>';
  const $ = id => root.getElementById(id);
  $('icon').innerHTML = ICON_DL;
  $('sub').textContent = 'Загрузки / ' + folder;

  const ui = {
    title: t => { $('title').textContent = t; },
    count: html => { $('count').innerHTML = html; },
    progress: p => { const b = $('bar'); if (p == null) { b.className = 'bar indet'; $('fill').style.width = ''; } else { b.className = 'bar'; $('fill').style.width = Math.round(p * 100) + '%'; } },
    done: (title, html, isError) => {
      $('bar').className = isError ? 'bar' : 'bar done';
      $('fill').style.width = isError ? '0' : '100%';
      $('icon').innerHTML = isError ? '!' : ICON_OK;
      $('icon').style.background = isError ? 'var(--err)' : 'var(--ok)';
      $('icon').style.fontWeight = '700';
      ui.title(title); ui.count(html);
      $('stop').hidden = true; $('open').hidden = isError;
    }
  };
  $('stop').onclick = () => { stopped = true; $('stop').textContent = 'Сохраняю найденное…'; $('stop').disabled = true; };
  $('close').onclick = () => { stopped = true; host.remove(); };
  $('open').onclick = () => chrome.runtime.sendMessage({ type: 'max-photo-open-folder' });
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c); };

  // ---------- даты и время ----------
  function parseDateLabel(raw) {
    const t = (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!t || t.length > 30) return null;
    const now = new Date();
    const mk = d => ({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() });
    if (t === 'сегодня') return mk(now);
    if (t === 'вчера') { const d = new Date(now); d.setDate(d.getDate() - 1); return mk(d); }
    let m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
    if (m) { let y = +m[3]; if (y < 100) y += 2000; return { y, m: +m[2], d: +m[1] }; }
    m = t.match(/^(\d{1,2}) ([а-яё]+)(?: (\d{4}))?(?: г\.?)?$/);
    if (m) {
      const mi = MONTHS.findIndex(r => r.test(m[2]));
      if (mi < 0) return null;
      let y = m[3] ? +m[3] : now.getFullYear();
      if (!m[3] && new Date(y, mi, +m[1]) > now) y -= 1;
      return { y, m: mi + 1, d: +m[1] };
    }
    const wi = WEEKDAYS.findIndex(r => r.test(t));
    if (wi >= 0 && !t.includes(' ')) {
      const d = new Date(now);
      do { d.setDate(d.getDate() - 1); } while (d.getDay() !== wi);
      return mk(d);
    }
    return null;
  }

  const leaves = el => [...el.querySelectorAll('*')].filter(e => e.children.length === 0);

  function findTime(img) {
    let el = img.parentElement;
    for (let i = 0; el && el !== scroller && i < 12; i++, el = el.parentElement) {
      const dt = el.querySelector('time[datetime]');
      if (dt) {
        const d = new Date(dt.getAttribute('datetime'));
        if (!isNaN(d)) return { h: d.getHours(), min: d.getMinutes(), date: { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() } };
      }
      for (const leaf of leaves(el)) {
        const txt = (leaf.textContent || '').trim();
        if (txt.length > 20) continue;
        const m = txt.match(TIME_RE);
        if (m) return { h: +m[1], min: +m[2] };
      }
    }
    return null;
  }

  // ---------- окно переписки и прокрутка ----------
  function findScroller() {
    let best = null, bestScore = 0;
    for (const el of document.querySelectorAll('*')) {
      if (el.scrollHeight <= el.clientHeight + 50) continue;
      if (!/(auto|scroll|overlay)/.test(getComputedStyle(el).overflowY)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 250 || r.height < 200) continue;
      const score = r.width * r.height * (r.left > 100 ? 2 : 1); // переписка обычно справа и шире списка чатов
      if (score > bestScore) { bestScore = score; best = el; }
    }
    return best;
  }
  const atTop = () => reverse ? Math.abs(scroller.scrollTop) >= scroller.scrollHeight - scroller.clientHeight - 2 : scroller.scrollTop <= 2;
  const atBottom = () => reverse ? scroller.scrollTop >= -2 : scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;

  // ---------- сбор фото ----------
  function scan() {
    const sr = scroller.getBoundingClientRect();
    const labels = leaves(scroller).map(el => ({ el, date: parseDateLabel(el.textContent) })).filter(l => l.date);
    for (const img of scroller.querySelectorAll('img')) {
      const src = img.currentSrc || img.src;
      if (!src || src.startsWith('data:')) continue;
      const r = img.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) continue; // отсекаем аватарки и эмодзи
      let date = null;
      for (const l of labels) {
        if (l.el.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING) date = l.date; else break;
      }
      date = date || carryDate;
      const time = findTime(img);
      if (time && time.date) date = time.date;
      const prev = found.get(src);
      if (!prev) found.set(src, { src, date, time });
      else { if (!prev.date && date) prev.date = date; if (!prev.time && time) prev.time = time; }
    }
    const above = labels.filter(l => l.el.getBoundingClientRect().top < sr.top + sr.height * 0.3);
    if (above.length) carryDate = above[above.length - 1].date;
  }

  function fileBase(it) {
    const d = it.date ? `${it.date.y}-${pad(it.date.m)}-${pad(it.date.d)}` : 'без_даты';
    const t = it.time ? `${pad(it.time.h)}-${pad(it.time.min)}` : 'без_времени';
    return `${d}_${t}`;
  }
  function guessExt(url) {
    const m = url.match(/\.(jpe?g|png|webp|gif|heic)(?:[?#]|$)/i);
    return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';
  }
  async function blobToDataUrl(src) {
    const blob = await (await fetch(src)).blob();
    return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
  }
  const sendDownload = (url, filename) => new Promise(res =>
    chrome.runtime.sendMessage({ type: 'max-photo-download', url, filename }, r => res(r || { ok: false, error: chrome.runtime.lastError?.message })));
  const countHtml = () => `Найдено фото: <b>${found.size}</b>`;

  // ---------- основной ход ----------
  try {
    scroller = findScroller();
    if (!scroller) { ui.done('Чат не найден', 'Откройте переписку и запустите снова', true); return; }

    const saved = scroller.scrollTop;
    scroller.scrollTop = -50; reverse = scroller.scrollTop < 0; scroller.scrollTop = saved;

    // 1. Подгружаем историю до самого начала
    ui.title('Загружаю историю чата');
    let stable = 0, lastH = -1;
    while (stable < 4 && !stopped) {
      scroller.scrollTop = reverse ? -scroller.scrollHeight : 0;
      await sleep(1200);
      scan();
      if (scroller.scrollHeight === lastH && atTop()) stable++; else { stable = 0; lastH = scroller.scrollHeight; }
      ui.count(countHtml());
    }

    // 2. Листаем сверху вниз и собираем фото с датами
    ui.title('Ищу фото');
    carryDate = null;
    while (!stopped) {
      await sleep(700);
      scan();
      ui.count(countHtml());
      if (atBottom()) break;
      const before = scroller.scrollTop;
      scroller.scrollTop += scroller.clientHeight * 0.6;
      if (scroller.scrollTop === before) break;
    }

    if (!found.size) { ui.done('Фото не найдены', 'В этом чате нет фото или они не загрузились', true); return; }

    // 3. Скачиваем
    ui.title('Скачиваю');
    $('stop').hidden = true;
    const used = new Set();
    let ok = 0, fail = 0, i = 0;
    for (const it of found.values()) {
      i++;
      ui.progress((i - 1) / found.size);
      ui.count(`<b>${i}</b> из ${found.size}`);
      try {
        const url = it.src.startsWith('blob:') ? await blobToDataUrl(it.src) : it.src;
        const base = fileBase(it), ext = guessExt(it.src);
        let name = `${base}.${ext}`, k = 2;
        while (used.has(name)) name = `${base} (${k++}).${ext}`;
        used.add(name);
        const r = await sendDownload(url, `${folder}/${name}`);
        if (r.ok) ok++; else { fail++; console.warn('[MaxPhoto]', r.error, it.src); }
      } catch (e) { fail++; console.warn('[MaxPhoto]', e); }
      await sleep(150);
    }
    ui.done('Готово', `Сохранено <b>${ok}</b> ${plural(ok, 'фото', 'фото', 'фото')}` + (fail ? ` · <span class="err">ошибок: ${fail}</span>` : ''), ok === 0);
  } catch (e) {
    ui.done('Ошибка', e.message, true);
  } finally {
    window.__maxPhotoDlRunning = false;
  }
})();
