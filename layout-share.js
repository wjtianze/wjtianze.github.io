import { resolveLayoutImage } from './layout-media.js?v=14';
import qrcode from './vendor/qrcode-generator/qrcode.mjs';

const dialog = document.getElementById('layout-share');
const status = document.getElementById('share-status');
const preview = document.getElementById('share-preview');
const actions = document.getElementById('share-actions');
const download = document.getElementById('share-download');
const share = document.getElementById('share-native');
const copy = document.getElementById('share-copy');

let requestNumber = 0;
let currentImage;

async function loadImage(url) {
  if (!url) return null;
  try {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = await resolveLayoutImage(url);
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

function drawQr(ctx, value, x, y, size) {
  const qr = qrcode(0, 'M');
  qr.addData(value);
  qr.make();
  const modules = qr.getModuleCount();
  const margin = 4;
  const cell = Math.floor(size / (modules + margin * 2));
  const offset = Math.floor((size - cell * (modules + margin * 2)) / 2) + margin * cell;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#191512';
  for (let row = 0; row < modules; row += 1) {
    for (let column = 0; column < modules; column += 1) {
      if (qr.isDark(row, column)) ctx.fillRect(x + offset + column * cell, y + offset + row * cell, cell, cell);
    }
  }
}

function wrapText(ctx, value, width) {
  const lines = [];
  let line = '';
  for (const char of value) {
    if (line && ctx.measureText(line + char).width > width) {
      lines.push(line);
      line = '';
    }
    line += char;
  }
  if (line) lines.push(line);
  return lines;
}

async function createShareImage(base, type) {
  const [layout, evidence] = await Promise.all([loadImage(base.preview), loadImage(base.defenseImage)]);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const width = 960;
  const padding = 38;
  const contentWidth = width - padding * 2;
  const font = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  const title = base.townHall + '本 · ' + type;
  const date = base.publishedAt ? base.publishedAt.slice(0, 16).replace('T', ' ') : base.updatedAt;
  const text = (value, x, y, size, color, bold = false) => {
    ctx.fillStyle = color;
    ctx.font = (bold ? '700 ' : '') + size + 'px ' + font;
    ctx.textBaseline = 'top';
    ctx.fillText(value, x, y);
  };

  const metrics = [];
  if (base.trophies !== undefined) metrics.push('防守杯数 ' + (base.estimate ? '约 ' : '') + base.trophies);
  if (base.rank !== undefined) metrics.push('世界排名 #' + base.rank);
  const details = [];
  if (base.estimate) {
    const { played, maximum, actual } = base.estimate;
    details.push('实测 ' + actual + ' 杯 · ' + played + '/' + maximum + ' 刀');
  }
  if (base.reinforcements) details.push('援军 ' + base.reinforcements);
  if (base.reinforcementNote) details.push(base.reinforcementNote);
  if (base.defenseImage && !evidence) details.push('战绩图加载失败');

  ctx.font = '27px ' + font;
  const lines = details.flatMap(line => wrapText(ctx, line, contentWidth));
  const layoutHeight = layout ? Math.min(640, Math.round(contentWidth * layout.height / layout.width)) : 68;
  const evidenceHeight = evidence ? Math.min(800, Math.round(contentWidth * evidence.height / evidence.width)) : 0;
  const headerHeight = 148;
  const footerHeight = 244;
  canvas.width = width;
  canvas.height = headerHeight + 28 + layoutHeight + 22 + metrics.length * 56 + lines.length * 38 +
    (evidence ? 54 + evidenceHeight : 0) + 24 + footerHeight;

  ctx.fillStyle = '#f5efe4';
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.fillStyle = '#272423';
  ctx.fillRect(0, 0, width, headerHeight);
  ctx.fillStyle = '#c99c53';
  ctx.fillRect(0, headerHeight - 5, width, 5);
  text(title, padding, 29, 53, '#fff7e7', true);
  text('发布于 ' + date + ' · 台北时间', padding, 100, 26, '#f0debd');

  const drawImage = (image, y, height) => {
    const scale = Math.min(contentWidth / image.width, height / image.height);
    const imageWidth = image.width * scale;
    const imageHeight = image.height * scale;
    ctx.fillStyle = '#e8ddcf';
    ctx.fillRect(padding, y, contentWidth, height);
    ctx.drawImage(image, (width - imageWidth) / 2, y + (height - imageHeight) / 2, imageWidth, imageHeight);
  };
  let y = headerHeight + 28;
  if (layout) drawImage(layout, y, layoutHeight);
  else text(base.preview ? '阵型图加载失败' : '原帖暂无阵型图', padding, y + 12, 28, '#675d55');

  y += layoutHeight + 22;
  for (const metric of metrics) {
    text(metric, padding, y, 43, '#292522', true);
    y += 56;
  }
  for (const line of lines) {
    text(line, padding, y, 27, '#38312a');
    y += 38;
  }
  if (evidence) {
    text('战绩图', padding, y + 5, 27, '#38312a', true);
    drawImage(evidence, y + 44, evidenceHeight);
  }

  const footerTop = canvas.height - footerHeight;
  ctx.fillStyle = '#e8ddcf';
  ctx.fillRect(0, footerTop, width, footerHeight);
  text('扫码打开阵型', padding, footerTop + 62, 37, '#38312a', true);
  text('更多优质阵型请访问wjtianze.github.io', padding, footerTop + 126, 29, '#675d55');
  drawQr(ctx, base.link, width - padding - 206, footerTop + 19, 206);

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG generation failed')), 'image/png');
  });
}

function clearImage() {
  if (currentImage) URL.revokeObjectURL(currentImage.url);
  currentImage = null;
  preview.removeAttribute('src');
  download.removeAttribute('href');
}

export async function openLayoutShare(base, type) {
  const request = ++requestNumber;
  clearImage();
  status.textContent = '正在生成分享图…';
  preview.hidden = true;
  actions.hidden = true;
  if (!dialog.open) dialog.showModal();
  try {
    const blob = await createShareImage(base, type);
    if (!dialog.open || request !== requestNumber) return;
    const file = new File([blob], '部落阵型库-' + base.townHall + '本-' + base.updatedAt + '.png', { type: 'image/png' });
    const url = URL.createObjectURL(file);
    currentImage = { file, url };
    preview.src = url;
    preview.hidden = false;
    download.href = url;
    download.download = file.name;
    share.hidden = !navigator.canShare?.({ files: [file] });
    copy.hidden = !navigator.clipboard?.write || typeof ClipboardItem === 'undefined';
    actions.hidden = false;
    status.textContent = '';
  } catch {
    if (dialog.open && request === requestNumber) status.textContent = '分享图生成失败，请关闭后重试。';
  }
}

dialog.addEventListener('close', () => {
  requestNumber += 1;
  clearImage();
});

share.addEventListener('click', async () => {
  if (!currentImage) return;
  try {
    await navigator.share({ files: [currentImage.file] });
  } catch (error) {
    if (error.name !== 'AbortError') status.textContent = '系统分享失败，可以下载图片。';
  }
});

copy.addEventListener('click', async () => {
  if (!currentImage) return;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': currentImage.file })]);
    status.textContent = '已复制图片';
  } catch {
    status.textContent = '复制图片失败，可以下载图片。';
  }
});
