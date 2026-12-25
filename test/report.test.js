import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { collect } from "../src/collect.js";
import { usage } from "../src/event.js";
import { countHabits } from "../src/habits.js";
import { workHours } from "../src/hours.js";
import { canonical, costOf, familyOf, modelName } from "../src/models.js";
import { cleanPrompts } from "../src/prompts.js";
import { buildReport } from "../src/report.js";
import { keywords } from "../src/words.js";

const at = (clock, day = "2026-08-05") => Date.parse(`${day}T${clock}`);
const MINUTE = 60_000;
const event = (fields) => usage({ ts: at("12:00:00"), agent: "claude", model: "claude-opus-5-5", input: 10, cacheRead: 1000, output: 200, ...fields });
/** 隔 40 分钟说一句，免得被当成同一句合并。 */
const said = (texts, start = at("09:00:00", "2026-03-01")) => cleanPrompts(texts.map((text, index) => ({ ts: start + index * 40 * MINUTE, agent: "claude", text })));
const REPORT = { year: 2026, hidden: new Set() };
const report = (events, prompts, options) => buildReport({ events, prompts, sources: ["cc-switch", "claude"], filledDays: 0 }, { ...REPORT, ...options });

test("工时：半小时内的话连成一段，agent 在你走后干的单独算", () => {
  const prompts = ["10:00:00", "10:20:00", "12:00:00"].map((clock) => ({ ts: at(clock) }));
  const hours = workHours([event({ ms: 30 * MINUTE })], prompts);
  assert.equal(Math.round(hours.you * 60), 30);
  assert.equal(Math.round(hours.agent * 60), 30);
  assert.equal(Math.round(hours.alone * 60), 25);
});

test("工时：凌晨两点比晚上十一点更晚，算前一天的夜里", () => {
  const { latest } = workHours([], [{ ts: at("23:50:00") }, { ts: at("02:30:00", "2026-08-06") }, { ts: at("08:00:00", "2026-08-07") }]);
  assert.deepEqual(latest, { day: "2026-08-05", time: "02:30" });
});

test("继续：只认整条都是继续的，带了别的活不算", () => {
  const { continueOnly } = countHabits(said(["继续", "好的，继续吧", "继续。", "继续优化首页", "continue"]));
  assert.equal(continueOnly, 4);
});

test("习惯只看手打的话：粘贴的长文里有多少「不对」都不算", () => {
  const { typed, no } = countHabits(said(["这个不对", "这一段不对。".repeat(80), "## 标题 - 不对 - 不行"]));
  assert.deepEqual([typed, no], [1, 1]);
});

test("关键词里不出现人名、项目名、尴尬话题和自己藏起来的词", () => {
  const texts = new Array(6).fill("帮我把 nightowl 的部署脚本改一下，张伟说工资报表的接口也要改");
  const found = keywords(texts, 50, new Set(["脚本"])).map(({ word }) => word);
  assert.ok(found.includes("部署") && found.includes("接口"), found.join(" "));
  for (const word of ["nightowl", "张伟", "工资", "脚本"]) assert.ok(!found.includes(word), `${word} 不该出现`);
});

test("模型名：各渠道写法归成一个，认不出来的不显示原名", () => {
  for (const raw of ["claude-opus-5-5", "anthropic/claude-opus-5-5", "claude-opus-5.5-thinking", "claude-opus-5-5-20261101"]) {
    assert.equal(modelName(canonical(raw)), "Claude Opus 5.5", raw);
  }
  assert.equal(canonical("claude-sonnet-4-20250514"), "claude-sonnet-4");
  assert.equal(modelName(canonical("my-company-internal-v2")), "其他模型");
  assert.equal(familyOf("gpt-5"), "gpt");
  assert.equal(costOf(event({}), "my-company-internal-v2"), null);
});

test("话太少时不按占比发称号，没说过话也有得显示", () => {
  assert.deepEqual(report([event({})], said(["继续", "不对", "看下"])).titles.map(({ id, proof }) => [id, proof]), [["seed", "一共说了 3 句话"]]);
  assert.equal(report([event({})], []).titles[0].proof, "一共有 1 天的记录");
});

test("称号按超过及格线的倍数排，最突出的当正称号", () => {
  const texts = [...new Array(20).fill("继续"), ...new Array(20).fill("不对，重新做"), ...new Array(10).fill("给首页加个按钮")];
  const titles = report([event({})], said(texts)).titles.map(({ name }) => name);
  assert.deepEqual(titles.slice(0, 2), ["继续小子", "PUA 大师"]);
});

test("报告里没有原话、路径和内部代号，别的年份不算", () => {
  const prompts = said(["把 nightowl 的首页改成深色，放到 /Users/someone/secret", ...new Array(5).fill("看下部署")]);
  const made = report([event({ session: "/Users/someone/secret/a.jsonl", model: "my-company-internal-v2", agent: "secret-agent" }), event({ ts: at("12:00:00", "2025-08-05") })], prompts);
  const text = JSON.stringify(made);
  for (const secret of ["nightowl", "someone", "secret", "internal", "深色"]) assert.ok(!text.includes(secret), `${secret} 漏出来了`);
  assert.equal(made.total.calls, 1);
  assert.deepEqual(made.sources, ["cc-switch", "Claude Code"]);
  assert.equal(report([event({})], prompts, { year: 2024 }), null);
});

test("Claude 的默认目录和环境变量指的目录都读，同一条只算一次", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "annual-keyboard-"));
  t.after(() => fs.rmSync(home, { recursive: true }));
  const save = (root, ids) => {
    fs.mkdirSync(path.join(root, "projects", "p"), { recursive: true });
    fs.writeFileSync(path.join(root, "projects", "p", "s.jsonl"), ids.map((id) => JSON.stringify({
      type: "assistant", timestamp: "2026-08-05T04:00:00Z", message: { id, model: "claude-opus-5-5", usage: { input_tokens: 1, output_tokens: Number(id) } },
    })).join("\n"));
  };
  save(path.join(home, ".claude"), ["1", "2"]);
  save(path.join(home, "other"), ["2", "3"]);
  const outputs = (env) => collect(home, env).events.map(({ output }) => output).sort();
  assert.deepEqual(outputs({ CLAUDE_CONFIG_DIR: path.join(home, "other") }), [1, 2, 3]);
  assert.deepEqual(outputs({}), [1, 2]);
});

const layKeys = new Function(`${fs.readFileSync(new URL("../src/web/keyboard.js", import.meta.url), "utf8")}; return layKeys;`)();
const phrasesOf = (counts) => Object.entries(counts).map(([word, count]) => ({ word, count }));

test("键盘：说得越多磨得越秃，没说过的谢谢是全新的，每排都铺满不重叠", () => {
  for (const counts of [{ 看下: 467, 感觉: 421, 继续: 360, 不对: 141, 直接: 132, 为什么: 117, 优化一下: 114, 不够好: 91 }, { 看下: 9, 继续: 5 }, { 直接: 3 }]) {
    const { keys } = layKeys({ phrases: phrasesOf(counts), habits: { thanks: 0 }, families: [] });
    assert.ok(keys.length <= 8);
    const byCount = [...keys].sort((left, right) => left.count - right.count).map(({ wear }) => wear);
    assert.deepEqual(byCount, [...byCount].sort((left, right) => left - right));
    assert.ok(byCount[0] === 0 && byCount.at(-1) <= 1);
    for (const row of Map.groupBy(keys, ({ z }) => z).values()) {
      const edges = row.flatMap(({ x, half }) => [x - half, x + half]);
      assert.ok(Math.abs(edges[0] + 3) < 1e-9 && Math.abs(edges.at(-1) - 3) < 1e-9);
      for (let index = 1; index + 1 < edges.length; index += 2) assert.ok(Math.abs(edges[index] - edges[index + 1]) < 1e-9);
    }
    assert.equal(keys.find(({ role }) => role === "bar").word, counts.继续 ? "继续" : "直接");
  }
});

test("键盘：没有聊天记录时印模型家族，不印谢谢", () => {
  const { keys, spoken } = layKeys({ phrases: [], habits: { thanks: 0 }, families: [{ name: "Claude", share: 0.7 }, { name: "GPT", share: 0.3 }] });
  assert.equal(spoken, false);
  assert.deepEqual(keys.map(({ word, label }) => [word, label]), [["GPT", "30%"], ["Claude", "70%"]]);
});
