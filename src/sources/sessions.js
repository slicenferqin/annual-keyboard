import fs from "node:fs";
import path from "node:path";
import { eachJson, exists, walk, withDb } from "../io.js";
import { usage } from "../event.js";

// 每个读取器返回 { found, events, prompts }：用量一份，用户亲手发的话一份。
// 子代理收到的话、系统注入的上下文、工具结果都不是用户说的，尽量在这里按来源标记剔掉；
// 剩下只能看内容判断的，交给 prompts.js。

const jsonl = (name) => name.endsWith(".jsonl");
const none = () => ({ found: false, events: [], prompts: [] });

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => (typeof part === "string" ? part : part?.text)).filter((text) => typeof text === "string").join("\n");
}

/** 默认目录和环境变量指的目录都要读：切换账号的工具会临时改环境变量，只读一处会漏掉另一处。 */
const rootsOf = (...dirs) => [...new Set(dirs.filter(Boolean).map((dir) => path.resolve(dir)))];

/** Claude Code：同一条消息会随流式输出写多行，只认最后一行。history.jsonl 是输入框历史，会话删了它还在。 */
export function readClaude(home, env) {
  const roots = rootsOf(path.join(home, ".claude"), env.CLAUDE_CONFIG_DIR);
  const files = roots.flatMap((root) => walk(path.join(root, "projects"), jsonl));
  const byMessage = new Map();
  const prompts = [];
  for (const file of files) {
    eachJson(file, ['"usage"', '"type":"user"'], (row) => {
      const { message } = row;
      if (row.type === "user") {
        if (row.isMeta || row.isSidechain || row.toolUseResult || (row.origin && row.origin.kind !== "human")) return;
        prompts.push({ ts: Date.parse(row.timestamp), agent: "claude", text: textOf(message?.content) });
        return;
      }
      if (row.type !== "assistant" || !message?.usage || message.model === "<synthetic>") return;
      const { usage: u } = message;
      byMessage.set(message.id, usage({
        ts: byMessage.get(message.id)?.ts ?? Date.parse(row.timestamp), agent: "claude", model: message.model, session: file,
        input: u.input_tokens, cacheRead: u.cache_read_input_tokens, cacheWrite: u.cache_creation_input_tokens,
        cacheWrite1h: u.cache_creation?.ephemeral_1h_input_tokens, output: u.output_tokens,
      }));
    });
  }
  for (const history of roots.map((root) => path.join(root, "history.jsonl")).filter(exists)) {
    eachJson(history, null, (row) => prompts.push({ ts: row.timestamp, agent: "claude", text: row.display ?? "" }));
  }
  return { found: files.length > 0 || prompts.length > 0, events: [...byMessage.values()], prompts };
}

/**
 * Codex：用 last_token_usage（这一次请求），不用累计值相减。
 * 子代理和分叉会话会把父会话的历史抄进自己的文件，累计值也会来回跳，相减会虚高好几倍。
 */
export function readCodex(home, env) {
  const roots = rootsOf(path.join(home, ".codex"), env.CODEX_HOME);
  const accept = (name) => /\.jsonl(\.zst)?$/.test(name);
  const files = roots.flatMap((root) => ["sessions", "archived_sessions"].flatMap((dir) => walk(path.join(root, dir), accept)));
  const events = [];
  const prompts = [];
  const seen = new Set();
  for (const file of files) {
    let model = "";
    let subagent = false;
    eachJson(file, ['"token_count"', '"turn_context"', '"session_meta"', '"role":"user"'], (row) => {
      const { payload } = row;
      if (row.type === "session_meta") { subagent ||= typeof payload?.source === "object"; return; }
      if (row.type === "turn_context") { model = payload?.model || model; return; }
      if (row.type === "response_item") {
        if (!subagent && payload?.role === "user") prompts.push({ ts: Date.parse(row.timestamp), agent: "codex", text: textOf(payload.content) });
        return;
      }
      const info = payload?.type === "token_count" && payload.info;
      const last = info && info.last_token_usage;
      if (!last) return;
      const key = JSON.stringify([info.total_token_usage, last]);
      if (seen.has(key)) return;
      seen.add(key);
      const cached = last.cached_input_tokens || 0;
      const written = last.cache_write_input_tokens || 0;
      events.push(usage({
        ts: Date.parse(row.timestamp), agent: "codex", model, session: file,
        input: last.input_tokens - cached - written, cacheRead: cached, cacheWrite: written, output: last.output_tokens,
      }));
    });
  }
  for (const history of roots.map((root) => path.join(root, "history.jsonl")).filter(exists)) {
    eachJson(history, null, (row) => prompts.push({ ts: row.ts * 1000, agent: "codex", text: row.text ?? "" }));
  }
  return { found: files.length > 0 || prompts.length > 0, events, prompts };
}

export function readOpencode(home, env) {
  const file = path.join(env.XDG_DATA_HOME || path.join(home, ".local", "share"), "opencode", "opencode.db");
  if (!exists(file)) return none();
  return withDb(file, (db) => ({
    found: true,
    events: db.prepare(`SELECT time_created AS ts, session_id AS session, data ->> '$.modelID' AS model,
        data ->> '$.time.completed' AS done, data ->> '$.tokens.input' AS input, data ->> '$.tokens.output' AS output,
        data ->> '$.tokens.reasoning' AS reasoning, data ->> '$.tokens.cache.read' AS cr, data ->> '$.tokens.cache.write' AS cw
      FROM message WHERE data ->> '$.role' = 'assistant'`).all()
      .map((row) => usage({
        ts: row.ts, agent: "opencode", model: row.model, session: row.session, ms: row.done - row.ts,
        input: row.input, cacheRead: row.cr, cacheWrite: row.cw, output: (row.output || 0) + (row.reasoning || 0),
      })),
    prompts: db.prepare(`SELECT m.time_created AS ts, p.data ->> '$.text' AS text FROM part p
        JOIN message m ON m.id = p.message_id JOIN session s ON s.id = m.session_id
      WHERE m.data ->> '$.role' = 'user' AND p.data ->> '$.type' = 'text' AND s.parent_id IS NULL
        AND coalesce(p.data ->> '$.synthetic', 0) = 0`).all().map((row) => ({ ...row, agent: "opencode", text: row.text ?? "" })),
  }));
}

/** DeepSeek Harness：模型名写在请求头或切换事件里，用量写在 assistant/message 里，用户的话先进收件箱。 */
export function readDsh(home) {
  const files = walk(path.join(home, ".dsh", "sessions"), (name) => /^session.*\.jsonl(\.zstd)?$/.test(name));
  const events = [];
  const prompts = [];
  for (const file of files) {
    let model = "";
    eachJson(file, ['"assistant/message"', '"model/selection"', '"request/context"', '"agent/inbox/spliced"'], (row) => {
      const { data } = row;
      if (row.type === "model/selection" || row.type === "request/context") { model = data?.model || model; return; }
      if (row.type === "agent/inbox/spliced") {
        for (const item of data?.inserted ?? []) {
          // 界面上发的话带 rpcId；脚本和父代理塞进来的没有。
          if (item.source?.kind === "user" && item.source.rpcId) prompts.push({ ts: row.time, agent: "dsh", text: textOf(item.content) });
        }
        return;
      }
      const u = row.type === "assistant/message" && data?.usage;
      if (!u) return;
      events.push(usage({
        ts: row.time, agent: "dsh", model, session: path.dirname(file), input: u.inputTokens, cacheRead: u.cacheReadTokens,
        cacheWrite: u.cacheWriteTokens, output: u.outputTokens,
      }));
    });
  }
  return { found: files.length > 0, events, prompts };
}

function readPiFiles(files, agent, skip) {
  const events = [];
  const prompts = [];
  for (const file of files) {
    eachJson(file, ['"usage"', '"role":"user"'], (row) => {
      const { message } = row;
      if (row.type !== "message" || skip?.has(`${file}|${row.id}`)) return;
      const ts = message.timestamp || Date.parse(row.timestamp);
      if (message.role === "user") {
        if (!message.synthetic && (message.attribution ?? "user") === "user") prompts.push({ ts, agent, text: textOf(message.content), file });
        return;
      }
      if (message.role !== "assistant" || !message.usage) return;
      const u = message.usage;
      events.push(usage({
        ts, agent, model: message.model, session: file, ms: message.duration,
        input: u.input, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, output: u.output,
      }));
    });
  }
  return { events, prompts };
}

export function readPi(home, env) {
  const root = env.PI_CODING_AGENT_DIR || path.join(home, ".pi", "agent");
  const files = walk(path.join(root, "sessions"), jsonl);
  return { found: files.length > 0, ...readPiFiles(files, "pi") };
}

/** omp：stats.db 里已经汇总过的直接用，只再解析它还没跟上的会话文件。子代理的会话多套一层目录。 */
export function readOmp(home) {
  const root = path.join(home, ".omp");
  const sessions = path.join(root, "agent", "sessions");
  const statsFile = path.join(root, "stats.db");
  const isMain = (file) => path.relative(sessions, file).split(path.sep).length <= 2;
  const events = [];
  const prompts = [];
  const seen = new Set();
  const offsets = new Map();
  if (exists(statsFile)) {
    withDb(statsFile, (db) => {
      for (const row of db.prepare("SELECT session_file AS file, offset FROM file_offsets").all()) offsets.set(row.file, row.offset);
      for (const row of db.prepare(`SELECT session_file AS file, entry_id AS id, timestamp AS ts, duration AS ms, model, input_tokens AS input,
          output_tokens AS output, cache_read_tokens AS cr, cache_write_tokens AS cw FROM messages`).all()) {
        seen.add(`${row.file}|${row.id}`);
        events.push(usage({ ts: row.ts, agent: "omp", model: row.model, session: row.file, ms: row.ms, input: row.input, cacheRead: row.cr, cacheWrite: row.cw, output: row.output }));
      }
      if (!db.prepare("SELECT 1 FROM pragma_table_info('user_messages') WHERE name='prose'").get()) return;
      for (const row of db.prepare("SELECT session_file AS file, entry_id AS id, timestamp AS ts, prose AS text FROM user_messages").all()) {
        seen.add(`${row.file}|${row.id}`);
        if (isMain(row.file)) prompts.push({ ts: row.ts, agent: "omp", text: row.text });
      }
    });
  }
  const behind = walk(sessions, jsonl).filter((file) => fs.statSync(file).size > (offsets.get(file) ?? 0));
  const fresh = readPiFiles(behind, "omp", seen);
  events.push(...fresh.events);
  prompts.push(...fresh.prompts.filter(({ file }) => isMain(file)));
  return { found: events.length > 0, events, prompts };
}

/** Gemini CLI：旧版一个会话一个 JSON，新版 JSONL 按 id 回放，后写的覆盖先写的。input 含缓存，thoughts 另计。 */
export function readGemini(home) {
  const files = walk(path.join(home, ".gemini", "tmp"), (name) => /^session-.*\.jsonl?$/.test(name));
  const events = [];
  const prompts = [];
  for (const file of files) {
    const messages = new Map();
    const keep = (row) => { if (row?.id) messages.set(row.id, row); };
    if (jsonl(file)) eachJson(file, null, keep);
    else {
      try { JSON.parse(fs.readFileSync(file, "utf8")).messages?.forEach(keep); } catch { continue; }
    }
    for (const row of messages.values()) {
      const ts = Date.parse(row.timestamp);
      if (row.type === "user") prompts.push({ ts, agent: "gemini", text: textOf(row.content) });
      if (row.type !== "gemini" || !row.tokens) continue;
      const { input = 0, cached = 0, output = 0, thoughts = 0 } = row.tokens;
      events.push(usage({ ts, agent: "gemini", model: row.model, session: file, input: input - cached, cacheRead: cached, output: output + thoughts }));
    }
  }
  return { found: files.length > 0, events, prompts };
}

/** Grok CLI：每轮结束写一条 turn_completed，里面是这一轮的独立总量；inputTokens 含缓存，outputTokens 含推理。 */
export function readGrok(home) {
  const root = path.join(home, ".grok");
  const files = ["sessions", "archived_sessions"].flatMap((dir) => walk(path.join(root, dir), (name) => name === "updates.jsonl"));
  const events = [];
  for (const file of files) {
    eachJson(file, ['"turn_completed"'], (row) => {
      const update = row.params?.update;
      if (update?.sessionUpdate !== "turn_completed" || !update.usage) return;
      const ts = typeof row.timestamp === "number" ? row.timestamp * (row.timestamp < 1e12 ? 1000 : 1) : Date.parse(row.timestamp);
      const models = update.usage.modelUsage ?? { "": update.usage };
      for (const [model, u] of Object.entries(models)) {
        const cached = u.cachedReadTokens || 0;
        events.push(usage({ ts, agent: "grok", model, session: file, calls: u.modelCalls || 1, input: u.inputTokens - cached, cacheRead: cached, output: u.outputTokens }));
      }
    });
  }
  return { found: files.length > 0, events, prompts: [] };
}

/** Kimi Code：usage.record 是已经扣掉缓存的逐次用量；usageScope 为 session 的是累计值，跳过。 */
export function readKimi(home, env) {
  const roots = [env.KIMI_CODE_HOME, path.join(home, ".kimi-code"), path.join(home, ".kimi")].filter(Boolean);
  const files = roots.flatMap((root) => walk(path.join(root, "sessions"), jsonl));
  const events = [];
  for (const file of files) {
    eachJson(file, ['"usage.record"'], (row) => {
      if (row.type !== "usage.record" || row.usageScope === "session" || !row.usage) return;
      const u = row.usage;
      events.push(usage({ ts: row.time, agent: "kimi", model: row.model, session: file, input: u.inputOther, cacheRead: u.inputCacheRead, cacheWrite: u.inputCacheCreation, output: u.output }));
    });
  }
  return { found: files.length > 0, events, prompts: [] };
}
