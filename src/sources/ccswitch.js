import path from "node:path";
import { exists, withDb } from "../io.js";
import { usage, total, localDay } from "../event.js";

// input_token_semantics：2 = 输入已扣掉缓存，1 = 输入含缓存，0 = 旧数据，按工具各自的习惯。
const FRESH = 2;
const TOTAL = 1;
const CACHE_INCLUSIVE = new Set(["codex", "gemini", "grokbuild", "opencode"]);
const SESSION_PROVIDER = /^_.*session$/;
const AGENTS = { "claude-desktop": "claude", grokbuild: "grok", agy: "antigravity" };

const agentOf = (app) => AGENTS[app] ?? app;

function freshInput(row) {
  const inclusive = row.semantics === TOTAL || (row.semantics !== FRESH && CACHE_INCLUSIVE.has(row.app));
  return inclusive ? Math.max(0, row.input - row.cr - row.cw) : row.input;
}

/**
 * cc-switch 的按天用量，键是「工具|日期」。同一天同一工具可能既有「会话导入」又有「代理经手」两份，
 * 内容重叠，所以逐天取 token 多的那份，不相加。
 */
export function groupDays(rows) {
  const split = new Map();
  for (const row of rows) {
    const agent = agentOf(row.app);
    const key = `${agent}|${row.day}`;
    if (!split.has(key)) split.set(key, { session: [], proxy: [] });
    split.get(key)[SESSION_PROVIDER.test(row.provider) ? "session" : "proxy"].push(usage({
      ts: Date.parse(`${row.day}T12:00:00`), day: row.day, agent, model: row.model, calls: row.calls,
      input: freshInput(row), cacheRead: row.cr, cacheWrite: row.cw, output: row.output,
    }));
  }
  const weight = (events) => events.reduce((sum, event) => sum + total(event), 0);
  return new Map([...split].map(([key, { session, proxy }]) => [key, weight(proxy) > weight(session) ? proxy : session]));
}

/** @returns {{found:boolean, days:Map<string, import("../event.js").Usage[]>, synced:{file:string, modified:number}[]}} */
export function readCcSwitch(home) {
  const file = path.join(home, ".cc-switch", "cc-switch.db");
  if (!exists(file)) return { found: false, days: new Map(), synced: [] };
  return withDb(file, (db) => {
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row) => row.name));
    const semantics = (table) =>
      (db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name='input_token_semantics'`).get() ? "input_token_semantics" : "0");
    const rows = [];
    if (tables.has("usage_daily_rollups")) {
      rows.push(...db.prepare(`SELECT date AS day, app_type AS app, provider_id AS provider, model, request_count AS calls,
        input_tokens AS input, output_tokens AS output, cache_read_tokens AS cr, cache_creation_tokens AS cw,
        ${semantics("usage_daily_rollups")} AS semantics FROM usage_daily_rollups`).all());
    }
    if (tables.has("proxy_request_logs")) {
      const source = db.prepare("SELECT 1 FROM pragma_table_info('proxy_request_logs') WHERE name='data_source'").get();
      rows.push(...db.prepare(`SELECT created_at AS at, app_type AS app,
        ${source ? "CASE WHEN data_source='proxy' THEN provider_id ELSE '_session' END" : "provider_id"} AS provider,
        model, 1 AS calls, input_tokens AS input, output_tokens AS output, cache_read_tokens AS cr, cache_creation_tokens AS cw,
        ${semantics("proxy_request_logs")} AS semantics FROM proxy_request_logs`).all()
        .map((row) => ({ ...row, day: localDay(row.at * 1000) })));
    }
    const synced = tables.has("session_log_sync")
      ? db.prepare("SELECT file_path AS file, CAST(last_modified / 1000000 AS INTEGER) AS modified FROM session_log_sync").all()
      : [];
    return { found: true, days: groupDays(rows), synced };
  });
}

const FILE_AGENTS = [[/[\\/]\.claude[\\/]/, "claude"], [/[\\/]\.codex[\\/]/, "codex"], [/[\\/]\.grok[\\/]/, "grok"], [/[\\/]\.gemini[\\/]/, "gemini"]];

/**
 * 找出 cc-switch 数过、但本机已经删掉的会话，返回每个工具最后一次改动的日期。
 * 归档只是换了目录（Codex 还会压成 .zst），不算删。
 */
export function deletedUntil(synced, home, env = process.env) {
  const archive = path.join(env.CODEX_HOME || path.join(home, ".codex"), "archived_sessions");
  const latest = new Map();
  for (const { file, modified } of synced) {
    const agent = FILE_AGENTS.find(([pattern]) => pattern.test(file))?.[1];
    if (!agent) continue;
    const moved = path.join(archive, path.basename(file));
    if ([file, `${file}.zst`, moved, `${moved}.zst`].some(exists)) continue;
    latest.set(agent, Math.max(latest.get(agent) ?? 0, modified));
  }
  return new Map([...latest].map(([agent, ts]) => [agent, localDay(ts)]));
}
