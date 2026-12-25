import { readMagpie } from "./sources/magpie.js";
import { deletedUntil, readCcSwitch } from "./sources/ccswitch.js";
import { readClaude, readCodex, readDsh, readGemini, readGrok, readKimi, readOmp, readOpencode, readPi } from "./sources/sessions.js";
import { mergeUsage } from "./merge.js";
import { cleanPrompts } from "./prompts.js";

// omp 能导入别家的会话，放最后：同一条先归原产地。
const READERS = [
  ["claude", readClaude], ["codex", readCodex], ["gemini", readGemini], ["opencode", readOpencode], ["dsh", readDsh],
  ["grok", readGrok], ["kimi", readKimi], ["pi", readPi], ["omp", readOmp],
];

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
  const { events, filledDays } = mergeUsage({ ledger: ledger.events, sessions, ccDays: cc.days, deleted: deletedUntil(cc.synced, home) });
  return {
    events, filledDays, warnings,
    prompts: cleanPrompts(sessions.flatMap(({ prompts }) => prompts)),
    sources: [...(ledger.found ? ["magpie"] : []), ...(cc.found ? ["cc-switch"] : []), ...sessions.map(({ agent }) => agent)],
  };
}
