// 重建 data/ 下的两张公开表：模型公开价（LiteLLM，MIT）和分词词典（jieba，MIT）。
// 用法：node scripts/build-data.mjs <model_prices_and_context_window.json> <jieba dict.txt>
import fs from "node:fs";
import zlib from "node:zlib";

const [pricesFile, dictFile] = process.argv.slice(2);
const out = (name) => new URL(`../data/${name}`, import.meta.url);

const FAMILY = /^(claude|gpt|o\d|codex|gemini|deepseek|qwen|qwq|grok|kimi|glm|minimax|mistral|codestral|devstral|doubao|mimo|hunyuan|step|swe)[\w.-]*$/;
// 同名模型在各家转售价不同，取排在前面的：没有前缀的是官方条目，其次是各家自己的平台。
const VENDORS = ["", "openai", "anthropic", "gemini", "deepseek", "dashscope", "xai", "moonshot", "zai", "minimax", "mistral", "volcengine", "tencent", "vertex_ai", "azure", "azure_ai"];
const million = (value) => (value == null ? null : Number((value * 1e6).toPrecision(6)));

const best = new Map();
for (const [key, row] of Object.entries(JSON.parse(fs.readFileSync(pricesFile, "utf8")))) {
  const parts = key.toLowerCase().split("/");
  const name = parts.at(-1);
  if (!FAMILY.test(name) || !row.input_cost_per_token || !row.output_cost_per_token) continue;
  const vendor = VENDORS.indexOf(parts.length > 1 ? parts[0] : "");
  const rank = vendor < 0 ? VENDORS.length : vendor;
  if (best.has(name) && best.get(name).rank <= rank) continue;
  best.set(name, { rank, price: [row.input_cost_per_token, row.output_cost_per_token, row.cache_read_input_token_cost, row.cache_creation_input_token_cost, row.cache_creation_input_token_cost_above_1hr].map(million) });
}
const prices = Object.fromEntries([...best].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, { price }]) => [name, price]));
fs.writeFileSync(out("prices.json"), `${JSON.stringify(prices).replaceAll("],", "],\n")}\n`);

const MIN_FREQUENCY = 10;
const words = fs.readFileSync(dictFile, "utf8").split("\n").map((line) => line.trim().split(" "))
  .filter(([word, count]) => word && word.length <= 6 && (Number(count) >= MIN_FREQUENCY || word.length === 1));
fs.writeFileSync(out("dict.txt.gz"), zlib.gzipSync(words.map((row) => row.join(" ")).join("\n"), { level: 9 }));
console.log({ prices: best.size, noCacheRead: Object.values(prices).filter((price) => price[2] == null).length, words: words.length });
