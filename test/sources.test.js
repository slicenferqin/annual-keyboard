import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { collect } from "../src/collect.js";

const NOON = Date.parse("2026-08-05T12:00:00");
const DAY = 86_400_000;

function fakeHome(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "annual-keyboard-"));
  t.after(() => fs.rmSync(home, { recursive: true }));
  const write = (file, rows) => {
    fs.mkdirSync(path.dirname(path.join(home, file)), { recursive: true });
    fs.writeFileSync(path.join(home, file), rows.map((row) => JSON.stringify(row)).join("\n"));
  };
  return { home, write };
}

const tokensOf = ({ events }) => events.map(({ input, cacheRead, cacheWrite, output }) => [input, cacheRead, cacheWrite, output]);
const saidIn = ({ prompts }) => prompts.map(({ plain }) => plain);

const buddySays = (text, at = 0) => ({ type: "message", role: "user", timestamp: NOON + at, content: [{ type: "input_text", text }] });
const buddyCall = (fields) => ({ id: "c", type: "function_call", timestamp: NOON, ...fields });

test("WorkBuddy：三种用量写法都要扣掉缓存，同一次回复写了两行只算一次，同一条消息里的下一次请求照算", (t) => {
  const { home, write } = fakeHome(t);
  const first = { input_tokens: 24486, output_tokens: 300, cache_read_input_tokens: 14720 };
  write(".workbuddy/projects/p/a.jsonl", [
    { id: "1", type: "message", role: "assistant", status: "completed", timestamp: NOON, providerData: { model: "glm-5.2", messageId: "m1" }, message: { usage: first } },
    buddyCall({ timestamp: NOON + 50, providerData: { model: "glm-5.2", messageId: "m1" }, message: { usage: first } }),
    buddyCall({ timestamp: NOON + 9000, providerData: { requestModelId: "custom-local:hy4-free", messageId: "m1", usage: { inputTokens: 30000, outputTokens: 80, inputTokensDetails: [{ cached_tokens: 24000 }] } } }),
    { type: "credit-usage", timestamp: NOON, usage: { input_tokens: 5, output_tokens: 5 } },
  ]);
  write(".workbuddy/projects/p/a/subagents/agent-1.jsonl", [
    buddyCall({ timestamp: NOON + 20000, providerData: { model: "glm-5.2", messageId: "m2", rawUsage: { prompt_tokens: 100, completion_tokens: 60, prompt_cache_hit_tokens: 40 } } }),
  ]);
  const data = collect(home, {});
  assert.deepEqual(tokensOf(data), [[9766, 14720, 0, 300], [6000, 24000, 0, 80], [60, 40, 0, 60]]);
  assert.deepEqual(data.events.map(({ model }) => model), ["glm-5.2", "hy4-free", "glm-5.2"]);
  assert.deepEqual(data.sources, ["workbuddy"]);
});

test("WorkBuddy：只留用户的原话，不算外面包的上下文、子代理和定时任务；国际版目录也读", (t) => {
  const { home, write } = fakeHome(t);
  write(".workbuddy/projects/p/a.jsonl", [
    buddySays("<system-reminder data-role=\"user-context\">今天是周三</system-reminder>\n<user_query>帮我写周报</user_query>"),
    buddySays("<system-reminder>别管我</system-reminder>"),
    buddySays("<system-reminder>别管我</system-reminder>\n继续", 60_000),
    buddySays("<automation_system_reminder>到点了</automation_system_reminder><user_query>每日汇总</user_query>", 120_000),
  ]);
  write(".workbuddy/projects/p/a/subagents/agent-1.jsonl", [buddySays("你是子代理")]);
  write(".workbuddy/projects/Users-me-WorkBuddy-automation-1/b.jsonl", [buddySays("定时检查邮箱")]);
  write(".workbuddy-ai/projects/p/c.jsonl", [buddySays("翻译成英文", 180_000)]);
  assert.deepEqual(saidIn(collect(home, {})), ["帮我写周报", "继续", "翻译成英文"]);
});

function zcode(t, { total = true } = {}) {
  const { home } = fakeHome(t);
  const dir = path.join(home, ".zcode", "cli", "db");
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, "db.sqlite"));
  t.after(() => db.isOpen && db.close());
  db.exec(`CREATE TABLE session (id TEXT PRIMARY KEY, parent_id TEXT);
    CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, data TEXT);
    CREATE TABLE part (id TEXT PRIMARY KEY, message_id TEXT, session_id TEXT, data TEXT);
    CREATE TABLE model_usage (id TEXT PRIMARY KEY, session_id TEXT, model_id TEXT, started_at INTEGER, completed_at INTEGER, input_tokens INTEGER,
      output_tokens INTEGER, reasoning_tokens INTEGER, cache_creation_input_tokens INTEGER, cache_read_input_tokens INTEGER${total ? ", computed_total_tokens INTEGER" : ""});
    INSERT INTO session VALUES ('main', NULL), ('child', 'main');`);
  let id = 0;
  return {
    home,
    message(ts, data, text, session = "main", part = {}) {
      id += 1;
      db.prepare("INSERT INTO message VALUES (?, ?, ?, ?)").run(`m${id}`, session, ts, JSON.stringify(data));
      if (text) db.prepare("INSERT INTO part VALUES (?, ?, ?, ?)").run(`p${id}`, `m${id}`, session, JSON.stringify({ type: "text", text, ...part }));
    },
    request(ts, ...numbers) {
      id += 1;
      const values = [`u${id}`, "main", "GLM-5.3", ts, ts + 2000, ...numbers];
      db.prepare(`INSERT INTO model_usage VALUES (${values.map(() => "?").join(", ")})`).run(...values);
    },
  };
}

const answer = (input, output, reasoning, read) => ({ role: "assistant", modelId: "GLM-5.3", tokens: { input, output, reasoning, cache: { read, write: 0 } } });

test("ZCode：用量表只留最近的，更早的从消息里补，重叠的日子不重复算", (t) => {
  const db = zcode(t);
  db.message(NOON - 60 * DAY, answer(200, 100, 30, 5000));
  db.message(NOON + 500, answer(100, 90, 0, 900));
  db.request(NOON, 1000, 90, 20, 0, 900, 1090); // 含缓存
  db.request(NOON + DAY, 100, 90, 20, 0, 900, 1110); // 各是各的
  const data = collect(db.home, {});
  assert.deepEqual(tokensOf(data), [[200, 5000, 0, 130], [100, 900, 0, 90], [100, 900, 0, 110]]);
  assert.deepEqual(data.events.map(({ ms }) => ms), [0, 2000, 2000]);
});

test("ZCode：消息上的输入含缓存时要扣掉；旧版用量表少一列也能读", (t) => {
  const db = zcode(t, { total: false });
  db.message(NOON - 60 * DAY, answer(5200, 100, 30, 5000));
  db.request(NOON, 1000, 90, 20, 0, 900);
  assert.deepEqual(tokensOf(collect(db.home, {})), [[200, 5000, 0, 100], [100, 900, 0, 90]]);
});

test("ZCode：只留真人说的话，新旧两种记号都认", (t) => {
  const db = zcode(t);
  const user = (origin, kind) => ({ role: "user", semantics: { origin, kind } });
  db.message(NOON, user("real_user", "user_prompt"), "看下这个报错");
  db.message(NOON + 1, user("agent_runtime", "system_reminder"), "今天是周三");
  db.message(NOON + 2, user("agent_runtime", "background_notification"), "后台任务完成");
  db.message(NOON + 3, { role: "user" }, "旧版说的话");
  db.message(NOON + 4, { role: "user", synthetic: true, visibility: "model-only" }, "旧版塞的上下文");
  db.message(NOON + 5, { role: "user" }, "附带的说明", "main", { synthetic: true });
  db.message(NOON + 6, { role: "user" }, "主代理派的活", "child");
  db.message(NOON + 7, { role: "assistant" }, "好的");
  assert.deepEqual(saidIn(collect(db.home, {})), ["看下这个报错", "旧版说的话"]);
});

test("装过读不到记录的工具时要说出来", (t) => {
  const { home, write } = fakeHome(t);
  assert.deepEqual(collect(home, {}).warnings, []);
  write("Library/Application Support/Trae CN/x.json", []);
  assert.match(collect(home, {}).warnings.join(), /Trae.*没算进去/);
});
