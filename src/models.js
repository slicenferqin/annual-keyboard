import fs from "node:fs";

// 家族 id 决定键盘背光的颜色（见 web/keyboard.js 的 LIGHT），名字用在报告里。
const FAMILIES = [
  ["claude", "Claude", /claude|(^|[_-])cl[_-](opus|sonnet|haiku|fable)/],
  ["gpt", "GPT", /^(gpt|o\d|codex|chatgpt)/],
  ["gemini", "Gemini", /^gemini/],
  ["deepseek", "DeepSeek", /^deepseek/],
  ["qwen", "Qwen", /^(qwen|qwq)/],
  ["grok", "Grok", /^grok/],
  ["kimi", "Kimi", /^(kimi|moonshot)/],
  ["glm", "GLM", /^glm/],
  ["minimax", "MiniMax", /^(minimax|abab)/],
  ["mistral", "Mistral", /^(mistral|codestral|devstral|magistral)/],
  ["doubao", "豆包", /^(doubao|seed)/],
  ["hunyuan", "混元", /^(hunyuan|hy-?\d)/],
  ["mimo", "MiMo", /^mimo/],
  ["swe", "SWE", /^swe/],
];
export const OTHER_FAMILY = "other";

// 渠道自己加的尾巴：日期、预览、档位、过期时间、上下文大小。
const SUFFIX = /[-_ ](latest|preview|free|exp|high|medium|low|xhigh|max-thinking|thinking|expires-on-\d+|\d{6,8}|20\d\d-\d\d-\d\d|cache|aws|dst|ps)$/;

/** 把各渠道五花八门的写法归成同一个名字：anthropic/claude-opus-5-ps-aws-dst → claude-opus-5。 */
export function canonical(raw) {
  let name = raw.toLowerCase().split("/").at(-1).split("@")[0].trim();
  const claude = name.match(/(?:claude|cl)[_-](opus|sonnet|haiku|fable)[_-](\d+)(?:[._-](\d{1,2})(?!\d))?/);
  if (claude) return `claude-${claude[1]}-${claude[2]}${claude[3] ? `-${claude[3]}` : ""}`;
  for (let shorter = name.replace(SUFFIX, ""); shorter !== name; shorter = name.replace(SUFFIX, "")) name = shorter;
  return name.replace(/^(gpt-\d+|deepseek-v\d+)-(\d)(?=-|$)/, "$1.$2");
}

export function familyOf(name) {
  return FAMILIES.find(([, , pattern]) => pattern.test(name))?.[0] ?? OTHER_FAMILY;
}

export const familyName = (id) => FAMILIES.find(([family]) => family === id)?.[1] ?? "其他";

const UPPER = { gpt: "GPT", glm: "GLM", swe: "SWE", deepseek: "DeepSeek", minimax: "MiniMax", mimo: "MiMo" };

/** 报告里显示的名字。认不出家族的可能是内部代号，一律显示成「其他模型」。 */
export function modelName(name) {
  if (familyOf(name) === OTHER_FAMILY) return "其他模型";
  const words = name.replace(/^(claude-\w+-\d+)-(\d{1,2})$/, "$1.$2").replace(/^(swe-\d+)-(\d)$/, "$1.$2").split("-");
  return words.map((word) => UPPER[word] ?? word.charAt(0).toUpperCase() + word.slice(1)).join(" ").replace(/^GPT /, "GPT-");
}

const PRICES = JSON.parse(fs.readFileSync(new URL("../data/prices.json", import.meta.url), "utf8"));

/**
 * 按公开 API 价折算的美元，查不到价的模型返回 null。表里每行是每百万 token 的
 * [输入, 输出, 读缓存, 写缓存, 写 1 小时缓存]；没列缓存价的，读写都按输入价算。
 */
export function costOf(event, name) {
  const price = PRICES[name];
  if (!price) return null;
  const [input, output, read, write, write1h] = price;
  const long = Math.min(event.cacheWrite1h, event.cacheWrite);
  const short = event.cacheWrite - long;
  return (event.input * input + event.output * output + event.cacheRead * (read ?? input)
    + short * (write ?? input) + long * (write1h ?? write ?? input)) / 1e6;
}
