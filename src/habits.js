// 从手打的话里数说话习惯。报告只展示这里写死的说法和次数，不展示原话。

const ONLY = (words) => new RegExp(`^(那|好的?|嗯|行|可以|ok)?[，, ]*(就|你|请)?(${words})(吧|啊|呀|哈|推进|做|干|弄|搞|执行)*[。.!！~]*$`, "i");

const HABITS = {
  continueOnly: ONLY("继续|接着|go on|continue|keep going"),
  continue: /继续|接着(来|干|做|弄|搞|写|改)|\bcontinue\b/i,
  glance: /看下|看一下|看看|看一看/,
  feel: /感觉|觉得/,
  direct: /直接/,
  why: /为什么|为啥|怎么回事|咋回事/,
  question: /[?？]|(吗|呢)[。！!]?$/,
  push: /提交|推送|\bcommit\b|\bpush\b/i,
  go: /开干|开搞|开工|搞起|动手吧/,
  optimize: /优化|打磨/,
  progress: /进度|跑到哪|到哪了|好了吗|完成了吗|做完了吗|搞定了吗|怎么样了|还没好/,
  quota: /额度|限额|余额|用量|5h/i,
  taste: /高级|高大上|质感|审美|好看|难看|丑|美观|炫酷|氛围|大气/,
  human: /AI ?味|塑料感|活人感|人味/i,
  delegate: /你(来?决定|看着办|自己(定|看|选|来))|随便|都行|都可以/,
  final: /定稿|最终版|最后一版|就这样吧|就这个吧|拍板/,
  no: /不对|不是这样|错了|不行(?!业)|还是不|没(有)?(变化|生效|效果)|根本(没|不)|完全(没|不)/,
  redo: /重新|重做|重来|再(改|来|优化|打磨|调整|想|试)/,
  picky: /太(丑|差|low|假|密|乱|暗|平|散|长|短|水|普通|干|空|吵|慢)|不够|难看|很丑|没感觉|一般般|不满意|不接地气|像PPT/i,
  push_hard: /你(确定|到底|行不行|能不能)|认真点|仔细|再想想|动动脑|好好(想|看|做|改)|用点心|别偷懒|搞快点|快点|赶紧|抓紧/,
  swear: /我靠|卧槽|妈的|他妈|tmd|\bwtf\b|shit|fuck|狗屎|垃圾|智障|废物|蠢|有病/i,
  thanks: /谢谢|感谢|多谢|辛苦(了|啦|你)|\bthanks?\b|\bthx\b/i,
  please: /(^|[，,。 ])(麻烦|请(?!假|求|帖|客)|劳驾|拜托)/,
  praise: /完美|牛(逼|啊|的|哇)|厉害|漂亮|不错|挺好|很好|太好了|绝了|惊艳/,
};

const SCOLD = ["no", "redo", "picky", "push_hard", "swear"];

// 口头禅榜：显示的说法 → 上面的习惯
const CATCHPHRASES = {
  继续: "continue", 看下: "glance", 感觉: "feel", 直接: "direct", 为什么: "why", 提交推送: "push", 开干: "go",
  优化一下: "optimize", 不对: "no", 重新来: "redo", 不够好: "picky", 什么进度了: "progress", 还有额度吗: "quota",
};

/** @param {{typed:boolean, command:boolean, plain:string, text:string, ts:number}[]} prompts */
export function countHabits(prompts) {
  const typed = prompts.filter((row) => row.typed);
  const counts = Object.fromEntries(Object.entries(HABITS).map(([id, pattern]) => [id, typed.filter(({ plain }) => pattern.test(plain)).length]));
  const lengths = typed.map(({ plain }) => plain.length).sort((left, right) => left - right);
  return {
    typed: typed.length,
    chars: lengths.reduce((sum, length) => sum + length, 0),
    median: lengths[lengths.length >> 1] ?? 0,
    tiny: lengths.filter((length) => length <= 6).length,
    essay: lengths.filter((length) => length >= 150).length,
    scold: typed.filter(({ plain }) => SCOLD.some((id) => HABITS[id].test(plain))).length,
    usageChecks: prompts.filter(({ command, text }) => command && /^\/(usage|status|cost|stats)\b/.test(text)).length,
    night: prompts.filter(({ ts }) => new Date(ts).getHours() < 5).length,
    weekend: prompts.filter(({ ts }) => [0, 6].includes(new Date(ts).getDay())).length,
    all: prompts.length,
    ...counts,
  };
}

export function catchphrases(counts, limit) {
  return Object.entries(CATCHPHRASES).map(([word, id]) => ({ word, count: counts[id] }))
    .filter(({ count }) => count > 2).sort((left, right) => right.count - left.count).slice(0, limit);
}
