import fs from "node:fs";
import zlib from "node:zlib";

// 词典之外的公开技术词和平台名。项目名、人名不会出现在词典里，也就进不了报告。
const MODERN = `提示词 大模型 小模型 智能体 子代理 多模态 上下文 工作流 知识库 向量库 微调 蒸馏 推理 幻觉 开源 闭源 前端 后端 全栈 接口 网关 代理 部署 上线 回滚
重构 报错 脚本 插件 仓库 分支 提交 合并 灰度 容器 缓存 限流 埋点 组件 图层 渲染 动效 着色器 小程序 小红书 公众号 视频号 抖音 快手 知乎 掘金 即刻 微信 飞书 钉钉
口播 分镜 运镜 选题 文案 封面 配图 贴图 配音 音效 字幕 剪辑 成片 爆款 涨粉 流量 种草 人设 排版 质感 氛围感 留白 审美 情绪价值 赛博朋克 额度 降智 封号`.split(/\s+/);

// 分词时要认得、但不值得当关键词的词。
const STOP = new Set(`继续 可以 现在 这个 那个 什么 怎么 怎样 如何 为什么 一下 一个 一些 一点 有点 没有 不是 不要 不用 不能 不会 不行 不对 就是 还是 还有 或者 而且 但是 可是 因为 所以 如果
然后 已经 应该 需要 可能 感觉 觉得 知道 看看 看下 起来 出来 下来 上去 进来 进去 回来 过来 直接 里面 上面 下面 前面 后面 之前 之后 以后 以前 目前 时候 地方 东西 问题 情况 方式 部分 内容 事情
我们 你们 他们 咱们 自己 大家 别人 这样 那样 这里 那里 这些 那些 这么 那么 哪些 哪个 多少 是否 是不是 能不能 会不会 有没有 要不要 真的 其实 比较 非常 特别 稍微 最后 首先 其次 另外 以及 包括 根据 通过
进行 使用 表示 成为 作为 对于 关于 由于 只是 只有 只要 不过 虽然 今天 明天 昨天 刚才 刚刚 一直 一样 一起 一次 一种 第一 第二 第三 几个 每个 各种 所有 全部 整个 完全 确实 肯定 估计 好像 似乎 反正 毕竟
开始 结束 完成 处理 修改 看到 看见 找到 拿到 得到 变成 当成 算是 等于 属于 存在 发现 认为 说明 告诉 帮忙 麻烦 谢谢 你好 好的 不错 挺好 还行 随便 必须 一定 当前 相关 具体 主要 基本 重要 简单 不同
这种 那种 两个 三个 四个 五个 十个 一遍 一篇 一张 一句 一段 一版 一期 一定 一般 一边 同时 其他 其中 到底 根本 的话 来说 而是 并且 甚至 不仅 除了 按照 之类 左右 以上 以下 之间 中间 上次 下次 这次 每次 帮我 没问题 对不对 行不行 好不好
差点 意思 想想 重新 确定 生效 比如 例如 譬如 想要 准备 打算 希望 试试 干嘛 为啥 好了 行了 算了 完了 对了 不了 罢了 为了 只能 只会 才能 就要 就行 也许 未来 时间 建议 考虑 确认 选择 提供 支持 实现 添加 增加 减少 删除 出现 产生 得出 里边 总之`.split(/\s+/));

// 上面这些里，单独拿出来也看得出你怎么说话的：不当关键词，但能上键帽。剩下的「这个」「可以」「然后」人人都说得最多，印上去没意思。
const SAID = new Set(`继续 感觉 觉得 看看 看下 直接 不对 不行 不要 不用 为什么 为啥 干嘛 是不是 能不能 会不会 有没有 要不要 对不对 行不行 好不好 问题 重新 确认 确定 修改 处理 完成 开始 结束 添加 增加 删除 实现 选择 说明 告诉
麻烦 谢谢 你好 好的 不错 挺好 还行 随便 帮忙 帮我 没问题 想想 试试 准备 建议 考虑 简单 重要 必须 一定 肯定 其实 差点 好像`.split(/\s+/));

// 上了分享图可能让人尴尬的话题，即使说得多也不展示。
const PRIVATE = /工资|薪|离职|辞职|裁员|面试|简历|贷款|房贷|欠|债|离婚|分手|恋爱|相亲|怀孕|生病|医院|手术|抑郁|焦虑|药|身份证|密码|银行|账号|手机号|住址|党|政府|警察|死|杀|血|尸|色情|裸|性/;

// 英文只认这张表：键是小写写法，值是显示写法。
const ENGLISH = new Map(`AI Agent Token Prompt Skill MCP API CLI SDK UI UX CSS HTML JSON SQL React Vue Rust Go Python TypeScript JavaScript Node Bun Docker Git GitHub PR Bug Diff Commit Push Merge
Claude Codex Cursor Gemini DeepSeek Qwen Grok Kimi GPT OpenCode Vibe Coding Demo PPT PDF Markdown Mermaid SVG WebGL Canvas Three.js Blender Figma Remotion TTS BGM ASR OCR LLM RAG LoRA GPU Mac iOS Android Linux
Excel Chrome Tauri Electron Swift Kotlin Java Redis MySQL SQLite Postgres Webhook OAuth SSE WebSocket RPC HTTP Bash Tmux Vim`.split(/\s+/).map((word) => [word.toLowerCase(), word]));

// 名词、动名词、形容词才像关键词；人名(nr)、地名(ns)、机构(nt)、虚词都不要。
const WORTHY = /^(n|nz|vn|v|a|an|j|l|i|x)$/;
const MODERN_COUNT = 3000;

let dictionary;
function loadDictionary() {
  if (dictionary) return dictionary;
  const words = new Map();
  let sum = 0;
  let longest = 1;
  const text = zlib.gunzipSync(fs.readFileSync(new URL("../data/dict.txt.gz", import.meta.url))).toString("utf8");
  for (const line of text.split("\n")) {
    const [word, count, kind] = line.split(" ");
    words.set(word, { count: Number(count), kind });
  }
  for (const word of MODERN) words.set(word, { count: Math.max(words.get(word)?.count ?? 0, MODERN_COUNT), kind: "n", modern: true });
  // 词典里没有或词频偏低的口语也要当整词，不然「能不能」会拆出一个「不能」，「不对」会拆成两个字。
  for (const word of STOP) {
    const known = words.get(word);
    if (!known || (SAID.has(word) && known.count < MODERN_COUNT)) words.set(word, { count: MODERN_COUNT, kind: known?.kind ?? "l" });
  }
  for (const [word, { count }] of words) { sum += count; longest = Math.max(longest, word.length); }
  dictionary = { words, longest, log: Math.log(sum) };
  return dictionary;
}

/** 最大概率分词：从右往左，每个位置挑让整句概率最大的切法。只处理一段连续汉字。 */
export function segment(text) {
  const { words, longest, log } = loadDictionary();
  const best = new Float64Array(text.length + 1);
  const step = new Uint8Array(text.length);
  for (let at = text.length - 1; at >= 0; at -= 1) {
    best[at] = -Infinity;
    for (let size = 1; size <= longest && at + size <= text.length; size += 1) {
      const count = words.get(text.slice(at, at + size))?.count;
      if (!count && size > 1) continue;
      const score = Math.log(count || 1) - log + best[at + size];
      if (score > best[at]) { best[at] = score; step[at] = size; }
    }
  }
  const out = [];
  for (let at = 0; at < text.length; at += step[at]) out.push(text.slice(at, at + step[at]));
  return out;
}

/** 每个词在多少条消息里说过，一条里重复几次只算一次。 @returns {Map<string, number>} */
export function countWords(texts) {
  const counts = new Map();
  for (const text of texts) {
    const found = new Set();
    for (const [run] of text.matchAll(/[\u4e00-\u9fff]+/g)) for (const word of segment(run)) if (word.length > 1) found.add(word);
    for (const [run] of text.matchAll(/[a-z][a-z.]*[a-z]/gi)) {
      const shown = ENGLISH.get(run.toLowerCase());
      if (shown) found.add(shown);
    }
    for (const word of found) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return counts;
}

/** 说过三次以上、能展示出来的词。said 决定要不要带上「继续」「觉得」这类说话习惯。 */
function showable(counts, hidden, said) {
  const { words } = loadDictionary();
  return [...counts].filter(([word, count]) => {
    if (count < 3 || hidden.has(word) || PRIVATE.test(word)) return false;
    if (STOP.has(word)) return said && SAID.has(word);
    const entry = words.get(word);
    return !entry || entry.modern || WORTHY.test(entry.kind);
  }).map(([word, count]) => ({ word, count }));
}

/** 说得最多的词，就按真实次数从高到低，键帽用它。 */
export function commonest(counts, limit, hidden = new Set()) {
  return showable(counts, hidden, true).sort((left, right) => right.count - left.count).slice(0, limit);
}

/** 年度关键词：常见词按词典里的词频降权，不然榜首永远是「工作」「时候」。 */
export function keywords(counts, limit, hidden = new Set()) {
  const { words, log } = loadDictionary();
  const score = ({ word, count }) => {
    const entry = words.get(word);
    // 英文表和现代词没有可靠词频，给一个中等的稀有度。
    return count * (entry && !entry.modern ? log - Math.log(entry.count) : 9);
  };
  return showable(counts, hidden, false).sort((left, right) => score(right) - score(left)).slice(0, limit);
}
