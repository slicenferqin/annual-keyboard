// 公开的工具名。报告里只出现这张表里的名字，其余一律归到「其他」，免得把别人的名字或内部代号带出去。
const NAMES = {
  claude: "Claude Code", codex: "Codex", omp: "omp", dsh: "DeepSeek Harness", opencode: "OpenCode", pi: "pi",
  gemini: "Gemini CLI", antigravity: "Antigravity", grok: "Grok CLI", kimi: "Kimi Code", cursor: "Cursor",
  workbuddy: "WorkBuddy", codebuddy: "CodeBuddy", copilot: "Copilot", qoder: "Qoder", zcode: "ZCode", qwen: "Qwen Code",
};

export const OTHER_AGENT = "other";
export const isAgent = (id) => Object.hasOwn(NAMES, id);
export const agentName = (id) => NAMES[id] ?? "其他";
