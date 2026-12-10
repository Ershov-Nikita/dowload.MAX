// Сохраняет фото в «Загрузки/<название чата>/» и открывает папку загрузок по запросу.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === 'max-photo-open-folder') {
    chrome.downloads.showDefaultFolder();
    return;
  }
  if (msg.type !== 'max-photo-download') return;
  chrome.downloads.download({
    url: msg.url,
    filename: msg.filename,
    conflictAction: 'uniquify',
    saveAs: false
  }).then(
    id => sendResponse({ ok: true, id }),
    err => sendResponse({ ok: false, error: String(err) })
  );
  return true; // ответ придёт асинхронно
});
