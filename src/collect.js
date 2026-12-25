import path from "node:path";
import { exists } from "./io.js";
import { readMagpie } from "./sources/magpie.js";
import { deletedUntil, readCcSwitch } from "./sources/ccswitch.js";
import { readClaude, readCodex, readDsh, readGemini, readGrok, readKimi, readOmp, readOpencode, readPi, readWorkbuddy, readZcode } from "./sources/sessions.js";
import { mergeUsage } from "./merge.js";
import { cleanPrompts } from "./prompts.js";

// omp 能导入别家的会话，放最后：同一条先归原产地。
const READERS = [
  ["claude", readClaude], ["codex", readCodex], ["gemini", readGemini], ["opencode", readOpencode], ["dsh", readDsh],
  ["grok", readGrok], ["kimi", readKimi], ["workbuddy", readWorkbuddy], ["zcode", readZcode], ["pi", readPi], ["omp", readOmp],
];

// 这几家把聊天记录加了密，读不到。名字后面是它们放数据的文件夹。
const LOCKED = [["Trae", ["Trae", "Trae CN"]], ["豆包工作", ["DoubaoWork"]]];

function lockedApps(home, env) {
  const roots = [path.join(home, "Library", "Application Support"), path.join(home, ".config"), env.APPDATA].filter(Boolean);
  return LOCKED.filter(([, folders]) => roots.some((root) => folders.some((folder) => exists(path.join(root, folder))))).map(([name]) => name);
}

/** 读一个来源；某一家格式变了或文件坏了，不该让整份报告出不来，但要说出来。 */
function attempt(id, read, warnings) {
  try { return read(); } catch (error) {
    warnings.push(`${id} 没读成：${error.message}`);
    return null;
  }
}

/**
 * 读本机全部来源，合并成一份用量和一份用户消息。只读，不联网，不改任何文件。
 * env 里的 CLAUDE_CONFIG_DIR、CODEX_HOME 等会指向别的目录；读别人的主目录时传空对象。
 */
export function collect(home, env = process.env) {
  const warnings = [];
  const ledger = attempt("magpie", () => readMagpie(home), warnings) ?? { found: false, events: [] };
  const cc = attempt("cc-switch", () => readCcSwitch(home), warnings) ?? { found: false, days: new Map(), synced: [] };
  const sessions = READERS.flatMap(([agent, read]) => {
    const result = attempt(agent, () => read(home, env), warnings);
    return result?.found ? [{ agent, ...result }] : [];
  });
  const locked = lockedApps(home, env);
  if (locked.length) warnings.push(`电脑上装过${locked.join("、")}，它的聊天记录是加密的，读不到，没算进去。`);
  const { events, filledDays } = mergeUsage({ ledger: ledger.events, sessions, ccDays: cc.days, deleted: deletedUntil(cc.synced, home) });
  return {
    events, filledDays, warnings,
    prompts: cleanPrompts(sessions.flatMap(({ prompts }) => prompts)),
    sources: [...(ledger.found ? ["magpie"] : []), ...(cc.found ? ["cc-switch"] : []), ...sessions.map(({ agent }) => agent)],
  };
}
