import { total, localDay } from "./event.js";
import { isAgent, OTHER_AGENT } from "./agents.js";

const MATCH_WINDOW = 30 * 60_000;
// 输出很短的请求容易撞数，不拿来认同一条。
const DISTINCT_OUTPUT = 50;
// cc-switch 比会话多出这么多才算会话确实缺了。
const MISSING_RATIO = 1.1;

/**
 * 会话之间去重。分叉会话会抄一遍历史，工具之间也会互相导入（比如 omp 导入 dsh 的会话）。
 * sources 按「原产地在前」排，后面的遇到同一条就丢。
 */
export function dedupeSessions(sources) {
  const owner = new Map();
  const exact = new Set();
  const kept = [];
  for (const { agent, events } of sources) {
    for (const event of events) {
      const same = `${event.ts}|${event.output}|${event.cacheRead}|${event.input}`;
      if (exact.has(same)) continue;
      exact.add(same);
      if (event.output > DISTINCT_OUTPUT) {
        const key = `${event.output}|${event.cacheRead}|${event.cacheRead ? "" : event.input}`;
        const first = owner.get(key);
        if (first && first !== agent) continue;
        owner.set(key, agent);
      }
      kept.push(event);
    }
  }
  return kept;
}

function takeNearest(index, key, ts, used) {
  let best = null;
  for (const event of index.get(key) ?? []) {
    const gap = Math.abs(event.ts - ts);
    if (gap < MATCH_WINDOW && !used.has(event) && (!best || gap < Math.abs(best.ts - ts))) best = event;
  }
  return best;
}

function indexBy(events, keyOf) {
  const index = new Map();
  for (const event of events) {
    const key = keyOf(event);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(event);
  }
  return index;
}

/**
 * 网关流水和会话对账：同一次请求两边都有，只留流水那条；工具名以会话为准，
 * 因为流水只能看请求头，会话文件才知道是谁写的。会话里对不上的（没走网关的）照样算。
 */
export function mergeLedger(ledger, sessions) {
  const exact = indexBy(ledger, (event) => `${event.output}|${event.cacheRead}`);
  const loose = indexBy(ledger, (event) => event.output);
  const used = new Map();
  const extra = [];
  for (const event of sessions) {
    const hit = takeNearest(exact, `${event.output}|${event.cacheRead}`, event.ts, used)
      ?? (event.output > DISTINCT_OUTPUT ? takeNearest(loose, event.output, event.ts, used) : null);
    if (hit) used.set(hit, event.agent);
    else extra.push(event);
  }
  return [...ledger.map((event) => (used.has(event) ? { ...event, agent: used.get(event) } : event)), ...extra];
}

/** 会话删掉的日子用 cc-switch 的按天汇总补。只在「确实删过」且「它明显数得更多」时才用，因为它会把归档会话数两遍。 */
export function fillDeleted(events, ccDays, deleted) {
  const calls = new Map();
  for (const event of events) {
    const key = `${event.agent}|${localDay(event.ts)}`;
    calls.set(key, (calls.get(key) ?? 0) + event.calls);
  }
  const replaced = new Set();
  const filled = [];
  for (const [key, rows] of ccDays) {
    const [agent, day] = key.split("|");
    const covered = calls.get(key) ?? 0;
    const counted = rows.reduce((sum, row) => sum + row.calls, 0);
    const gone = covered === 0 || (deleted.has(agent) && day <= deleted.get(agent));
    if (!gone || counted <= covered * MISSING_RATIO) continue;
    replaced.add(key);
    filled.push(...rows);
  }
  return { events: [...events.filter((event) => !replaced.has(`${event.agent}|${localDay(event.ts)}`)), ...filled], filledDays: replaced.size };
}

export function mergeUsage({ ledger, sessions, ccDays, deleted }) {
  const merged = mergeLedger(ledger, dedupeSessions(sessions)).filter((event) => total(event) > 0 || event.unknown);
  const { events, filledDays } = fillDeleted(merged, ccDays, deleted);
  return {
    filledDays,
    events: events.map((event) => (isAgent(event.agent) ? event : { ...event, agent: OTHER_AGENT })).sort((left, right) => left.ts - right.ts),
  };
}
