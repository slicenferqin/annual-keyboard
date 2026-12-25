import { localDay, total } from "./event.js";
import { agentName, isAgent } from "./agents.js";
import { canonical, costOf, familyName, familyOf, modelName } from "./models.js";
import { workHours } from "./hours.js";
import { countHabits } from "./habits.js";
import { commonest, countWords, keywords } from "./words.js";
import { awardTitles, verdictOf } from "./titles.js";

// 用过这么多次才算「认真用过」。
const SERIOUS_CALLS = 20;
const DAY = 86_400_000;

function ranked(map, all) {
  return [...map].map(([id, tokens]) => ({ id, tokens, share: all ? tokens / all : 0 })).sort((left, right) => right.tokens - left.tokens);
}

const bump = (map, key, value) => map.set(key, (map.get(key) ?? 0) + value);

/** 从第一天到最后一天，每天一条，没用的日子也占一条。 */
function eachDay(from, to) {
  const days = [];
  // 用中午推，躲开夏令时。
  for (let ts = Date.parse(`${from}T12:00:00`); localDay(ts) <= to; ts += DAY) days.push(localDay(ts));
  return days;
}

function longestRun(days, active) {
  let run = 0;
  let best = 0;
  for (const day of days) { run = active.has(day) ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

/**
 * 生成报告数据。这是唯一会写进网页和图片的东西：只有数字、日期、公开的产品名和词典里的词，
 * 没有原话、路径、项目名、会话编号。
 */
export function buildReport({ events: allEvents, prompts: allPrompts, sources, filledDays }, { year, hidden, note, by }) {
  const inYear = (ts) => new Date(ts).getFullYear() === year;
  const events = allEvents.filter(({ ts }) => inYear(ts));
  const prompts = allPrompts.filter(({ ts }) => inYear(ts));
  if (events.length === 0) return null;

  const sum = { tokens: 0, input: 0, cacheRead: 0, output: 0, calls: 0, cost: 0, unpriced: 0 };
  const models = new Map();
  const modelCalls = new Map();
  const families = new Map();
  const agents = new Map();
  const months = new Map();
  const perDay = new Map();
  const costPerDay = new Map();
  for (const event of events) {
    const tokens = total(event);
    const model = canonical(event.model);
    const family = familyOf(model);
    const day = event.day ?? localDay(event.ts);
    const cost = costOf(event, model);
    sum.tokens += tokens; sum.input += event.input + event.cacheWrite; sum.cacheRead += event.cacheRead; sum.output += event.output; sum.calls += event.calls;
    if (cost === null) sum.unpriced += tokens; else { sum.cost += cost; bump(costPerDay, day, cost); }
    bump(models, modelName(model), tokens);
    bump(modelCalls, modelName(model), event.calls);
    bump(families, family, tokens);
    bump(agents, agentName(event.agent), tokens);
    if (!months.has(day.slice(0, 7))) months.set(day.slice(0, 7), new Map());
    bump(months.get(day.slice(0, 7)), modelName(model), tokens);
    bump(perDay, day, tokens);
  }

  const promptDays = new Set(prompts.map(({ ts }) => localDay(ts)));
  const active = new Set([...perDay.keys(), ...promptDays]);
  const sorted = [...active].sort();
  const calendar = eachDay(sorted[0], sorted.at(-1));
  const dayTokens = (day) => perDay.get(day) ?? 0;
  const biggest = calendar.reduce((best, day) => (dayTokens(day) > dayTokens(best) ? day : best), calendar[0]);
  const familyRank = ranked(families, sum.tokens);

  const habits = countHabits(prompts);
  const said = countWords(prompts.filter(({ typed }) => typed).map(({ plain }) => plain));
  const stats = {
    total: { ...sum, activeDays: active.size, streak: longestRun(calendar, active) },
    hours: workHours(events, prompts),
    habits,
    models: {
      used: [...modelCalls].filter(([name, calls]) => calls >= SERIOUS_CALLS && name !== modelName("")).length,
      top: ranked(models, sum.tokens).slice(0, 8).map(({ id, tokens, share }) => ({ name: id, tokens, share })),
    },
  };
  return {
    year, from: calendar[0], to: calendar.at(-1),
    ...stats,
    families: familyRank.map(({ id, tokens, share }) => ({ id, name: familyName(id), tokens, share })),
    agents: ranked(agents, sum.tokens).map(({ id, tokens, share }) => ({ name: id, tokens, share })),
    months: [...months].sort(([left], [right]) => (left < right ? -1 : 1)).map(([month, used]) => {
      const [top] = ranked(used, 0);
      return { month, tokens: [...used.values()].reduce((all, tokens) => all + tokens, 0), top: top.id };
    }),
    biggest: { day: biggest, tokens: dayTokens(biggest), cost: costPerDay.get(biggest) ?? 0 },
    words: keywords(said, 24, hidden),
    phrases: commonest(said, 20, hidden),
    titles: awardTitles(stats),
    verdict: verdictOf(habits),
    note: note ? { text: note, by: by || "你的 agent" } : null,
    sources: sources.map((id) => (isAgent(id) ? agentName(id) : id)), filledDays,
  };
}
