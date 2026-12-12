import { bindLayoutImage, loadImageIndex, resetImageObserver } from './layout-media.js?v=14';
import { openLayoutShare } from './layout-share.js?v=15';
import { gameVersions, getGameVersion, preVersion } from './game-versions.js?v=2';

const types = {
  legend1: '传奇一',
  legend2: '传奇二',
  legend3: '传奇三',
  war: '部落战/联赛',
  esports: '电竞',
};
const hallLevels = Array.from({ length: 16 }, (_, i) => 19 - i);
const legendTypes = ['legend1', 'legend2', 'legend3'];
const state = { level: '', type: '', version: '', sort: 'newest', query: '' };
const $ = (id) => document.getElementById(id);
const search = $('search');
const formatCount = new Intl.NumberFormat('zh-CN').format;
let searchTimer;
const results = $('results');
const version = $('version');
const sort = $('sort');
const refresh = $('refresh');
const refreshLabel = refresh.querySelector('span');
let bases = [];
let toastTimer;
let basesSource = null;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  svg.append(use);
  return svg;
}

function typeIcon(value) {
  return icon(legendTypes.includes(value) ? 'league' : value || 'grid');
}

function buildChips(element, field, options) {
  for (const [value, label] of options) {
    const chip = node('button', 'chip', label);
    chip.type = 'button';
    chip.dataset.value = value;
    if (field === 'level' && value) chip.setAttribute('aria-label', value + '本');
    if (field === 'type') {
      chip.prepend(typeIcon(value));
      chip.append(node('span', 'chip-count'));
    }
    chip.addEventListener('click', () => {
      state[field] = value;
      render();
    });
    element.append(chip);
  }
}

// Keep the index separate from records so refreshed data can be garbage collected.
const versionNames = new Map([preVersion, ...gameVersions].map(v => [v.start, v.name]));
const searchIndex = new WeakMap();
const searchLevels = new Map();
for (const n of hallLevels) {
  const cn = (n >= 10 ? '十' : '') + '一二三四五六七八九'.charAt(n % 10 - 1);
  for (const key of [String(n), n + '本', cn + '本', 'th' + n]) searchLevels.set(key, n);
}
const fold = text => text.normalize('NFKC').toLowerCase();

function searchText(base) {
  if (!searchIndex.has(base)) {
    const id = new URL(base.link).searchParams.get('id');
    searchIndex.set(base, fold([
      types[base.type], base.type, versionNames.get(base.version),
      base.reinforcements && '部落城堡援军', base.reinforcements, base.reinforcementNote,
      base.updatedAt, base.updatedAt.replaceAll('-', ''), base.link, id, base.source,
    ].join('\n')));
  }
  return searchIndex.get(base);
}

// Split only a complete level + category, preserving version names, URLs and layout IDs.
function splitSearchTerm(term) {
  const joined = term.match(/^(.+?)(传奇[一二三123]?|部落战(?:\/联赛)?|联赛|电竞)$/);
  return joined && searchLevels.has(joined[1]) ? joined.slice(1) : [term];
}

function searchTerm(term) {
  const post = term.match(/^#(\d+)$/);
  if (post) return base => base.source && new URL(base.source).pathname.replace(/\/$/, '').endsWith('/' + post[1]);
  const level = searchLevels.get(term);
  if (level) return base => base.townHall === level;
  if (term === '传奇') return base => legendTypes.includes(base.type);
  if (term === '联赛') return base => base.type === 'war';
  if (/^传奇[123]$/.test(term)) term = 'legend' + term.at(-1);
  if (/^\d{4}\/\d{2}(?:\/\d{2})?$/.test(term)) term = term.replaceAll('/', '-');
  const id = term.match(/(?:^|[?&])id=([^&#]+)/);
  if (id) term = fold(new URLSearchParams('id=' + id[1]).get('id'));
  return base => searchText(base).includes(term);
}

function searchBases() {
  if (!state.query) return bases;
  const tests = fold(state.query).trim().replace(/th\s+(?=\d)/g, 'th')
    .replace(/传奇\s+([一二三123])(?=\s|$)/g, '传奇$1')
    .split(/\s+/).flatMap(splitSearchTerm).map(searchTerm);
  return bases.filter(base => tests.every(test => test(base)));
}

function initSearch() {
  const update = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (search.value.trim() !== state.query) {
        state.query = search.value.trim();
        render();
      }
    }, 120);
  };
  search.addEventListener('compositionstart', () => clearTimeout(searchTimer));
  search.addEventListener('compositionend', update);
  search.addEventListener('input', event => { if (!event.isComposing) update(); });
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) search.blur();
  });
  $('clear-search').addEventListener('click', () => {
    search.value = '';
    state.query = '';
    search.focus();
    render();
  });
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function safeUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, document.baseURI);
    return ['http:', 'https:'].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

function normalizeBase(record) {
  if (!record || !hallLevels.includes(record.townHall) || !Object.hasOwn(types, record.type) || !validDate(record.updatedAt)) return null;
  const link = safeUrl(record.link);
  if (!link || link.protocol !== 'https:' || link.hostname !== 'link.clashofclans.com' ||
      link.searchParams.get('action') !== 'OpenLayout' || !link.searchParams.get('id')) return null;
  const isLegend = legendTypes.includes(record.type);
  const trophies = record.trophies;
  const rank = record.rank;
  const limits = { legend1: 8, legend2: 30, legend3: 24 };
  const maximum = limits[record.type];
  const played = record.defensePlayed;
  const actual = record.defenseActual;
  const estimated = Number.isSafeInteger(played) && played > 0 && played < maximum &&
    record.defenseLimit === maximum && Number.isSafeInteger(actual);
  const source = safeUrl(record.source);
  const publishedAt = typeof record.publishedAt === 'string' &&
    record.publishedAt.startsWith(record.updatedAt) &&
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\+08:00$/.test(record.publishedAt)
    ? record.publishedAt : undefined;
  return {
    townHall: record.townHall,
    type: record.type,
    updatedAt: record.updatedAt,
    publishedAt,
    version: getGameVersion(publishedAt ?? record.updatedAt).start,
    link: link.href,
    source: source?.hostname === 't.me' ? source.href : undefined,
    pdfPage: Number.isSafeInteger(record.pdfPage) && record.pdfPage > 0 ? record.pdfPage : undefined,
    estimate: estimated ? { played, actual, maximum } : undefined,
    preview: safeUrl(record.preview)?.href,
    defenseImage: isLegend ? safeUrl(record.defenseImage)?.href : undefined,
    trophies: isLegend && Number.isSafeInteger(trophies) && (record.type === 'legend1' ? trophies <= 0 : trophies >= 0) ? trophies : undefined,
    rank: record.type === 'legend1' && Number.isSafeInteger(rank) && rank > 0 ? rank : undefined,
    reinforcements: typeof record.reinforcements === 'string' ? record.reinforcements.trim() : '',
    reinforcementNote: typeof record.reinforcementNote === 'string' ? record.reinforcementNote.trim() : '',
  };
}

function matchesFilters(base, except) {
  return (except === 'level' || !state.level || base.townHall === Number(state.level)) &&
    (except === 'type' || !state.type || base.type === state.type) &&
    (except === 'version' || !state.version || base.version === state.version);
}

function updateChips(id, field, getValue, candidates) {
  const group = $(id);
  const available = candidates.filter(base => matchesFilters(base, field));
  const counts = new Map([['', available.length]]);
  for (const base of available) {
    const value = getValue(base);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  for (const button of group.children) {
    const value = button.dataset.value;
    const selected = value === state[field];
    button.hidden = !selected && !counts.has(value);
    button.setAttribute('aria-pressed', String(selected));
    if (field === 'type') button.lastChild.textContent = formatCount(counts.get(value) ?? 0);
  }
}

function updateVersions(candidates) {
  const available = new Set(candidates.filter((base) => matchesFilters(base, 'version')).map((base) => base.version));
  if (state.version) available.add(state.version);
  const options = [preVersion, ...gameVersions].reverse().filter(({ start }) => available.has(start));
  if (options.map(({ start }) => start).join() !== [...version.options].slice(1).map((option) => option.value).join()) {
    version.replaceChildren(new Option('全部版本', ''));
    for (const { start, name } of options) version.add(new Option(name, start));
  }
  $('version-group').hidden = options.length < 2 && !state.version;
  version.value = state.version;
}

function initVersionHistory() {
  const history = $('version-history');
  const table = $('version-history-rows');
  const rows = gameVersions.map(({ start, name }, i) => {
    const row = node('tr');
    const label = node('th', '', name);
    label.scope = 'row';
    const end = gameVersions[i + 1]?.start;
    row.append(label, node('td', '', start), node('td', '', end ?? '至今'));
    return row;
  });
  table.replaceChildren(...rows.reverse());
  const show = () => { if (!history.open) history.showModal(); };
  $('show-version-history').addEventListener('click', show);
  if (location.hash === '#version-history') show();
  window.addEventListener('hashchange', () => { if (location.hash === '#version-history') show(); });
}

function updateSort(matches) {
  const usable = {
    newest: true,
    trophies: new Set(matches.map((base) => base.trophies === undefined ? '' : base.type + ':' + base.trophies)).size > 1,
    rank: new Set(matches.map((base) => base.rank)).size > 1,
  };
  if (!usable[state.sort]) state.sort = 'newest';
  for (const option of sort.options) {
    option.hidden = !usable[option.value];
    option.disabled = option.hidden;
  }
  $('sort-control').hidden = !usable.trophies && !usable.rank;
  sort.value = state.sort;
}

function compare(a, b) {
  const byDate = (b.publishedAt ?? b.updatedAt).localeCompare(a.publishedAt ?? a.updatedAt);
  if (state.sort === 'rank') return (a.rank ?? Infinity) - (b.rank ?? Infinity) || byDate;
  if (state.sort === 'trophies') {
    const hasA = Number.isInteger(a.trophies);
    const hasB = Number.isInteger(b.trophies);
    if (hasA !== hasB) return hasB - hasA;
    if (hasA) {
      const byLeague = legendTypes.indexOf(a.type) - legendTypes.indexOf(b.type);
      return byLeague || b.trophies - a.trophies || byDate;
    }
  }
  return byDate;
}

function showStatus(title, description, buttonLabel, handler) {
  const content = $('status-template').content.cloneNode(true);
  content.querySelector('h3').textContent = title;
  const detail = content.querySelector('p');
  detail.textContent = description;
  detail.hidden = !description;
  if (buttonLabel) {
    const button = content.querySelector('button');
    button.hidden = false;
    button.textContent = buttonLabel;
    button.addEventListener('click', handler);
  }
  results.replaceChildren(content);
}

function openLink(url, className, label) {
  const a = node('a', className, label);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function notify(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2400);
}

async function copyLink(url, button) {
  try {
    await navigator.clipboard.writeText(url);
    button.replaceChildren(icon('done'), '已复制');
    setTimeout(() => button.replaceChildren(icon('copy'), '复制链接'), 2000);
    notify('阵型链接已复制');
  } catch {
    window.prompt('复制阵型链接', url);
  }
}

function renderCard(base) {
  const card = node('article', 'card');
  const name = base.townHall + '本 · ' + types[base.type];
  card.setAttribute('aria-label', name);
  if (base.preview) {
    const a = openLink(base.preview, 'preview');
    const img = node('img');
    img.alt = name + '阵型预览';
    img.loading = 'lazy';
    a.append(img, icon('expand'));
    bindLayoutImage(a, base.preview, img);
    card.append(a);
  } else {
    card.append(node('div', 'no-preview', '原帖暂无阵型图'));
  }

  const body = node('div', 'card-body');
  const heading = node('div', 'card-heading');
  const badge = node('span', 'badge', types[base.type]);
  badge.dataset.value = base.type;
  badge.prepend(typeIcon(base.type));
  heading.append(node('h3', '', base.townHall + '本'), badge);
  if (base.source) {
    const source = openLink(base.source, 'source', base.pdfPage ? 'PDF 第 ' + base.pdfPage + ' 页' : '原帖');
    if (base.pdfPage) source.setAttribute('aria-label', '原帖 · ' + source.textContent);
    source.append(icon('external'));
    heading.append(source);
  }
  const meta = node('div', 'card-meta');
  const time = node('time', '', base.publishedAt ? base.publishedAt.slice(0, 16).replace('T', ' ') : base.updatedAt);
  time.dateTime = base.publishedAt ?? base.updatedAt;
  time.title = '发布时间（台北时间）';
  meta.append(time, node('span', '', versionNames.get(base.version)));
  body.append(heading, meta);

  const stats = node('div', 'stats');
  if (Number.isInteger(base.trophies)) {
    const metric = node('div', 'metric');
    metric.append(icon('trophy'), '防守杯数', node('strong', '', (base.estimate ? '约 ' : '') + base.trophies));
    stats.append(metric);
  }
  if (Number.isInteger(base.rank)) {
    const metric = node('div', 'metric');
    metric.append(icon('rank'), '世界排名', node('strong', '', '#' + base.rank));
    stats.append(metric);
  }
  if (base.defenseImage) {
    const evidence = openLink(base.defenseImage, 'evidence', '战绩图');
    evidence.prepend(icon('image'));
    bindLayoutImage(evidence, base.defenseImage);
    stats.append(evidence);
  }
  if (base.estimate) {
    const { played, actual, maximum } = base.estimate;
    stats.append(node('small', 'estimate', '实测 ' + actual + ' 杯 · ' + played + '/' + maximum + ' 刀'));
  }
  if (stats.childElementCount) body.append(stats);

  if (base.reinforcements) {
    const cc = node('p', 'reinforcements');
    cc.append(node('b', '', '部落城堡援军'), document.createTextNode(base.reinforcements));
    if (base.reinforcementNote) cc.append(node('small', 'reinforcement-note', base.reinforcementNote));
    body.append(cc);
  }

  const actions = node('div', 'card-actions');
  const copy = node('button', 'action primary', '复制链接');
  copy.type = 'button';
  copy.prepend(icon('copy'));
  copy.addEventListener('click', () => copyLink(base.link, copy));
  const open = openLink(base.link, 'action secondary', '打开阵型');
  open.append(icon('external'));
  const share = node('button', 'action secondary', '分享图');
  share.type = 'button';
  share.prepend(icon('share'));
  share.addEventListener('click', () => openLayoutShare(base, types[base.type]));
  actions.append(copy, open, share);
  body.append(actions);
  card.append(body);
  return card;
}

// Limit initial work, but keep a real button for keyboard users and older browsers.
let batchObserver;
function renderBatches(matches) {
  const cards = node('div', 'cards');
  const more = node('button', 'action secondary load-more');
  more.type = 'button';
  let count = 0;

  function append(manual = false) {
    if (!more.isConnected) return;
    batchObserver?.disconnect();
    const next = matches.slice(count, count + 24).map(renderCard);
    cards.append(...next);
    count += next.length;
    if (manual) {
      next[0].tabIndex = -1;
      next[0].focus();
    }
    if (count === matches.length) {
      more.remove();
      return;
    }
    more.textContent = '加载更多（' + count + ' / ' + matches.length + '）';
    batchObserver?.observe(more);
  }

  if ('IntersectionObserver' in window) {
    batchObserver = new IntersectionObserver((entries, observer) => {
      if (observer === batchObserver && entries.at(-1)?.isIntersecting &&
          document.activeElement !== more) append();
    }, { rootMargin: '0px 0px 480px' });
  }
  more.addEventListener('click', () => append(true));
  results.replaceChildren(cards, more);
  append();
}

function reset() {
  clearTimeout(searchTimer);
  search.value = '';
  Object.assign(state, { level: '', type: '', version: '', sort: 'newest', query: '' });
  render();
}

// Move one set of controls between the desktop rail and the modal on small screens.
function initFilterSheet() {
  const sheet = $('filter-sheet');
  const panel = $('filters');
  const desktop = matchMedia('(min-width: 960px)');
  $('filter-toggle').addEventListener('click', () => {
    sheet.append(panel);
    sheet.showModal();
  });
  $('close-filters').addEventListener('click', () => sheet.close());
  $('show-results').addEventListener('click', () => sheet.close());
  sheet.addEventListener('close', () => $('filter-slot').append(panel));
  desktop.addEventListener('change', () => { if (desktop.matches) sheet.close(); });
}

function updateSummary(total) {
  const active = $('active-filters');
  active.replaceChildren();
  const labels = {
    level: state.level + '本',
    type: types[state.type],
    version: versionNames.get(state.version),
  };
  for (const [field, label] of Object.entries(labels)) {
    if (!state[field]) continue;
    const remove = node('button', '', label);
    remove.type = 'button';
    remove.setAttribute('aria-label', '移除筛选：' + label);
    remove.append(icon('close'));
    remove.addEventListener('click', () => {
      state[field] = '';
      render();
    });
    active.append(remove);
  }
  const filters = active.childElementCount;
  $('filter-count').hidden = !filters;
  $('filter-count').textContent = filters;
  $('filter-toggle').disabled = !bases.length;
  $('reset').disabled = !filters && state.sort === 'newest' && !state.query;
  $('clear-search').hidden = !search.value;
  $('library-title').textContent = state.query ? '搜索结果' : filters ? '筛选结果' : '全部阵型';
  $('result-count').textContent = formatCount(total) + ' 套';
  $('show-results').textContent = '查看 ' + formatCount(total) + ' 套阵型';
}

function render(scrollToResults = true) {
  batchObserver?.disconnect();
  batchObserver = null;
  resetImageObserver();
  const candidates = searchBases();
  const matches = candidates.filter(base => matchesFilters(base));
  $('filters').hidden = !bases.length;
  search.disabled = !bases.length;
  updateChips('levels', 'level', base => String(base.townHall), candidates);
  updateChips('types', 'type', base => base.type, candidates);
  updateVersions(candidates);
  updateSort(matches);
  updateSummary(matches.length);
  if (scrollToResults) window.scrollTo(0, 0);
  if (!matches.length) {
    if (bases.length) showStatus('没有符合条件的阵型', '试试其他关键词，或清除筛选条件。', '清除筛选', reset);
    else showStatus('阵型库暂时为空', '');
    return;
  }
  renderBatches(matches.sort(compare));
}

async function readBases(stamp) {
  const url = new URL('./bases.json', document.baseURI);
  url.searchParams.set(stamp ? 'refresh' : 'v', stamp ?? '14');
  const response = await fetch(url, stamp ? { cache: 'no-store' } : undefined);
  if (!response.ok) throw new Error('Failed to load bases');
  const source = await response.text();
  if (source === basesSource) return { source, records: bases };
  const data = JSON.parse(source);
  if (!Array.isArray(data)) throw new Error('Invalid base list');
  return { source, records: data.map(normalizeBase).filter(Boolean) };
}

async function reloadUpdatedPage(stamp) {
  const url = new URL(location.href);
  url.searchParams.set('refresh', stamp);
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return false;
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    const source = page.querySelector('script[type="module"][src]')?.getAttribute('src');
    if (!source) return false;
    const latestModule = new URL(source, url);
    const currentModule = new URL(import.meta.url);
    if (latestModule.origin !== currentModule.origin || latestModule.pathname !== currentModule.pathname ||
        !(Number(latestModule.searchParams.get('v')) > Number(currentModule.searchParams.get('v')))) return false;
    location.replace(url);
    return true;
  } catch {
    return false;
  }
}

async function loadLibrary(manual = false, background = false) {
  if ((manual || background) && refresh.disabled) return;
  refresh.disabled = true;
  results.setAttribute('aria-busy', 'true');
  if (manual) refreshLabel.textContent = '刷新中';
  try {
    const stamp = manual || background ? String(Date.now()) : new URL(location.href).searchParams.get('android') || undefined;
    if (manual && await reloadUpdatedPage(stamp)) return;
    const previous = new Set(bases.map((base) => new URL(base.link).searchParams.get('id')));
    const { source, records } = await readBases(stamp);
    const imageIndexChanged = await loadImageIndex(stamp);
    if (manual && imageIndexChanged === null) throw new Error('Failed to refresh image index');
    const changed = basesSource !== source || imageIndexChanged === true;
    bases = records;
    basesSource = source;
    if (changed) render(false);
    if (manual) {
      const added = records.filter((base) => !previous.has(new URL(base.link).searchParams.get('id'))).length;
      notify(added ? '已刷新，新增 ' + added + ' 套阵型' : '已刷新');
    }
  } catch {
    if (basesSource === null) {
      $('result-count').textContent = '加载失败';
      showStatus('阵型库加载失败', '请刷新后重试。', '重试', () => loadLibrary(true));
    }
    if (manual) notify('刷新失败，请重试');
  } finally {
    refreshLabel.textContent = '刷新';
    refresh.disabled = false;
    results.setAttribute('aria-busy', 'false');
  }
}

function init() {
  // WebKit exposes page pinch gestures separately from CSS touch-action.
  document.addEventListener('gesturestart', event => event.preventDefault(), { passive: false });
  initVersionHistory();
  initFilterSheet();
  initSearch();
  buildChips($('levels'), 'level', [['', '全部'], ...hallLevels.map((n) => [String(n), String(n)])]);
  buildChips($('types'), 'type', [['', '全部阵型'], ...Object.entries(types)]);
  version.addEventListener('change', () => { state.version = version.value; render(); });
  sort.addEventListener('change', () => { state.sort = sort.value; render(); });
  $('reset').addEventListener('click', reset);
  refresh.addEventListener('click', () => loadLibrary(true));
  document.addEventListener('layout-app-sync', () => loadLibrary(false, true));
  void loadLibrary();
}

init();
