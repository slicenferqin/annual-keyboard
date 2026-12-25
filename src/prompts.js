const SAME_WINDOW = 3 * 60_000;
// 开头一样、发过很多遍的长话是脚本或模板，不是人在打字。
const SCRIPT_REPEATS = 5;
const SCRIPT_LENGTH = 40;
const SCRIPT_OPENING = 16;
// 长过这个数，或者带着排版符号的，多半是粘贴进来的文章，不是手打的话。
const TYPED_LENGTH = 300;
const FORMATTED = /\*\*|(^|\s)#{1,4} |\|\s*-{3}|(^|\s)[-*] .+\s[-*] /;

const INJECTED = /^\s*(<[a-zA-Z][\w-]*[\s>]|# AGENTS\.md|Caveat:|\[Request interrupted|This session is being continued|Another language model|\[SYSTEM|API Error)/;
const NOISE = [
  /<([a-zA-Z][\w-]*)\b[^>]*>[\s\S]*?<\/\1>/g, // 注入的标签块
  /```[\s\S]*?(```|$)/g,
  /`[^`\n]*`/g,
  /\[(Pasted text|Image|Attached)[^\]]*\]/gi,
  /https?:\/\/\S+/g,
  /[\w.+-]+@[\w-]+\.[\w.]+/g,
  /(?:~|\.{1,2})?(?:\/[\w.@%+-]+){2,}\/?/g, // 路径
];

/** 去掉粘贴块、代码、链接、路径，只留人话。 */
export function plainText(text) {
  return NOISE.reduce((rest, pattern) => rest.replace(pattern, " "), text).replace(/\s+/g, " ").trim();
}

/**
 * 整理各家收集来的用户消息：剔掉系统注入和脚本，合并「输入框历史」与「会话文件」里的同一句。
 * @param {import("./event.js").Prompt[]} raw
 * typed 表示像是手打的：口头禅和关键词只看这些，不然会把粘贴来的文章算成你说的。
 * @returns {(import("./event.js").Prompt & {plain:string, command:boolean, typed:boolean})[]}
 */
export function cleanPrompts(raw) {
  const rows = raw
    .filter(({ ts, text }) => Number.isFinite(ts) && text.trim() && !INJECTED.test(text))
    .map((row) => ({ ts: row.ts, agent: row.agent, text: row.text.trim(), plain: plainText(row.text) }))
    .sort((left, right) => left.ts - right.ts);
  const repeats = new Map();
  const last = new Map();
  const unique = rows.filter((row) => {
    // 输入框历史会把粘贴内容折成占位符，和会话里的全文对不上，所以按去掉粘贴后的开头认。
    const key = row.plain.slice(0, 80) || row.text.slice(0, 80);
    const seen = last.get(key);
    last.set(key, row.ts);
    if (seen !== undefined && row.ts - seen < SAME_WINDOW) return false;
    if (row.text.length >= SCRIPT_LENGTH) repeats.set(opening(row), (repeats.get(opening(row)) ?? 0) + 1);
    return true;
  });
  return unique
    .filter((row) => row.text.length < SCRIPT_LENGTH || repeats.get(opening(row)) < SCRIPT_REPEATS)
    .map((row) => {
      const command = /^\/[a-z][\w:-]*(?=\s|$)/i.test(row.text);
      return { ...row, command, typed: !command && row.plain.length > 0 && row.plain.length <= TYPED_LENGTH && !FORMATTED.test(row.text) };
    });
}

/** 模板发出的长话只有后半截不同，所以按开头认。 */
const opening = (row) => row.text.slice(0, SCRIPT_OPENING);
