// Asia/Taipei calendar dates. Append one entry per verified gameplay boundary,
// in ascending order. Bump this module's import and index.html's app.js cache keys.
export const gameVersions = [
  ["2025-06-16","17本-精工防御推出"],
  ["2025-08-08","17本-英雄火炬推出"],
  ["2025-10-06","17本-排位战重做"],
  ["2025-10-10","17本-陨石法杖推出"],
  ["2025-11-17","18本推出"],
  ["2025-12-08","18本-冷冽冰晶推出"],
  ["2026-01-12","18本-陨石戈仑破墙削弱"],
  ["2026-01-28","18本-传奇杯降难"],
  ["2026-02-09","18本-木棍马驹推出"],
  ["2026-02-23","18本-图腾法术削弱"],
  ["2026-03-01","18本-飞龙公爵推出"],
  ["2026-04-01","18本-第三期精工防御"],
  ["2026-04-08","18本-火箭背包推出"],
  ["2026-04-27","18本-传奇杯联赛分三级"],
  ["2026-05-26","18本-巨型箭矢重做"],
  ["2026-06-04","18本-擎天箭矢推出"],
  ["2026-06-15","18本-废墟女巫推出"],
  ["2026-07-14","18本-飞龙公爵削弱"],
  ["2026-08-01","18本-第四期精工防御"],
  ["2026-08-12","18本-反击卡组推出"],
  ["2026-08-31","18本-废墟女巫增强"],
  ["2026-09-22","18本-巨矛投手削弱"],
  ["2026-10-08","18本-传送吊坠推出"],
  ["2026-10-21","18本-烈焰之心削弱"],
  ["2026-11-16","19本推出"],
  ["2026-12-10","19本-暴雪战斧推出"],
].map(([start, name]) => ({ start, name }));

export const preVersion = { start: 'before', name: '更早版本' };

export function getGameVersion(date) {
  for (let i = gameVersions.length - 1; i >= 0; i--) {
    if (date >= gameVersions[i].start) return gameVersions[i];
  }
  return preVersion;
}

export function previousCalendarDay(date) {
  const utc = new Date(date + 'T00:00:00Z');
  utc.setUTCDate(utc.getUTCDate() - 1);
  return utc.toISOString().slice(0, 10);
}
