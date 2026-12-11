import { bindLayoutImage, loadImageIndex, resetImageObserver } from './layout-media.js?v=14';
import { openLayoutShare } from './layout-share.js?v=15';
import { gameVersions, getGameVersion, previousCalendarDay, preVersion } from './game-versions.js?v=1';

const types = {
  legend1: '传奇一',
  legend2: '传奇二',
  legend3: '传奇三',
  war: '部落战/联赛',
  esports: '电竞',
};
const hallLevels = Array.from({ length: 16 }, (_, i) => 19 - i);
const legendTypes = ['legend1', 'legend2', 'legend3'];
const state = { level: '', type: '', version: '', sort: 'newest' };
const $ = (id) => document.getElementById(id);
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

function buildChips(element, field, options) {
  for (const [value, label] of options) {
    const chip = node('button', 'chip', label);
    chip.type = 'button';
    chip.dataset.value = value;
    if (field === 'level' && value) chip.setAttribute('aria-label', value + '本');
    chip.addEventListener('click', () => {
      state[field] = value;
      render();
    });
    element.append(chip);
  }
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
    version: getGameVersion(publishedAt?.slice(0, 10) ?? record.updatedAt).start,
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

function updateChips(id, field, getValue) {
  const group = $(id);
  const available = new Set(bases.filter((base) => matchesFilters(base, field)).map(getValue));
  group.parentElement.hidden = available.size === 0 && !state[field];
  for (const button of group.children) {
    const value = button.dataset.value;
    const selected = value === state[field];
    button.hidden = value !== '' && !selected && !available.has(value);
    button.setAttribute('aria-pressed', String(selected));
  }
}

function updateVersions() {
  const available = new Set(bases.filter((base) => matchesFilters(base, 'version')).map((base) => base.version));
  if (state.version) available.add(state.version);
  const options = [preVersion, ...gameVersions].reverse().filter(({ start }) => available.has(start));
  if (options.map(({ start }) => start).join() !== [...version.options].slice(1).map((option) => option.value).join()) {
    version.replaceChildren(new Option('全部版本', ''));
    for (const { start, name } of options) version.add(new Option(name, start));
  }
  version.hidden = options.length < 2 && !state.version;
  $('version-label').hidden = version.hidden;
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
    row.append(label, node('td', '', start), node('td', '', end ? previousCalendarDay(end) : '至今'));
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

async function copyLink(url) {
  try {
    await navigator.clipboard.writeText(url);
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
    a.append(img);
    bindLayoutImage(a, base.preview, img);
    card.append(a);
  }

  const body = node('div', 'card-body');
  const meta = node('div', 'card-meta');
  const time = node('time', '', base.publishedAt ? base.publishedAt.slice(0, 16).replace('T', ' ') : base.updatedAt);
  time.dateTime = base.publishedAt ?? base.updatedAt;
  time.title = '发布时间（台北时间）';
  meta.append(node('strong', 'pill', base.townHall + '本'), node('span', 'pill', types[base.type]), time);
  body.append(meta);

  const stats = node('div', 'stats');
  if (Number.isInteger(base.trophies)) {
    const metric = node('div');
    metric.append(node('span', '', '防守杯数 '), node('strong', '', (base.estimate ? '约 ' : '') + base.trophies));
    if (base.estimate) {
      const { played, actual, maximum } = base.estimate;
      metric.append(node('small', 'estimate', '实测 ' + actual + ' · ' + played + '/' + maximum + ' 刀'));
    }
    stats.append(metric);
  }
  if (Number.isInteger(base.rank)) {
    const metric = node('div');
    metric.append(node('span', '', '世界排名 '), node('strong', '', '#' + base.rank));
    stats.append(metric);
  }
  if (base.defenseImage) {
    const evidence = openLink(base.defenseImage, 'evidence', '查看战绩图 ↗');
    bindLayoutImage(evidence, base.defenseImage);
    stats.append(evidence);
  }
  if (stats.childElementCount) body.append(stats);

  if (base.reinforcements) {
    const cc = node('p', 'reinforcements');
    cc.append(node('b', '', '部落城堡援军'), document.createTextNode(base.reinforcements));
    if (base.reinforcementNote) cc.append(node('small', 'reinforcement-note', base.reinforcementNote));
    body.append(cc);
  }

  const actions = node('div', 'card-actions');
  const copy = node('button', 'action secondary', '复制链接');
  copy.type = 'button';
  copy.addEventListener('click', () => copyLink(base.link));
  const share = node('button', 'action secondary', '分享图');
  share.type = 'button';
  share.addEventListener('click', () => openLayoutShare(base, types[base.type]));
  actions.append(openLink(base.link, 'action primary', '打开阵型 ↗'), copy, share);
  if (base.source) actions.append(openLink(base.source, 'evidence', base.pdfPage ? '原帖 · PDF 第 ' + base.pdfPage + ' 页 ↗' : '原帖 ↗'));
  body.append(actions);
  card.append(body);
  return card;
}

function reset() {
  Object.assign(state, { level: '', type: '', version: '', sort: 'newest' });
  render();
}

function render() {
  resetImageObserver();
  const matches = bases.filter((base) => matchesFilters(base));
  const filtered = Boolean(state.level || state.type || state.version);
  $('filters').hidden = !bases.length;
  updateChips('levels', 'level', (base) => String(base.townHall));
  updateChips('types', 'type', (base) => base.type);
  updateVersions();
  updateSort(matches);
  $('reset').hidden = !filtered && state.sort === 'newest';
  const lastRow = $('version-label').parentElement;
  lastRow.hidden = version.hidden && $('sort-control').hidden && $('reset').hidden;
  lastRow.classList.toggle('single-select', version.hidden || $('sort-control').hidden);
  matches.sort(compare);
  $('result-count').textContent = matches.length + ' 套阵型';
  if (!matches.length) {
    if (bases.length) showStatus('没有符合条件的阵型', '试试其他本级、类型或版本。', '清除筛选', reset);
    else showStatus('阵型库暂时为空', '');
    return;
  }
  const cards = node('div', 'cards');
  cards.append(...matches.map(renderCard));
  results.replaceChildren(cards);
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
    if (changed) render();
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
  initVersionHistory();
  buildChips($('levels'), 'level', [['', '全部'], ...hallLevels.map((n) => [String(n), String(n)])]);
  buildChips($('types'), 'type', [['', '全部'], ...Object.entries(types)]);
  version.addEventListener('change', () => { state.version = version.value; render(); });
  sort.addEventListener('change', () => { state.sort = sort.value; render(); });
  $('reset').addEventListener('click', reset);
  refresh.addEventListener('click', () => loadLibrary(true));
  document.addEventListener('layout-app-sync', () => loadLibrary(false, true));
  void loadLibrary();
}

init();
