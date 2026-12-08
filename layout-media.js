// Serve the original cropped WebP images from static binary packs.
const folder = new URL('./layout-media/', document.baseURI);
const packs = new Map();
const images = new Map();
const pending = new WeakMap();
let index = {};
let indexSource = '';

const observer = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    observer.unobserve(target);
    pending.get(target)?.();
    pending.delete(target);
  }
}, { rootMargin: '350px' }) : null;

export async function loadImageIndex(stamp) {
  try {
    const url = new URL('index.json', folder);
    url.searchParams.set(stamp ? 'refresh' : 'v', stamp ?? '11');
    const response = await fetch(url, stamp ? { cache: 'no-store' } : undefined);
    if (!response.ok) return null;
    const content = await response.text();
    const next = JSON.parse(content);
    if (!next || typeof next !== 'object' || Array.isArray(next)) return null;
    if (content === indexSource) return false;
    index = next;
    indexSource = content;
    return true;
  } catch {
    // Older deployments use individual image files.
    return null;
  }
}

export function resetImageObserver() {
  observer?.disconnect();
}

function readPack(number) {
  if (!packs.has(number)) {
    const filename = 'pack-' + String(number).padStart(2, '0') + '.bin';
    packs.set(number, fetch(new URL(filename, folder)).then((response) => {
      if (!response.ok) throw new Error('Image pack is unavailable');
      return response.blob();
    }).catch((error) => {
      packs.delete(number);
      throw error;
    }));
  }
  return packs.get(number);
}

function imageUrl(url, [number, start, length]) {
  if (!images.has(url)) {
    images.set(url, readPack(number).then((blob) => {
      if (start < 0 || length <= 0 || start + length > blob.size) throw new Error('Invalid image range');
      return URL.createObjectURL(blob.slice(start, start + length, 'image/webp'));
    }).catch((error) => {
      images.delete(url);
      throw error;
    }));
  }
  return images.get(url);
}

export function bindLayoutImage(link, url, img) {
  const range = url.startsWith(folder.href) && index[url.slice(folder.href.length)];
  if (!Array.isArray(range)) {
    if (img) img.src = url;
    return;
  }

  link.removeAttribute('href');
  const load = async () => {
    try {
      const value = await imageUrl(url, range);
      link.href = value;
      if (img) img.src = value;
    } catch {
      if (img) img.alt += '（加载失败）';
      else link.textContent = '战绩图加载失败';
    }
  };
  if (observer) {
    const target = img || link;
    pending.set(target, load);
    observer.observe(target);
  } else {
    load();
  }
}

export async function resolveLayoutImage(url) {
  const range = url.startsWith(folder.href) && index[url.slice(folder.href.length)];
  return Array.isArray(range) ? imageUrl(url, range) : url;
}
