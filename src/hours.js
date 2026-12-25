import { localDay } from "./event.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// 两句话隔了半小时以上，就当你离开过。
const AWAY = 30 * MINUTE;
// 说完最后一句总还要看一会儿。
const TAIL = 5 * MINUTE;
// agent 两次请求之间在跑命令、读文件，隔得不久就算同一段活。
const AGENT_PAUSE = 5 * MINUTE;
// 凌晨 5 点前算前一天的夜里。
const NIGHT_END = 5 * HOUR;

export const workDay = (ts) => localDay(ts - NIGHT_END);

/** 把 [开始, 结束] 合并成不重叠的时段，相隔不超过 gap 的连成一段。 */
export function mergeSpans(spans, gap) {
  const merged = [];
  for (const [start, end] of spans.toSorted((left, right) => left[0] - right[0])) {
    const last = merged.at(-1);
    if (last && start - last[1] <= gap) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

const lengthOf = (spans) => spans.reduce((sum, [start, end]) => sum + end - start, 0);

function overlap(left, right) {
  let sum = 0;
  for (let i = 0, j = 0; i < left.length && j < right.length;) {
    sum += Math.max(0, Math.min(left[i][1], right[j][1]) - Math.max(left[i][0], right[j][0]));
    if (left[i][1] < right[j][1]) i += 1; else j += 1;
  }
  return sum;
}

/** 24 个钟点各占多少小时。 */
function byClock(spans) {
  const hours = new Array(24).fill(0);
  for (const [start, end] of spans) {
    for (let at = start; at < end;) {
      const date = new Date(at);
      const next = Math.min(end, date.setMinutes(60, 0, 0));
      hours[new Date(at).getHours()] += (next - at) / HOUR;
      at = next;
    }
  }
  return hours;
}

function peakLanes(events) {
  const lanes = new Map();
  for (const event of events) {
    if (!event.session) continue;
    if (!lanes.has(event.session)) lanes.set(event.session, []);
    lanes.get(event.session).push([event.ts, event.ts + event.ms]);
  }
  const edges = [];
  for (const spans of lanes.values()) for (const [start, end] of mergeSpans(spans, AGENT_PAUSE)) edges.push([start, 1], [end, -1]);
  edges.sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  let open = 0;
  let peak = 0;
  let at = 0;
  for (const [ts, change] of edges) {
    open += change;
    if (open > peak) { peak = open; at = ts; }
  }
  return { peak, day: peak ? localDay(at) : null };
}

/** 都是估算：你在不在场按发消息的间隔推，agent 干没干活按请求的起止推。 */
export function workHours(events, prompts) {
  const timed = events.filter((event) => !event.day);
  const you = mergeSpans(prompts.map(({ ts }) => [ts, ts + TAIL]), AWAY - TAIL);
  const agent = mergeSpans(timed.map(({ ts, ms }) => [ts, ts + ms]), AGENT_PAUSE);
  const perDay = new Map();
  let longest = [0, 0];
  for (const span of you) {
    const day = workDay(span[0]);
    perDay.set(day, (perDay.get(day) ?? 0) + span[1] - span[0]);
    if (span[1] - span[0] > longest[1] - longest[0]) longest = span;
  }
  const [busiest] = [...perDay].sort((left, right) => right[1] - left[1]);
  const latest = prompts.reduce((late, { ts }) => {
    const clock = (time) => { const date = new Date(time - NIGHT_END); return date.getHours() * 60 + date.getMinutes(); };
    return !late || clock(ts) > clock(late) ? ts : late;
  }, 0);
  const agentTotal = lengthOf(agent);
  return {
    you: lengthOf(you) / HOUR,
    agent: agentTotal / HOUR,
    alone: (agentTotal - overlap(agent, you)) / HOUR,
    youByClock: byClock(you),
    agentByClock: byClock(agent),
    days: perDay.size,
    nights: new Set(prompts.filter(({ ts }) => new Date(ts).getHours() < 5).map(({ ts }) => workDay(ts))).size,
    latest: latest ? { day: workDay(latest), time: new Date(latest).toTimeString().slice(0, 5) } : null,
    longest: { hours: lengthOf([longest]) / HOUR, day: longest[0] ? workDay(longest[0]) : null },
    busiest: busiest ? { hours: busiest[1] / HOUR, day: busiest[0] } : null,
    lanes: peakLanes(timed),
  };
}
