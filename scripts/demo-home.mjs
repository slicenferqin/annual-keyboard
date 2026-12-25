// 造一个假的主目录，里面是编出来的会话：给 README 配图和试跑用，不含任何真人的数据。
// 用法：node scripts/demo-home.mjs <空目录> [年份]，再 node src/cli.js --home <空目录>
import fs from "node:fs";
import path from "node:path";

const [home, yearText = String(new Date().getFullYear())] = process.argv.slice(2);
if (!home) { console.error("用法：node scripts/demo-home.mjs <空目录> [年份]"); process.exit(1); }
if (fs.existsSync(home) && fs.readdirSync(home).length) { console.error(`${home} 不是空目录，换一个`); process.exit(1); }
const year = Number(yearText);

let state = 20_261_225;
const random = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
  mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
};
const between = (from, to) => Math.round(from + (to - from) * random());
const pick = (list) => list[Math.floor(random() * list.length)];

// 每两个月换一次主力，背光才有好看的颜色。
const SEASONS = [
  [["claude", "claude-sonnet-4-5"], ["omp", "deepseek-v3.2"]],
  [["omp", "kimi-k2"], ["claude", "claude-sonnet-4-5"]],
  [["gemini", "gemini-2.5-pro"], ["omp", "qwen3-coder"]],
  [["codex", "gpt-5"], ["gemini", "gemini-2.5-pro"]],
  [["claude", "claude-opus-4-5"], ["codex", "gpt-5"]],
  [["claude", "claude-opus-4-5"], ["omp", "glm-4.6"], ["codex", "gpt-5"]],
];
const THINGS = ["首页的动画", "登录接口", "缓存", "分享图的排版", "提示词", "部署脚本", "数据报表", "组件的配色", "小红书封面", "搜索", "日志", "测试"];
const LINES = [
  () => "继续", () => "继续", () => "好的，继续",
  () => `看下${pick(THINGS)}`, () => `看下${pick(THINGS)}为什么报错`, () => `${pick(THINGS)}不对，重新做`, () => `感觉${pick(THINGS)}还差点意思`,
  () => `直接改${pick(THINGS)}`, () => `优化一下${pick(THINGS)}`, () => `${pick(THINGS)}太丑了，再改一版`, () => `帮我写${pick(THINGS)}的方案`,
  () => "还是没生效", () => "你确定吗？", () => "再想想", () => "不错，提交吧", () => "现在什么进度了", () => "为什么又挂了", () => `给${pick(THINGS)}加个开关`,
];
const RARE = [() => "谢谢", () => "完美", () => "还有多少额度"];

const write = {
  claude: { file: (id) => `.claude/projects/demo/${id}.jsonl`,
    say: (ts, text) => ({ type: "user", timestamp: new Date(ts).toISOString(), message: { role: "user", content: text } }),
    use: (ts, model, [input, cached, output], id) => ({ type: "assistant", timestamp: new Date(ts).toISOString(), message: { id, model, usage: { input_tokens: input, cache_read_input_tokens: cached, cache_creation_input_tokens: 0, output_tokens: output } } }) },
  codex: { file: (id) => `.codex/sessions/${id}.jsonl`,
    open: (ts, model) => ({ type: "turn_context", timestamp: new Date(ts).toISOString(), payload: { model } }),
    say: (ts, text) => ({ type: "response_item", timestamp: new Date(ts).toISOString(), payload: { type: "message", role: "user", content: [{ type: "input_text", text }] } }),
    use: (ts, model, [input, cached, output]) => ({ type: "event_msg", timestamp: new Date(ts).toISOString(), payload: { type: "token_count", info: { total_token_usage: { at: ts }, last_token_usage: { input_tokens: input + cached, cached_input_tokens: cached, output_tokens: output } } } }) },
  gemini: { file: (id) => `.gemini/tmp/demo/chats/session-${id}.jsonl`,
    say: (ts, text, id) => ({ id, type: "user", timestamp: new Date(ts).toISOString(), content: text }),
    use: (ts, model, [input, cached, output], id) => ({ id, type: "gemini", timestamp: new Date(ts).toISOString(), model, tokens: { input: input + cached, cached, output } }) },
  omp: { file: (id) => `.omp/agent/sessions/demo/${id}.jsonl`,
    say: (ts, text, id) => ({ type: "message", id, message: { role: "user", timestamp: ts, content: [{ type: "text", text }] } }),
    use: (ts, model, [input, cached, output], id) => ({ type: "message", id, message: { role: "assistant", timestamp: ts, duration: 20_000, model, usage: { input, cacheRead: cached, cacheWrite: 0, output } } }) },
};

let serial = 0;
const id = () => `demo-${(serial += 1)}`;
let sessions = 0;
for (const day = new Date(year, 0, 9); day < new Date(year, 11, 25); day.setDate(day.getDate() + 1)) {
  const weekend = [0, 6].includes(day.getDay());
  if (random() < (weekend ? 0.45 : 0.12)) continue;
  const progress = day.getMonth() / 11;
  const heavy = 0.3 + progress * 0.9 + (random() < 0.06 ? 2 : 0);
  for (let count = between(1, 1 + heavy * 2); count > 0; count -= 1) {
    const [agent, model] = random() < 0.72 ? SEASONS[day.getMonth() >> 1][0] : pick(SEASONS[day.getMonth() >> 1]);
    const format = write[agent];
    let ts = new Date(day).setHours(random() < 0.12 ? between(22, 25) : between(9, 21), between(0, 59), between(0, 59));
    const rows = format.open ? [format.open(ts, model)] : [];
    for (let turns = between(3, 6 + heavy * 5); turns > 0; turns -= 1) {
      rows.push(format.say(ts, (random() < 0.015 ? pick(RARE) : pick(LINES))(), id()));
      const next = ts + between(200, 900) * 1000;
      for (let at = ts + between(5, 20) * 1000; at < next - 60_000; at += between(15, 70) * 1000) {
        rows.push(format.use(at, model, [between(400, 4000), between(20_000, 120_000 * heavy), between(200, 2400)], id()));
      }
      ts = next;
    }
    const file = path.join(home, format.file(id()));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`);
    sessions += 1;
  }
}
console.log(`写了 ${sessions} 个假会话到 ${path.resolve(home)}`);
