// «Max — фото из чата»: кнопка у каждого сообщения с фото.
// Наводите курсор на сообщение → кнопка со стрелкой → отмечаете снимки → «Скачать».
// Папка = подпись сообщения, файлы = дата и время сообщения (2026-12-03_11-13_1.jpg).
(() => {
  'use strict';
  if (window.__maxPhotoPicker) return;
  window.__maxPhotoPicker = true;

  const MIN_SIZE = 80;                 // меньше — аватарки, эмодзи, стикеры
  const TIME_RE = /^(\d{1,2}):(\d{2})$/;
  const MONTHS = [/^янв/, /^фев/, /^мар/, /^апр/, /^ма[йя]/, /^июн/, /^июл/, /^авг/, /^сен/, /^окт/, /^ноя/, /^дек/];
  const WEEKDAYS = [/^воскр/, /^понед/, /^втор/, /^сред/, /^четв/, /^пятн/, /^субб/];
  const pad = n => String(n).padStart(2, '0');
  const leaves = el => [...el.querySelectorAll('*')].filter(e => e.children.length === 0);
  const text = el => (el.textContent || '').trim().replace(/\s+/g, ' ');

  // ---------- разбор страницы ----------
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

  function isPhoto(img) {
    const src = img.currentSrc || img.src;
    if (!src || src.startsWith('data:')) return false;
    if (img.closest('#max-photo-ui')) return false;
    const r = img.getBoundingClientRect();
    return r.width >= MIN_SIZE && r.height >= MIN_SIZE;
  }
  const photosIn = el => {
    const seen = new Set();
    return [...el.querySelectorAll('img')].filter(isPhoto).filter(img => {
      const s = bestSrc(img); if (seen.has(s)) return false; seen.add(s); return true;
    });
  };
  const isTime = l => TIME_RE.test(text(l).replace(/^(ред\.|изменено)\s*/i, ''));
  const timeLeaves = el => leaves(el).filter(isTime);
  const timeLeaf = el => timeLeaves(el)[0];

  // Пузырь сообщения — ближайший предок, в котором ровно одно время отправки.
  // Если в нём нет фото или времён уже несколько (захватили соседние сообщения) — кнопку не показываем.
  function bubbleOf(el) {
    let cur = el;
    for (let i = 0; cur && cur !== document.body && i < 16; i++, cur = cur.parentElement) {
      if (cur.tagName === 'IMG' || cur.children.length === 0) continue;
      if (cur.getBoundingClientRect().width > window.innerWidth * 0.9) return null;
      const n = timeLeaves(cur).length;
      if (n > 1) return null;
      if (n === 1) return photosIn(cur).length ? tightBubble(cur) : null;
    }
    return null;
  }

  // Самый узкий элемент, в котором есть и все фото, и время сообщения.
  // Так кнопка привязана к самому сообщению, а не к широкой строке вокруг него,
  // и не «улетает», когда курсор переходит с фото на кнопку.
  function tightBubble(el) {
    const parts = [...photosIn(el), timeLeaf(el)].filter(Boolean);
    let box = parts[0];
    while (box && box !== el && !parts.every(p => box.contains(p))) box = box.parentElement;
    return box || el;
  }

  function bestSrc(img) {
    const a = img.closest('a[href]');
    if (a && /\.(jpe?g|png|webp|heic)(\?|$)/i.test(a.href)) return a.href;
    if (img.srcset) {
      const best = img.srcset.split(',').map(s => s.trim().split(/\s+/))
        .map(([u, w]) => ({ u, w: parseFloat(w) || 0 })).sort((x, y) => y.w - x.w)[0];
      if (best && best.u) return originalUrl(new URL(best.u, location.href).href);
    }
    return originalUrl(img.currentSrc || img.src);
  }

  // Max показывает в ленте уменьшенные копии: в адресе есть параметр fn=w_240, w_600, w_1080 и т. п.
  // Без этого параметра сервер отдаёт исходное фото в полном размере.
  function originalUrl(src) {
    try {
      const u = new URL(src, location.href);
      if (/(^|\.)oneme\.ru$/i.test(u.hostname) && u.searchParams.has('fn')) {
        u.searchParams.delete('fn');
        return u.href;
      }
    } catch (e) { /* не URL — оставляем как есть */ }
    return src;
  }

  function captionOf(bubble, imgs) {
    const last = imgs[imgs.length - 1];
    const isCaptionLeaf = l => {
      const t = text(l);
      return t.length >= 1 && !TIME_RE.test(t) && !/^(ред\.|изменено)$/i.test(t) && !parseDateLabel(t) && !l.closest('button');
    };
    const after = leaves(bubble).filter(l => (last.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING) && isCaptionLeaf(l));
    let cap = after.map(text).join(' ').trim();
    if (!cap) cap = leaves(bubble).filter(isCaptionLeaf).map(text).join(' ').trim();
    return cap;
  }

  function messageDate(bubble) {
    const t = timeLeaf(bubble);
    const tm = t ? text(t).match(/(\d{1,2}):(\d{2})$/) : null;
    const time = tm ? { h: +tm[1], min: +tm[2] } : null;
    const dt = bubble.querySelector('time[datetime]');
    if (dt) {
      const d = new Date(dt.getAttribute('datetime'));
      if (!isNaN(d)) return { date: { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }, time: { h: d.getHours(), min: d.getMinutes() } };
    }
    // Ближайший разделитель даты выше сообщения; если его нет — плашка даты, видимая сейчас.
    const labels = leaves(document.body).filter(l => !l.closest('#max-photo-ui')).map(l => ({ l, d: parseDateLabel(text(l)) })).filter(x => x.d);
    let date = null;
    for (const x of labels) if (bubble.compareDocumentPosition(x.l) & Node.DOCUMENT_POSITION_PRECEDING && !bubble.contains(x.l)) date = x.d;
    if (!date) {
      const top = bubble.getBoundingClientRect().top;
      const vis = labels.map(x => ({ ...x, r: x.l.getBoundingClientRect() })).filter(x => x.r.height > 0 && x.r.top <= top + 40);
      if (vis.length) date = vis.sort((a, b) => b.r.top - a.r.top)[0].d;
    }
    if (!date) { const n = new Date(); date = { y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate() }; }
    return { date, time };
  }

  const cleanName = s => (s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 100);
  const extOf = (url, type) => {
    const byType = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic' }[type];
    if (byType) return byType;
    const m = (url || '').match(/\.(jpe?g|png|webp|gif|heic)(?:[?#]|$)/i);
    return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';
  };

  // ---------- интерфейс (Shadow DOM) ----------
  const host = document.createElement('div');
  host.id = 'max-photo-ui';
  host.style.cssText = 'position:fixed;inset:0 auto auto 0;width:0;height:0;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    :host { all: initial; }
    * { box-sizing: border-box; }
    .ui { --bg:#fff; --fg:#16171a; --muted:#8a8f98; --field:#f3f4f6; --line:rgba(0,0,0,.07);
          --a1:#5b5ff5; --a2:#7c4dff; --ok:#30a46c; --err:#e5484d;
          font: 13px/1.45 Inter, "Segoe UI", system-ui, -apple-system, sans-serif; color: var(--fg); -webkit-font-smoothing: antialiased; }
    @media (prefers-color-scheme: dark) { .ui { --bg:#1d1e22; --fg:#f1f2f4; --muted:#8b9099; --field:#2a2c31; --line:rgba(255,255,255,.08); } }

    .fab { position: fixed; width: 34px; height: 34px; border-radius: 50%; border: 0; cursor: pointer; display: grid; place-items: center;
           background: var(--bg); color: var(--a1); box-shadow: 0 2px 10px rgba(16,18,27,.16), 0 0 0 1px var(--line);
           transition: transform .12s, opacity .12s; opacity: 0; transform: scale(.85); pointer-events: none; }
    .fab.show { opacity: 1; transform: none; pointer-events: auto; }
    .fab:hover { background: linear-gradient(135deg, var(--a1), var(--a2)); color: #fff; }
    .fab svg { width: 16px; height: 16px; }
    .fab .badge { position: absolute; top: -4px; right: -4px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px;
                  background: linear-gradient(135deg, var(--a1), var(--a2)); color: #fff; font-size: 10px; font-weight: 700; line-height: 16px; text-align: center; }
    .tip { position: fixed; padding: 4px 8px; border-radius: 6px; background: #16171a; color: #fff; font-size: 11px; white-space: nowrap;
           opacity: 0; pointer-events: none; transition: opacity .12s; }
    .tip.show { opacity: .92; }

    .panel { position: fixed; width: 320px; padding: 14px; border-radius: 16px; background: var(--bg);
             box-shadow: 0 12px 36px rgba(16,18,27,.18), 0 0 0 1px var(--line); animation: in .18s ease-out; }
    @keyframes in { from { opacity: 0; transform: translateY(6px) scale(.98); } }
    .head { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 12px; }
    .head .t { flex: 1; min-width: 0; }
    .title { font-size: 14px; font-weight: 600; letter-spacing: -.01em; }
    .sub { color: var(--muted); font-size: 12px; }
    .x { border: 0; background: none; color: var(--muted); cursor: pointer; padding: 4px; border-radius: 6px; line-height: 0; }
    .x:hover { background: var(--field); color: var(--fg); }
    .x svg { width: 14px; height: 14px; }

    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; max-height: 230px; overflow: auto; }
    .grid.n1 { grid-template-columns: 1fr 1fr 1fr 1fr; }
    .th { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; cursor: pointer; background: var(--field);
          outline: 2px solid transparent; outline-offset: -2px; transition: outline-color .12s; }
    .th img { width: 100%; height: 100%; object-fit: cover; display: block; transition: opacity .12s, transform .12s; }
    .th.on { outline-color: var(--a1); }
    .th:not(.on) img { opacity: .45; transform: scale(.96); }
    .th .chk { position: absolute; top: 5px; right: 5px; width: 18px; height: 18px; border-radius: 50%;
               border: 2px solid #fff; background: rgba(0,0,0,.25); display: grid; place-items: center; }
    .th.on .chk { background: var(--a1); border-color: var(--a1); }
    .th .chk svg { width: 10px; height: 10px; color: #fff; opacity: 0; }
    .th.on .chk svg { opacity: 1; }

    label { display: block; margin: 12px 0 5px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
    input { width: 100%; padding: 9px 11px; border: 1px solid transparent; border-radius: 10px; background: var(--field); color: var(--fg);
            font: inherit; font-size: 13px; outline: none; }
    input:focus { border-color: var(--a1); background: var(--bg); }
    .path { margin-top: 5px; color: var(--muted); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    .foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; }
    .muted { color: var(--muted); font-size: 12px; }
    .muted b { color: var(--fg); font-weight: 600; }
    .link { border: 0; background: none; color: var(--a1); font: inherit; font-size: 12px; cursor: pointer; padding: 0; }
    .btn { white-space: nowrap; flex: none; border: 0; border-radius: 9px; padding: 8px 14px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
           background: linear-gradient(135deg, var(--a1), var(--a2)); color: #fff; transition: opacity .12s; }
    .btn:hover { opacity: .92; }
    .btn:disabled { opacity: .4; cursor: default; }
    .btn.ghost { background: var(--field); color: var(--fg); }
    .bar { height: 4px; border-radius: 4px; background: var(--field); overflow: hidden; margin-top: 12px; }
    .fill { height: 100%; width: 0; border-radius: 4px; background: linear-gradient(90deg, var(--a1), var(--a2)); transition: width .25s; }
    .fill.ok { background: var(--ok); }
    .err { color: var(--err); }
    [hidden] { display: none !important; }
  </style>
  <div class="ui">
    <button class="fab" id="fab" aria-label="Скачать фото из сообщения">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v8M4.5 6.5L8 10l3.5-3.5M3 13.5h10"/></svg>
      <span class="badge" id="badge"></span>
    </button>
    <div class="tip" id="tip">Выбрать фото из сообщения</div>
    <div class="panel" id="panel" hidden>
      <div class="head">
        <div class="t"><div class="title" id="ptitle">Фото из сообщения</div><div class="sub" id="psub"></div></div>
        <button class="x" id="pclose" aria-label="Закрыть"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>
      </div>
      <div id="pick">
        <div class="grid" id="grid"></div>
        <label for="folder">Папка</label>
        <input id="folder" spellcheck="false" autocomplete="off">
        <div class="path" id="path"></div>
        <div class="foot">
          <div><span class="muted" id="selInfo"></span> · <button class="link" id="toggleAll"></button></div>
          <button class="btn" id="go">Скачать</button>
        </div>
      </div>
      <div id="prog" hidden>
        <div class="bar"><div class="fill" id="fill"></div></div>
        <div class="foot">
          <span class="muted" id="progInfo"></span>
          <button class="btn" id="openDir" hidden>Открыть папку</button>
        </div>
      </div>
    </div>
  </div>`;
  (document.body || document.documentElement).appendChild(host);
  const $ = id => root.getElementById(id);
  const CHECK = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.5l2.3 2.3L9.5 3.8"/></svg>';

  // ---------- кнопка у сообщения ----------
  let hovered = null, hideTimer = 0, panelOpen = false;
  const fab = $('fab'), tip = $('tip');

  function placeFab(bubble) {
    const r = bubble.getBoundingClientRect();
    let x = r.right + 10, y = r.top + Math.min(52, Math.max(8, r.height / 2 - 17));
    if (x + 34 > window.innerWidth - 8) x = r.left - 44;            // своё сообщение справа — кнопка слева
    y = Math.max(8, Math.min(window.innerHeight - 42, y));
    fab.style.left = x + 'px'; fab.style.top = y + 'px';
    const n = photosIn(bubble).length;
    $('badge').textContent = n > 1 ? n : ''; $('badge').hidden = n < 2;
  }
  function showFab(bubble) { hovered = bubble; placeFab(bubble); fab.classList.add('show'); clearTimeout(hideTimer); }
  function hideFabSoon() { clearTimeout(hideTimer); hideTimer = setTimeout(() => { fab.classList.remove('show'); tip.classList.remove('show'); hovered = null; }, 600); }

  let raf = 0, lastTarget = null;
  document.addEventListener('mouseover', e => {
    if (panelOpen) return;
    lastTarget = e.target;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (lastTarget === host) { clearTimeout(hideTimer); return; }
      const b = bubbleOf(lastTarget);
      if (b && b !== hovered) showFab(b);
      else if (b) clearTimeout(hideTimer);
      else hideFabSoon();
    });
  }, { passive: true });
  document.addEventListener('scroll', () => { if (hovered && !panelOpen) placeFab(hovered); }, { capture: true, passive: true });
  fab.addEventListener('mouseenter', () => {
    clearTimeout(hideTimer);
    const r = fab.getBoundingClientRect();
    tip.style.top = (r.top - 30) + 'px'; tip.style.left = (r.left + 17) + 'px'; tip.style.transform = 'translateX(-50%)';
    tip.classList.add('show');
  });
  fab.addEventListener('mouseleave', () => { tip.classList.remove('show'); hideFabSoon(); });
  fab.addEventListener('click', e => { e.stopPropagation(); if (hovered) openPanel(hovered); });

  // ---------- окно выбора ----------
  let items = [], folderEdited = false;

  function openPanel(bubble) {
    const imgs = photosIn(bubble);
    if (!imgs.length) return;
    const caption = captionOf(bubble, imgs);
    const md = messageDate(bubble);
    items = imgs.map(img => ({ img, src: bestSrc(img), on: true }));
    folderEdited = false;

    const dStr = `${pad(md.date.d)}.${pad(md.date.m)}.${md.date.y}` + (md.time ? `, ${pad(md.time.h)}:${pad(md.time.min)}` : '');
    $('psub').textContent = dStr;
    $('ptitle').textContent = imgs.length > 1 ? `${imgs.length} фото в сообщении` : 'Фото в сообщении';
    const grid = $('grid'); grid.innerHTML = '';
    items.forEach(it => {
      const th = document.createElement('div');
      th.className = 'th on';
      th.innerHTML = `<img alt=""><span class="chk">${CHECK}</span>`;
      th.querySelector('img').src = it.img.currentSrc || it.img.src;
      th.onclick = () => { it.on = !it.on; th.classList.toggle('on', it.on); sync(); };
      grid.appendChild(th);
      it.el = th;
    });
    $('folder').value = cleanName(caption) || `Max ${md.date.y}-${pad(md.date.m)}-${pad(md.date.d)}`;
    $('panel').dataset.base = `${md.date.y}-${pad(md.date.m)}-${pad(md.date.d)}` + (md.time ? `_${pad(md.time.h)}-${pad(md.time.min)}` : '');
    $('pick').hidden = false; $('prog').hidden = true;
    $('panel').hidden = false; panelOpen = true;
    fab.classList.remove('show'); tip.classList.remove('show');
    sync();

    // Позиция: рядом с сообщением, не вылезая за экран
    const r = bubble.getBoundingClientRect(), pw = 320, ph = $('panel').offsetHeight;
    let x = r.right + 12; if (x + pw > window.innerWidth - 8) x = Math.max(8, r.left - pw - 12);
    if (x < 8) x = Math.max(8, window.innerWidth - pw - 8);
    let y = Math.max(8, Math.min(window.innerHeight - ph - 8, r.top));
    $('panel').style.left = x + 'px'; $('panel').style.top = y + 'px';
    $('go').focus();
  }

  function sync() {
    const n = items.filter(i => i.on).length;
    $('selInfo').innerHTML = `Выбрано <b>${n}</b> из ${items.length}`;
    $('toggleAll').textContent = n === items.length ? 'Снять все' : 'Выбрать все';
    $('go').disabled = n === 0;
    $('go').textContent = n > 1 ? `Скачать ${n}` : 'Скачать';
    $('path').textContent = 'Загрузки / ' + (cleanName($('folder').value) || 'Max');
  }
  $('folder').addEventListener('input', () => { folderEdited = true; sync(); });
  $('folder').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });
  $('toggleAll').onclick = () => {
    const all = items.every(i => i.on);
    items.forEach(i => { i.on = !all; i.el.classList.toggle('on', i.on); }); sync();
  };
  function closePanel() { $('panel').hidden = true; panelOpen = false; }
  $('pclose').onclick = closePanel;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && panelOpen) closePanel(); });
  document.addEventListener('mousedown', e => { if (panelOpen && !e.composedPath().includes(host)) closePanel(); }, true);
  $('openDir').onclick = () => chrome.runtime.sendMessage({ type: 'max-photo-open-folder' });

  // ---------- скачивание ----------
  async function toDataUrl(src) {
    const blob = await (await fetch(src)).blob();
    const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
    return { url, type: blob.type };
  }
  const send = (url, filename) => new Promise(res =>
    chrome.runtime.sendMessage({ type: 'max-photo-download', url, filename }, r => res(r || { ok: false, error: chrome.runtime.lastError?.message })));

  $('go').onclick = async () => {
    const sel = items.filter(i => i.on);
    if (!sel.length) return;
    const folder = cleanName($('folder').value) || 'Max';
    const base = $('panel').dataset.base;
    $('pick').hidden = true; $('prog').hidden = false; $('openDir').hidden = true;
    $('fill').className = 'fill'; $('fill').style.width = '0';
    let ok = 0, fail = 0;
    for (let i = 0; i < sel.length; i++) {
      $('progInfo').innerHTML = `Скачиваю <b>${i + 1}</b> из ${sel.length}`;
      const it = sel[i];
      try {
        let url = it.src, type = '';
        if (url.startsWith('blob:')) ({ url, type } = await toDataUrl(url));
        const name = sel.length > 1 ? `${base}_${i + 1}.${extOf(it.src, type)}` : `${base}.${extOf(it.src, type)}`;
        const r = await send(url, `${folder}/${name}`);
        if (r.ok) ok++; else { fail++; console.warn('[MaxPhoto]', r.error, it.src); }
      } catch (e) { fail++; console.warn('[MaxPhoto]', e); }
      $('fill').style.width = Math.round((i + 1) / sel.length * 100) + '%';
    }
    $('ptitle').textContent = ok ? 'Готово' : 'Не получилось';
    $('fill').className = ok ? 'fill ok' : 'fill';
    $('progInfo').innerHTML = `Сохранено <b>${ok}</b> фото` + (fail ? ` · <span class="err">ошибок: ${fail}</span>` : '');
    $('psub').textContent = 'Загрузки / ' + folder;
    $('openDir').hidden = !ok;
  };
})();
