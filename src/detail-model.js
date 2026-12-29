
import { numeric, isTechnical } from "./model.js";

const PERIOD = /_(hourly|daily|weekly|monthly|bimonthly|quarterly|yearly|lifetime)$/;
export function describeMetric(key) {
  const period = key.match(PERIOD)?.[1] || null;
  let context = key.startsWith("running_") ? "running" : key.startsWith("standby_") ? "standby" : "total";
  if (key.startsWith("cycle_live_")) context = "live";
  if (key.startsWith("cycle_completed_")) context = "completed";
  if (key.startsWith("cycles_") && key.endsWith("_mean")) context = "mean";
  let category = "consumption";
  if (isTechnical(key)) category = "technical";
  else if (/^(battery_|solar_ready_)/.test(key)) category = "readiness";
  else if (/_(index|advantage)_/.test(key)) category = "performance";
  else if (/cost|savings/.test(key)) category = "money";
  else if (/from_(self|grid|solar|battery)/.test(key)) category = "sources";
  else if (/^cycles?_/.test(key)) category = "cycles";
  else if (/^power_|^status$|^running$|^standby$|standby_duration/.test(key)) category = "activity";
  return { key, category, context, period, projection: key.includes("_instant_") };
}

export function modeBreakdown(totalState, runningState, standbyState) {
  const total = numeric(totalState), running = numeric(runningState), standby = numeric(standbyState);
  if (total === null || total <= 0) return null;
  const parts = [];
  if (running !== null && running >= 0) parts.push({ channel: "running", value: running });
  if (standby !== null && standby >= 0) parts.push({ channel: "standby", value: standby });
  if (!parts.length) return null;
  const known = parts.reduce((sum, part) => sum + part.value, 0);
  // Do not normalize inconsistent measurements into apparently valid shares.
  if (known > total + Math.max(0.0001, total * 0.005)) return null;
  if (total - known > Math.max(0.0001, total * 0.005)) parts.push({ channel: "unassigned", value: total - known });
  return parts.map(part => ({ ...part, percentage: 100 * part.value / total }));
}

export function cycleProgress(elapsedState, meanState) {
  const elapsed = numeric(elapsedState), mean = numeric(meanState);
  if (elapsed === null || elapsed < 0 || mean === null || mean <= 0) return null;
  return { elapsed, mean, percentage: Math.min(100, elapsed / mean * 100), remaining: Math.max(0, mean - elapsed), overrun: elapsed > mean };
}

export function durationLabel(value, lang) {
  if (!Number.isFinite(value) || value < 0) return "—";
  const seconds = Math.round(value), hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60);
  if (hours) return hours + " h " + (minutes ? minutes + " min" : "");
  if (minutes) return minutes + " min";
  return seconds + (lang === "it" ? " s" : " s");
}

export function normalizeDailySeries(rows) {
  // Lean stores the period's value in state; sum is a cumulative LTS baseline.
  // Never use sum as a daily reading and never fill absent days with zero.
  const points = new Map();
  for (const row of rows || []) {
    const value = row.state === null || row.state === undefined || row.state === "" ? NaN : Number(row.state);
    const timestamp = typeof row.start === "number" ? row.start : Date.parse(row.start);
    if (!Number.isFinite(value) || value < 0 || !Number.isFinite(timestamp)) continue;
    points.set(timestamp, { timestamp, value });
  }
  return [...points.values()].sort((a, b) => a.timestamp - b.timestamp);
}

export function historyRequest(entityId, now = Date.now()) {
  return {
    type: "recorder/statistics_during_period",
    start_time: new Date(now - 15 * 86400000).toISOString(),
    end_time: new Date(now).toISOString(),
    statistic_ids: [entityId], period: "day", types: ["state"],
  };
}

const historyCache = new WeakMap();
export function fetchDailyHistory(hass, entityId, { refresh = false } = {}) {
  const owner = hass.connection || hass;
  let cache = historyCache.get(owner);
  if (!cache) { cache = new Map(); historyCache.set(owner, cache); }
  const cached = cache.get(entityId);
  if (!refresh && cached && Date.now() - cached.time < 300000) return cached.promise;
  const promise = Promise.resolve().then(() => hass.callWS(historyRequest(entityId))).then(data => normalizeDailySeries(data[entityId]));
  cache.set(entityId, { time: Date.now(), promise });
  promise.catch(() => { if (cache.get(entityId)?.promise === promise) cache.delete(entityId); });
  return promise;
}

// Written by the integration when a valid cycle ends: external statistics, one
// point per hour, never purged. Duration is present for every cycle.
const CYCLE_METRICS = {
  energy: "energy", cost: "cost", selfShare: "from_self_percentage", self: "energy_from_self",
  solar: "energy_from_solar", battery: "energy_from_battery", grid: "energy_from_grid",
  savings: "energy_from_grid_savings", gridCost: "energy_from_grid_cost",
};
export const CYCLE_PAGE = 10;
const HOUR = 3600000;
const cycleStatistic = (prefix, suffix) => "energy_profiler:" + prefix + "_cycle_" + suffix;

function cyclePoints(rows) {
  const points = new Map();
  for (const row of rows || []) {
    const timestamp = typeof row.start === "number" ? row.start : Date.parse(row.start);
    if (!Number.isFinite(timestamp) || !Number.isFinite(row.mean)) continue;
    points.set(timestamp, { mean: row.mean, min: row.min ?? row.mean, max: row.max ?? row.mean });
  }
  return points;
}

// The duration series alone is a light index of every cycle; the other metrics
// are read only for the span on screen.
export async function fetchCycleHistory(hass, prefix, count = CYCLE_PAGE) {
  const request = (ids, start, end) => hass.callWS({
    type: "recorder/statistics_during_period", start_time: new Date(start).toISOString(),
    ...(end ? { end_time: new Date(end).toISOString() } : {}),
    statistic_ids: ids, period: "hour", types: ["mean", "min", "max"],
  });
  const durationId = cycleStatistic(prefix, "duration");
  const durations = cyclePoints((await request([durationId], 0))[durationId]);
  const index = [...durations.keys()].sort((a, b) => b - a), shown = index.slice(0, count);
  if (!shown.length) return { total: 0, cycles: [] };
  const names = Object.entries(CYCLE_METRICS).map(([name, suffix]) => [name, cycleStatistic(prefix, suffix)]);
  const data = await request(names.map(([, id]) => id), shown.at(-1), shown[0] + HOUR);
  const series = names.map(([name, id]) => [name, cyclePoints(data[id])]);
  return {
    total: index.length,
    cycles: shown.map(timestamp => {
      const duration = durations.get(timestamp);
      const cycle = { timestamp, duration };
      for (const [name, points] of series) cycle[name] = points.get(timestamp) || null;
      // One point per hour: different extremes mean that several cycles share it.
      cycle.several = duration.min !== duration.max;
      return cycle;
    }),
  };
}

export function cycleDeviation(value, mean) {
  if (!Number.isFinite(value) || value < 0 || !Number.isFinite(mean) || mean <= 0) return null;
  return Math.round((value / mean - 1) * 100);
}
