import path from "node:path";
import { eachJson, exists, walk } from "../io.js";
import { usage } from "../event.js";
import { isAgent } from "../agents.js";

// 查模型列表、探测接口、给缓存续命，这些都不是在用模型。
const HOUSEKEEPING = new Set(["model_list", "api_detect", "provider_test", "cache_keepalive"]);

/** magpie 网关流水：usage-archive/*.jsonl.gz 是旧的，usage.jsonl 是当前的。 */
export function readMagpie(home, env = process.env) {
  const roots = [env.XDG_CONFIG_HOME, path.join(home, ".config"), env.APPDATA].filter(Boolean).map((dir) => path.join(dir, "magpie"));
  const root = roots.find(exists);
  if (!root) return { found: false, events: [] };
  const files = [...walk(path.join(root, "usage-archive"), (name) => name.endsWith(".jsonl.gz")), path.join(root, "usage.jsonl")].filter(exists);
  const events = [];
  for (const file of files) {
    eachJson(file, null, (row) => {
      if (row.source === "probe" || HOUSEKEEPING.has(row.kind) || row.status >= 400) return;
      // 发了密钥给别人用时，agent 一栏记的是对方的名字：那不是你的用量。
      if (row.callerKeyName && !isAgent(row.agent)) return;
      events.push(usage({
        ts: Date.parse(row.t), agent: row.agent, model: row.model || row.served, ms: row.ms, session: row.session,
        input: row.in, cacheRead: row.cache_read, cacheWrite: row.cache_write, cacheWrite1h: row.cache_write_1h,
        output: row.out, unknown: row.usage_unknown,
      }));
    });
  }
  return { found: files.length > 0, events };
}
