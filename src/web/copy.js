// 网页和分享图共用的说法。数字从 report 里来，这里只负责怎么说。

// 各书大约多少字，从薄到厚。粗按一个 token 一个字。
const HONGLOUMENG = ["《红楼梦》", 730_000];
const BOOKS = [["《史记》", 526_500], HONGLOUMENG, ["《资治通鉴》", 3_000_000], ["《永乐大典》", 370_000_000], ["《四库全书》", 800_000_000]];
const VERDICT_MIN = 30; // 话太少，判什么都不公道

const trim = (value, digits) => value.toFixed(digits).replace(/\.0+$/, "");
const big = (value, tidy = trim) => (value >= 1e8 ? `${tidy(value / 1e8, 1)} 亿` : value >= 1e4 ? `${tidy(value / 1e4, 1)} 万` : String(Math.round(value)));
// 「2.4 万部」「37 部」：万、亿后面不空格。
const bigOf = (value, unit) => `${big(value)}${value >= 1e4 ? "" : " "}${unit}`;
const hour = (value) => (value >= 100 ? String(Math.round(value)) : trim(value, 1));
const percent = (value) => (value > 0 && value < 0.01 ? "不到 1%" : `${Math.round(value * 100)}%`);
const dayText = (day) => { const [, month, date] = day.split("-").map(Number); return `${month} 月 ${date} 日`; };
const monthText = (month) => `${Number(month.slice(5))} 月`;
const dollars = (value) => `$${Math.round(value).toLocaleString("en-US")}`;

/** 《红楼梦》人人有数，总要在；再配两本写得满的里最厚的。 */
function booksOf(tokens) {
  if (tokens < HONGLOUMENG[1]) return "离一部《红楼梦》还差一点。";
  const thickest = BOOKS.filter((book) => book !== HONGLOUMENG && book[1] <= tokens).slice(-2);
  const shown = BOOKS.filter((book) => book === HONGLOUMENG || thickest.includes(book));
  return `够写 ${shown.map(([name, size]) => `${bigOf(Math.floor(tokens / size), "部")}${name}`).join("、")}。`;
}

// 地址后面空一格：不然聊天软件会把后面的字也算进链接里。
const inviteOf = (link) => `帮我安装 ${link} 这个 skill，然后做一份年度键盘。`;

function writeCopy(report) {
  const { total, hours, habits, models, months, families, agents, biggest, titles, verdict, phrases } = report;
  const { keys, spoken } = layKeys(report);
  const [worn] = [...keys].sort((left, right) => right.count - left.count);
  const talked = habits.typed > 0;
  const reread = total.cacheRead / total.tokens;
  const [title, ...others] = titles;
  const wallWord = phrases.find(({ word }) => word !== "谢谢");
  const favourites = new Set(months.map(({ top }) => top)).size;
  const top = models.top[0];
  return {
    talked,
    cover: spoken ? {
      head: ["这一年，你的键盘", `只剩下 ${keys.length} 个键。`],
      rule: `一个键是一个你常对 AI 说的词，说得越多，磨得越秃。「${worn.word}」${worn.count} 次，磨得最狠。`,
    } : {
      head: ["这一年，你的键盘", "印的全是模型。"],
      rule: `没找到你说过几句话，只好把你用的模型印上去。${worn.word} 占 ${worn.count}%，磨得最狠。`,
    },
    usage: {
      number: big(total.tokens), unit: "token",
      books: booksOf(total.tokens),
      reread: reread >= 0.01 ? `不过 ${percent(reread)} 是它在一遍遍重读你给的上下文，真正写出来的只有 ${big(total.output)}。` : `真正写出来的有 ${big(total.output)}。`,
      cost: total.cost >= 1 ? `按公开 API 价折算 ${dollars(total.cost)}` : null,
      biggest: `${dayText(biggest.day)}烧得最凶，一天 ${big(biggest.tokens)}`,
      streak: `${total.activeDays} 天有记录，最长连着 ${total.streak} 天没断`,
    },
    hours: talked && hours.you + hours.agent >= 1 ? {
      you: hour(hours.you), agent: hour(hours.agent),
      alone: hours.alone >= 1 ? `其中 ${hour(hours.alone)} 小时，你根本不在。` : "你走到哪，它跟到哪。",
      facts: [
        hours.longest.day && ["一口气最长", `${hour(hours.longest.hours)} 小时`, dayText(hours.longest.day)],
        hours.busiest && ["最忙的一天", `${hour(hours.busiest.hours)} 小时`, dayText(hours.busiest.day)],
        hours.latest && ["最晚的一句", hours.latest.time, dayText(hours.latest.day)],
        hours.lanes.peak > 1 && ["同时开工", `${hours.lanes.peak} 个会话`, dayText(hours.lanes.day)],
      ].filter(Boolean),
    } : null,
    wall: talked && wallWord ? {
      ...wallWord, thanks: habits.thanks,
      said: `你说了 ${wallWord.count} 次「${wallWord.word}」`,
      thanked: habits.thanks ? `${habits.thanks} 次「谢谢」。` : "一次「谢谢」都没说。",
      hint: habits.thanks ? "谢谢也在里面，找找看。" : "别找了，真没有。",
      only: wallWord.word === "继续" && habits.continueOnly ? `有 ${habits.continueOnly} 次，整条消息就「继续」两个字。` : "",
      chars: `这一年你手打了 ${bigOf(habits.chars, "字")}给 AI，一半的话不到 ${habits.median + 1} 个字。`,
    } : null,
    models: {
      head: models.used >= 10 ? [`${models.used} 个模型，`, "每个都说是主力。"] : ["今年的主力", `是 ${top.name}。`],
      sub: favourites > 1 ? `${months.length} 个月换过 ${favourites} 个主力，用得最多的 ${top.name} 占 ${percent(top.share)}。` : `从头到尾没变过心，${top.name} 占 ${percent(top.share)}。`,
      rows: months.map(({ month, top: name, tokens }) => ({ month, label: monthText(month), name, tokens: big(tokens, (value, digits) => value.toFixed(digits)) })),
    },
    verdict: habits.typed >= VERDICT_MIN ? {
      ...verdict,
      merits: [["谢谢", habits.thanks], ["请", habits.please], ["夸奖", habits.praise]],
      demerits: [["否定", habits.no], ["返工", habits.redo], ["嫌弃", habits.picky], ["催促", habits.push_hard], ["粗口", habits.swear]].filter(([, count]) => count > 0),
    } : null,
    title, others,
    // 键盘背面那张铭牌。
    label: [
      ["耗电", `${big(total.tokens)} token`],
      ["背光", families.filter(({ share }) => share >= 0.01).slice(0, 4).map(({ name, share }) => `${name} ${percent(share)}`).join("　")],
      ["接过", agents.filter(({ share }) => share >= 0.02).slice(0, 4).map(({ name }) => name).join("、")],
      ["使用期", `${report.year} 年 ${dayText(report.from)}至 ${dayText(report.to)}`],
      ...(others.length ? [["兼任", others.map(({ name }) => name).join("、")]] : []),
    ],
  };
}
