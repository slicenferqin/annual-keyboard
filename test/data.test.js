import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { eachJson } from "../src/io.js";
import { total, usage } from "../src/event.js";
import { dedupeSessions, fillDeleted, mergeLedger } from "../src/merge.js";
import { groupDays } from "../src/sources/ccswitch.js";
import { cleanPrompts } from "../src/prompts.js";

const NOON = Date.parse("2026-08-05T12:00:00");
const MINUTE = 60_000;
const event = (fields) => usage({ ts: NOON, agent: "omp", model: "m", input: 10, cacheRead: 1000, output: 200, ...fields });
const ccRow = (fields) => ({ day: "2026-08-05", app: "codex", provider: "_codex_session", model: "m", calls: 1, input: 100, output: 10, cr: 60, cw: 0, semantics: 2, ...fields });

function readZstd(t, bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "annual-keyboard-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = path.join(dir, "session.jsonl.zstd");
  fs.writeFileSync(file, bytes);
  const rows = [];
  eachJson(file, null, (row) => rows.push(row.n));
  return rows;
}

const frame = (n) => zlib.zstdCompressSync(Buffer.from(`${JSON.stringify({ n })}\n`));

test("分段追加的 zstd 要读到最后一段", (t) => {
  assert.deepEqual(readZstd(t, Buffer.concat([frame(1), frame(2), frame(3)])), [1, 2, 3]);
});

test("最后一段只写了一半时，前面的照样读出来", (t) => {
  assert.deepEqual(readZstd(t, Buffer.concat([frame(1), frame(2), frame(3).subarray(0, 8)])), [1, 2]);
});

test("被别的工具导入的会话只算一次，归原产地", () => {
  const kept = dedupeSessions([
    { agent: "dsh", events: [event({ agent: "dsh" })] },
    { agent: "omp", events: [event({ ts: NOON + 86_400_000 })] },
  ]);
  assert.deepEqual(kept.map(({ agent }) => agent), ["dsh"]);
});

test("网关和会话是同一次请求时只留一条，工具名以会话为准", () => {
  const merged = mergeLedger([event({ agent: "claude", cacheWrite: 7 })], [event({ agent: "dsh", ts: NOON + 1000 }), event({ agent: "dsh", output: 999 })]);
  assert.deepEqual(merged.map(({ agent, output, cacheWrite }) => [agent, output, cacheWrite]), [["dsh", 200, 7], ["dsh", 999, 0]]);
});

test("cc-switch 把归档会话数了两遍时，以会话为准", () => {
  const days = groupDays([ccRow({ calls: 2 })]);
  const { events, filledDays } = fillDeleted([event({ agent: "codex" })], days, new Map());
  assert.equal(filledDays, 0);
  assert.deepEqual(events.map(({ output }) => output), [200]);
});

test("会话删掉的日子用 cc-switch 补，不和残留的会话相加", () => {
  const days = groupDays([ccRow({ calls: 5 })]);
  const { events, filledDays } = fillDeleted([event({ agent: "codex" })], days, new Map([["codex", "2026-08-06"]]));
  assert.equal(filledDays, 1);
  assert.deepEqual(events.map(({ calls }) => calls), [5]);
});

test("cc-switch 同一天的会话导入和代理经手取大的，不相加；含缓存的输入要扣掉缓存", () => {
  const [rows] = groupDays([ccRow(), ccRow({ provider: "uuid", semantics: 1, output: 50 })]).values();
  assert.equal(rows.length, 1);
  assert.equal(total(rows[0]), 170);
  const [inclusive] = groupDays([ccRow({ semantics: 1 })]).values();
  assert.equal(inclusive[0].input, 40);
});

test("用户的话：剔掉注入，合并两处记录的同一句，路径开头不算命令", () => {
  const say = (text, minutes = 0) => ({ ts: NOON + minutes * MINUTE, agent: "claude", text });
  const rows = cleanPrompts([
    say("继续"), say("继续", 1), say("继续", 30), say("<system-reminder>别管我</system-reminder>"), say("/usage"), say("/Users/me/a.csv 看下这个"),
  ]);
  assert.deepEqual(rows.map(({ plain, command }) => [plain, command]), [["继续", false], ["/usage", true], ["看下这个", false], ["继续", false]]);
});
