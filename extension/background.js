// Сохраняет фото в «Загрузки/<подпись сообщения>/» и открывает папку загрузок по запросу.
// Max отдаёт фото в формате WebP, поэтому перед сохранением каждое фото переводится в JPEG.

// Максимальное качество JPEG: при переводе из WebP заметной потери качества нет, размер в пикселях не меняется.
const JPEG_QUALITY = 1.0;

async function blobToDataUrl(blob) {
  return await new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(blob);
  });
}

// Скачивает фото и, если это не JPEG, перекодирует его в JPEG без уменьшения размера.
// Сначала просим у сервера сразу JPEG — тогда перекодировать не нужно и качество не меняется вовсе.
async function toJpegDataUrl(url) {
  const resp = await fetch(url, { credentials: 'include', headers: url.startsWith('data:') ? {} : { Accept: 'image/jpeg,image/*;q=0.8' } });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const blob = await resp.blob();
  if (blob.type === 'image/jpeg') return blobToDataUrl(blob);

  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';                       // у JPEG нет прозрачности — подложка белая
  ctx.fillRect(0, 0, bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
  return blobToDataUrl(jpeg);
}

const asJpgName = name => name.replace(/\.(jpe?g|png|webp|gif|heic)$/i, '') + '.jpg';

async function save(url, filename) {
  let finalUrl = url, finalName = filename;
  try {
    finalUrl = await toJpegDataUrl(url);
    finalName = asJpgName(filename);
  } catch (e) {
    // Не получилось перекодировать — сохраняем как есть, чтобы фото не потерялось.
    console.warn('[MaxPhoto] JPEG conversion failed, saving original:', e);
  }
  return chrome.downloads.download({ url: finalUrl, filename: finalName, conflictAction: 'uniquify', saveAs: false });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === 'max-photo-open-folder') {
    chrome.downloads.showDefaultFolder();
    return;
  }
  if (msg.type !== 'max-photo-download') return;
  save(msg.url, msg.filename).then(
    id => sendResponse({ ok: true, id }),
    err => sendResponse({ ok: false, error: String(err) })
  );
  return true; // ответ придёт асинхронно
});
