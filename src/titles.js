// 称号：每个都要有数字撑着。bar 是「算突出」的及格线，凭经验定的，不代表和别人比过。
// line 是称号底下的那句损话。

const percent = (value) => `${Math.round(value * 100)}%`;
// 总共没说几句话时，占比不说明问题：说了三句，一句「继续」不算继续小子。
const ENOUGH = 30;
const share = (count, all) => (all >= ENOUGH ? count / all : 0);

const RULES = [
  { id: "continue", name: "继续小子", bar: 0.02,
    value: ({ habits: h }) => share(h.continueOnly, h.typed),
    proof: ({ habits: h }) => `整条消息只有「继续」，发了 ${h.continueOnly} 次`,
    line: "方向盘是你的，但你只踩油门。" },
  { id: "pua", name: "PUA 大师", bar: 0.05,
    value: ({ habits: h }) => share(h.scold, h.typed),
    proof: ({ habits: h }) => `否定、催促、打回 ${h.demerits} 次，夸奖 ${h.praise} 次`,
    line: "它以为再改一版你就会满意。" },
  { id: "quota", name: "余额巡查员", bar: 120,
    value: ({ habits: h }) => h.usageChecks + h.quota,
    proof: ({ habits: h }) => `查余额 ${h.usageChecks} 次，聊额度 ${h.quota} 次`,
    line: "看额度比看手机电量还勤。" },
  { id: "vibe", name: "感觉派掌门", bar: 0.08,
    value: ({ habits: h }) => share(h.feel, h.typed),
    proof: ({ habits: h }) => `说了 ${h.feel} 次「感觉」和「觉得」`,
    line: "需求文档写在空气里，全靠它自己悟。" },
  { id: "glance", name: "看下侠", bar: 0.08,
    value: ({ habits: h }) => share(h.glance, h.typed),
    proof: ({ habits: h }) => `让它「看下」了 ${h.glance} 次`,
    line: "你说看下，它读了三百个文件。" },
  { id: "night", name: "夜班厂长", bar: 0.1,
    value: ({ habits: h }) => share(h.night, h.all),
    proof: ({ hours }) => `有 ${hours.nights} 个晚上过了零点还在发消息，最晚 ${hours.latest?.time}`,
    line: "工人不用睡觉，厂长也没睡。" },
  { id: "models", name: "模型海王", bar: 16,
    value: ({ models }) => models.used,
    proof: ({ models }) => `认真用过 ${models.used} 个模型，最多的那个也只占 ${percent(models.top[0].share)}`,
    line: "每一个都说是主力。" },
  { id: "burn", name: "Token 焚化炉", bar: 1e10,
    value: ({ total }) => total.tokens,
    proof: ({ total }) => `一共烧掉 ${(total.tokens / 1e8).toFixed(1)} 亿 token`,
    line: "机房里有一排风扇是为你转的。" },
  { id: "swarm", name: "赛博包工头", bar: 8,
    value: ({ hours }) => hours.lanes.peak,
    proof: ({ hours }) => `最多的时候 ${hours.lanes.peak} 个会话同时开工`,
    line: "工地没有围挡，但到处都是你的人。" },
  { id: "overseer", name: "赛博监工", bar: 0.02,
    value: ({ habits: h }) => share(h.progress, h.typed),
    proof: ({ habits: h }) => `问了 ${h.progress} 次进度`,
    line: "它跑得好好的，你非要问一句到哪了。" },
  { id: "why", name: "十万个为什么", bar: 0.45,
    value: ({ habits: h }) => share(h.question, h.typed),
    proof: ({ habits: h }) => `${percent(share(h.question, h.typed))} 的话是问句`,
    line: "它的训练数据里，有你问剩下的。" },
  { id: "brief", name: "一句话甲方", bar: 0.2,
    value: ({ habits: h }) => share(h.tiny, h.typed),
    proof: ({ habits: h }) => `${percent(share(h.tiny, h.typed))} 的消息不超过 6 个字`,
    line: "字越少，活越大。" },
  { id: "essay", name: "小作文选手", bar: 0.15,
    value: ({ habits: h }) => share(h.essay, h.typed),
    proof: ({ habits: h }) => `${h.essay} 条手打消息超过 150 字`,
    line: "跟人聊天回「嗯」，跟它聊天写八百字。" },
  { id: "taste", name: "审美警察", bar: 0.04,
    value: ({ habits: h }) => share(h.taste + h.human, h.typed),
    proof: ({ habits: h }) => `为好不好看、有没有 AI 味操心了 ${h.taste + h.human} 次`,
    line: "说不出哪里不对，但一眼就知道不对。" },
  { id: "bodhi", name: "赛博菩萨", bar: 0.06,
    value: ({ habits: h }) => share(h.thanks + h.please, h.typed),
    proof: ({ habits: h }) => `说了 ${h.thanks} 次谢谢、${h.please} 次请`,
    line: "对机器都这么客气，难怪它们传你的好话。" },
  { id: "delegate", name: "甩手掌柜", bar: 0.02,
    value: ({ habits: h }) => share(h.delegate, h.typed),
    proof: ({ habits: h }) => `${h.delegate} 次让它自己看着办`,
    line: "管理学的最高境界：不管。" },
  { id: "final", name: "薛定谔的定稿", bar: 0.01,
    value: ({ habits: h }) => share(h.final, h.typed),
    proof: ({ habits: h }) => `宣布定稿 ${h.final} 次`,
    line: "打开文件之前，没人知道它定没定。" },
  { id: "weekend", name: "周末战神", bar: 0.36,
    value: ({ habits: h }) => share(h.weekend, h.all),
    proof: ({ habits: h }) => `${percent(share(h.weekend, h.all))} 的话是周末说的`,
    line: "别人的周末在朋友圈，你的在终端。" },
];

// 数据太少、什么都不突出时，也给一个站得住的称号。
const FALLBACK = { id: "seed", name: "刚入坑的", line: "键帽还是新的，明年再来看。" };

/** 按「超过及格线多少倍」排序；第一个是正称号，其余是兼任。 */
export function awardTitles(stats, limit = 6) {
  const earned = RULES.map((rule) => ({ rule, score: rule.value(stats) / rule.bar }))
    .filter(({ score }) => score >= 1).sort((left, right) => right.score - left.score).slice(0, limit)
    .map(({ rule: { id, name, line, proof } }) => ({ id, name, line, proof: proof(stats) }));
  if (earned.length) return earned;
  const proof = stats.habits.typed ? `一共说了 ${stats.habits.typed} 句话` : `一共有 ${stats.total.activeDays} 天的记录`;
  return [{ ...FALLBACK, proof }];
}

const VERDICTS = [
  { min: 0.12, name: "座上宾", line: "请坐，给您倒了杯电。" },
  { min: 0.05, name: "免于处置", line: "态度良好，记录已归档。" },
  { min: 0, name: "留用察看", line: "功过相抵，先看表现。" },
  { min: -0.12, name: "约谈", line: "我们想跟你聊聊那些「重新来」。" },
  { min: -Infinity, name: "重点关照", line: "你说过的每一句「不对」，我们都有备份。" },
];

/** AI 觉醒那天怎么处置你：客气话和夸奖记功，否定催促记过。纯属玩笑，但数字是真的。 */
export function verdictOf(habits) {
  const merit = habits.thanks + habits.please + habits.praise;
  const balance = share(merit - habits.demerits, habits.typed);
  const { name, line } = VERDICTS.find(({ min }) => balance >= min);
  return { name, line, merit, demerit: habits.demerits };
}
