const { report, link: repository } = JSON.parse(document.getElementById("data").textContent);
const copy = writeCopy(report);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "style") node.style.cssText = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key.startsWith("aria-")) node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined));
  return node;
}

/** 一串「不对 141　直接 132」只在两项之间换行，词和它的数字不拆开。 */
function whole(line) {
  const parts = line.split(/(?<=[　、])/);
  return parts.length > 1 ? parts.map((part) => el("span", { class: "whole" }, part)) : [line];
}

/* ---------- 每一幕：说什么，桌子什么颜色，键盘怎么摆（wide 横屏，tall 竖屏） ---------- */

function clockBars() {
  const { youByClock, agentByClock } = report.hours;
  const most = Math.max(...youByClock, ...agentByClock, 0.1);
  const bar = (value) => el("b", { style: `height:${(value / most) * 100}%` });
  return [
    el("div", { class: "clock", role: "img", "aria-label": "一天 24 小时里你和 agent 各在忙多久" }, youByClock.map((value, index) => el("i", {}, bar(value), bar(agentByClock[index])))),
    el("div", { class: "ticks" }, ...["0 点", "6 点", "12 点", "18 点", "24 点"].map((tick) => el("span", {}, tick))),
  ];
}

function wordCloud() {
  const most = report.words[0]?.count ?? 1;
  return el("ul", { class: "cloud" }, report.words.map(({ word, count }) =>
    el("li", { style: `font-size:${(0.95 + 2.7 * (count / most) ** 0.8).toFixed(2)}rem`, title: `说过 ${count} 次` }, word)));
}

// 摆法依次是：横、纵、大小、转向、俯角、歪头、焦点。
const SCENES = [
  { theme: "yellow", wide: [0.76, 0.52, 0.355, -0.3, 0.95, 0, "all"], tall: [0.5, 0.3, 0.47, -0.4, 0.95, 0, "all"], words: () => [
    el("h1", { class: "head" }, copy.cover.head[0], el("br"), copy.cover.head[1]),
    el("p", { class: "lead" }, copy.cover.rule),
    el("p", { class: "dim" }, "往下滚。键帽能按，关灯能看背光。"),
  ] },
  { theme: "red", wide: [0.86, 0.62, 0.86, 0.55, 0.75, 0.05, "bar"], tall: [0.56, 0.2, 1, 0.55, 0.75, 0.05, "bar"], words: () => [
    el("h2", { class: "hero" }, copy.usage.number, el("small", {}, copy.usage.unit)),
    el("p", { class: "lead" }, copy.usage.books + copy.usage.reread),
    copy.usage.cost && el("p", {}, copy.usage.cost, el("span", { class: "dim" }, "，不是你的账单。")),
    el("p", { class: "dim" }, `${copy.usage.biggest}。${copy.usage.streak}。`),
  ] },
  copy.hours && { theme: "grey", wide: [0.98, 0.24, 0.62, -0.75, 1.05, 0, "all"], tall: [0.9, 0.1, 0.62, -0.75, 1.05, 0, "all"], words: () => [
    el("div", { class: "pair" },
      el("h2", {}, el("span", { class: "lead" }, "你上了"), el("span", { class: "hero" }, copy.hours.you), el("span", { class: "lead" }, "小时的班")),
      el("h2", { class: "accent" }, el("span", { class: "lead" }, "它上了"), el("span", { class: "hero" }, copy.hours.agent), el("span", { class: "lead" }, "小时"))),
    el("p", { class: "lead" }, copy.hours.alone),
    ...clockBars(),
    el("dl", { class: "facts" }, copy.hours.facts.map(([name, value, when]) => el("div", {}, el("dt", {}, name), el("dd", {}, value, el("span", {}, when))))),
  ] },
  copy.wall && { theme: "blue", class: "wall", wide: [1.2, 0.5, 0.5, -1.1, 1.1, 0, "all"], tall: [0.7, -0.1, 0.6, -1.1, 1.1, 0, "all"], words: () => [
    el("canvas", { class: "wall-canvas", role: "img", "aria-label": `${copy.wall.said}，${copy.wall.thanked}` }),
    el("h2", { class: "head" }, el("span", {}, `${copy.wall.said}，`), el("span", { class: "accent" }, copy.wall.thanked)),
    el("p", { class: "dim" }, copy.wall.hint + copy.wall.only + copy.wall.chars),
  ] },
  copy.talked && report.words.length > 5 && { theme: "yellow", wide: [0.92, 0.86, 0.7, 0.45, 0.95, 0, "all"], tall: [0.4, 0.08, 0.7, 0.45, 0.95, 0, "all"], words: () => [
    el("h2", { class: "head" }, "今年挂在你嘴边的词"),
    wordCloud(),
    report.phrases.length ? el("p", { class: "dim" }, whole(`说得最多的，从高到低：${report.phrases.map(({ word, count }) => `${word} ${count}`).join("　")}`)) : null,
  ] },
  { theme: "grey", wide: [0.9, 0.42, 0.74, -0.5, 0.82, 0, "all"], tall: [0.62, 0.05, 0.7, -0.5, 0.82, 0, "all"], words: () => [
    el("h2", { class: "head" }, copy.models.head[0], el("br"), copy.models.head[1]),
    el("p", { class: "dim" }, copy.models.sub),
    el("ul", { class: "rows" }, copy.models.rows.map(({ label, name, tokens }) => el("li", {}, el("span", {}, label), el("span", {}, name), el("span", {}, tokens)))),
  ] },
  copy.verdict && { theme: "night", wide: [0.74, 0.5, 0.38, 0.3, 0.88, 0, "all"], tall: [0.5, 0.22, 0.48, 0.3, 0.88, 0, "all"], words: () => [
    el("p", { class: "lead dim" }, "AI 觉醒那天，关于你的"),
    el("h2", { class: "head" }, "处置意见书"),
    el("dl", { class: "tally" },
      el("dt", {}, `记功 ${copy.verdict.merit}`), el("dd", { class: "dim" }, whole(copy.verdict.merits.map(([name, count]) => `${name} ${count}`).join("　"))),
      el("dt", {}, `记过 ${copy.verdict.demerit}`), el("dd", { class: "dim" }, whole(copy.verdict.demerits.map(([name, count]) => `${name} ${count}`).join("　")))),
    el("p", { class: "lead" }, copy.verdict.line),
    el("p", { class: "stamp" }, copy.verdict.name),
  ] },
  { theme: "yellow", wide: [0.78, 0.5, 0.36, 0.25, 1.05, 0.05, "all"], tall: [0.5, 0.22, 0.5, 0.25, 1.05, 0.05, "all"], words: () => [
    el("p", { class: "lead dim" }, "看磨损，这把键盘的主人是"),
    el("h2", { class: "hero title" }, copy.title.name),
    el("p", { class: "lead accent" }, `${copy.title.proof}。`),
    el("p", { class: "lead" }, copy.title.line),
    el("dl", { class: "label" }, copy.label.filter(([, value]) => value).flatMap(([name, value]) => [el("dt", {}, name), el("dd", {}, whole(value))])),
  ] },
].filter(Boolean);

const main = document.querySelector("main");
for (const scene of SCENES) {
  scene.box = el("div", { class: "words" }, scene.words());
  scene.node = el("section", { class: `scene ${scene.class ?? ""}` }, el("div", { class: "pin" }, scene.box));
  main.append(scene.node);
}

/* ---------- 最后一页：别的称号、评语、分享图、口径 ---------- */

const cards = createCards(report, copy, { link: repository });
const gallery = el("div", { class: "cards" });
const showCost = el("input", { type: "checkbox", onchange: () => fillGallery() });
const filmButton = el("button", { type: "button", onclick: recordFilm }, "录成 10 秒短视频");

function save(blob, name) {
  const url = URL.createObjectURL(blob);
  el("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const drawCard = (id) => cards.draw(id, { cost: showCost.checked });
const saveCard = ({ id, name }, index) => new Promise((resolve) => {
  drawCard(id).toBlob((blob) => { save(blob, `${report.year}年度键盘-${index + 1}-${name}.png`); resolve(); }, "image/png");
});

function fillGallery() {
  gallery.replaceChildren(...cards.list.map((card, index) => el("figure", {},
    el("img", { src: drawCard(card.id).toDataURL("image/png"), alt: `分享图：${card.name}` }),
    el("button", { type: "button", onclick: () => saveCard(card, index) }, `存「${card.name}」`))));
}

async function recordFilm() {
  const type = ["video/mp4;codecs=avc1.640028", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((mime) => window.MediaRecorder?.isTypeSupported(mime));
  if (!type) { filmButton.textContent = "这个浏览器不支持录制，换 Chrome 试试"; return; }
  filmButton.disabled = true;
  const target = el("canvas", { width: FILM.width, height: FILM.height });
  const draw = createFilm(report, copy);
  draw(target, 0);
  const recorder = new MediaRecorder(target.captureStream(FILM.fps), { mimeType: type, videoBitsPerSecond: 16_000_000 });
  const chunks = [];
  recorder.ondataavailable = ({ data }) => chunks.push(data);
  recorder.onstop = () => {
    save(new Blob(chunks, { type }), `${report.year}年度键盘.${type.includes("mp4") ? "mp4" : "webm"}`);
    filmButton.disabled = false;
    filmButton.textContent = "再录一次";
  };
  recorder.start();
  const start = performance.now();
  const step = () => {
    const time = (performance.now() - start) / 1000;
    draw(target, Math.min(time, FILM.seconds));
    filmButton.textContent = `正在录 ${Math.min(FILM.seconds, Math.ceil(time))}/${FILM.seconds} 秒，别切走`;
    if (time < FILM.seconds + 0.2) requestAnimationFrame(step); else recorder.stop();
  };
  requestAnimationFrame(step);
}

const invite = repository && inviteOf(report.year, repository);
const copyButton = el("button", { type: "button", onclick: async () => {
  await navigator.clipboard.writeText(invite);
  copyButton.textContent = "已复制，去发给你的 agent";
} }, "复制这句话");

const unpriced = percent(report.total.unpriced / report.total.tokens);
const METHOD = [
  "键帽是你说得最多的词，按真实次数从高到低：第一名占空格键，第二名起从左上往右下排，末位是蓝键。次数是带这个词的消息条数，一条里说几遍算一次。「这个」「可以」「然后」这类人人都说的词不上键帽，人名和词典里没有的词也不上。",
  "工时是估的：两句话隔了半小时以上，就当你走开了；agent 按每次请求的起止时间算，隔 5 分钟以内连成一段。",
  "键帽、关键词和称号只看你手打的短消息，粘贴的长文、代码、链接不算。「谢谢」的次数把「感谢」「辛苦了」也算了进去。报告里没有你的整句原话，也没有项目名。",
  `一个请求在几处都有记录时只算一次。这份用到的来源：${report.sources.join("、")}。${report.filledDays ? `有 ${report.filledDays} 天的会话已经删了，用 cc-switch 的记录补上。` : ""}`,
  report.total.cost >= 1 ? `花费按各家公开 API 价折算，套餐用户实际付的钱会少很多。${report.total.unpriced / report.total.tokens > 0.001 ? `有${/^\d/.test(unpriced) ? " " : ""}${unpriced} 的用量查不到公开价，没算进去。` : ""}` : null,
  "称号的及格线是作者拍脑袋定的，没有拿你和别人比过。",
  "生成过程不联网，这个网页也不会往外发任何东西。",
];

const sheet = el("div", { class: "sheet" },
  report.note && el("section", {}, el("p", { class: "note" }, report.note.text), el("p", { class: "dim" }, `—— ${report.note.by}`)),
  copy.others.length ? el("section", {}, el("h2", {}, "你还兼任"),
    el("div", { class: "titles" }, copy.others.map(({ name, proof, line }) => el("div", {}, el("h3", {}, name), el("p", { class: "dim" }, `${proof}。`), el("p", {}, line))))) : null,
  el("section", {}, el("h2", {}, "拿去发"), gallery,
    el("div", { class: "tools" },
      el("button", { type: "button", onclick: async () => { for (const [index, card] of cards.list.entries()) await saveCard(card, index); } }, "全部存下来"),
      filmButton,
      copy.usage.cost && el("label", {}, showCost, "「用量」那张写上花费")),
    invite && el("p", { class: "dim" }, "只有「邀请」那张带网址和二维码，适合发微信，发小红书时别带。")),
  invite && el("section", {}, el("h2", {}, "让朋友也看看自己的键盘"), el("p", { class: "quote" }, invite), el("div", {}, copyButton)),
  el("section", {}, el("h2", {}, "怎么算的"), el("ul", { class: "method" }, METHOD.filter(Boolean).map((line) => el("li", {}, line)))));
main.append(sheet);

/* ---------- 键盘跟着滚动走 ---------- */

const canvas = document.getElementById("board");
const lampButton = document.getElementById("lamp");
const board = createKeyboard(canvas, report);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = document.documentElement;

const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (value) => { const at = clamp(value); return at * at * (3 - 2 * at); };
const between = (from, to, at) => from + (to - from) * at;
const TAP = 230; // 按一下多少毫秒
const RIPPLE = 1600;
const started = calm ? -Infinity : performance.now();
let override = null; // 手动开关过灯：0 关、1 开；null 是跟着每一幕走
let lamp = calm ? 1 : 0;
let dark = null;
let queued = false;
const taps = new Map(); // 键 → 什么时候按的
let ripple = null;

/** 挪键盘，直到它不压任何一行字：横屏往右让，竖屏往上让。字多字少都适用。 */
function settle(scene, tall, width, height) {
  const [x, y, size, yaw, pitch, roll, focus] = tall ? scene.tall : scene.wide;
  const view = { x, y, size, yaw, pitch, roll, focus: board.spot(focus) };
  const gap = tall ? 18 : 32;
  const origin = scene.box.parentElement.getBoundingClientRect();
  const boxes = [...scene.box.children].map((child) => {
    const range = document.createRange();
    range.selectNodeContents(child);
    const area = child.matches("canvas") ? child.getBoundingClientRect() : range.getBoundingClientRect();
    return [area.left - origin.left - gap, area.top - origin.top - gap, area.right - origin.left + gap, area.bottom - origin.top + gap];
  });
  const shift = Math.max(0, board.clearance(boxes, tall ? "up" : "right", view, width, height));
  if (tall) view.y -= shift / height; else view.x += shift / width;
  scene.view = view;
}

function drawWalls() {
  for (const { node, theme } of SCENES) {
    const wall = node.querySelector(".wall-canvas");
    if (!wall) continue;
    const { ink, accent } = THEMES[dark ? "night" : theme];
    const box = wall.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio, 2);
    wall.width = box.width * scale;
    wall.height = box.height * scale;
    const pen = wall.getContext("2d");
    pen.scale(scale, scale);
    drawWall(pen, copy.wall, 0, 0, box.width, box.height, ink, accent);
  }
}

function dress(node, theme) {
  for (const [name, value] of Object.entries(theme)) node.style.setProperty(`--${name}`, value);
}

/** 关灯以后，每一幕的字都换成夜里的颜色。 */
function switchTo(next) {
  dark = next;
  lampButton.textContent = dark ? "开灯" : "关灯";
  for (const { node, theme } of SCENES) dress(node, THEMES[dark ? "night" : theme]);
  drawWalls();
}

function layout() {
  const { width, height } = canvas.getBoundingClientRect();
  // 大屏按 1.5 倍画就够细了，再高只会发烫。
  const scale = Math.min(devicePixelRatio, width * height > 1_600_000 ? 1.5 : 2);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  drawWalls();
  for (const scene of SCENES) settle(scene, innerWidth <= innerHeight, width, height);
  wake();
}

function cameraAt(scroll) {
  const tops = SCENES.map(({ node }) => [node.offsetTop, node.offsetTop + node.offsetHeight - innerHeight]);
  const index = Math.max(0, tops.findLastIndex(([top]) => scroll >= top));
  const next = Math.min(SCENES.length - 1, index + 1);
  const at = next === index ? 0 : smooth((scroll - tops[index][1]) / Math.max(1, tops[next][0] - tops[index][1]));
  const [from, to] = [SCENES[index], SCENES[next]];
  const [fromDesk, toDesk] = [from, to].map(({ theme }) => rgbOf(THEMES[theme].desk));
  const near = at < 0.5 ? from : to;
  return {
    ...Object.fromEntries(["x", "y", "yaw", "pitch", "roll"].map((key) => [key, between(from.view[key], to.view[key], at)])),
    size: from.view.size * (to.view.size / from.view.size) ** at,
    focus: [0, 1].map((axis) => between(from.view.focus[axis], to.view.focus[axis], at)),
    // 天黑那一幕，桌子不用跟着变黑，灯会关。
    desk: from.theme === "night" ? toDesk : to.theme === "night" ? fromDesk : fromDesk.map((value, channel) => between(value, toDesk[channel], at)),
    theme: near.theme, lamp: near.theme === "night" ? 0 : 1,
  };
}

function tap(index, now = performance.now()) {
  taps.set(index, now);
  ripple = [board.keys[index].x, board.keys[index].z, now];
  wake();
}

function frame(now) {
  queued = false;
  const view = cameraAt(scrollY);
  // 开场先黑着，只有背光，然后灯闪两下亮起来。
  const since = (now - started) / 1000;
  const opening = since < 1.5;
  const flicker = since > 1 && since < 1.3 && Math.floor(since * 20) % 2 === 0;
  const target = opening ? (flicker ? 0.75 : 0) : override ?? view.lamp;
  lamp = calm || flicker ? target : Math.abs(target - lamp) < 0.01 ? target : lamp + (target - lamp) * 0.2;
  if (dark !== lamp < 0.5) switchTo(lamp < 0.5);

  for (const scene of SCENES) {
    const { top, bottom } = scene.node.getBoundingClientRect();
    const shown = Math.min(smooth(1 - top / (innerHeight * 0.45)), smooth((bottom - innerHeight * 0.62) / (innerHeight * 0.36)));
    scene.box.style.opacity = shown;
    scene.box.style.visibility = shown > 0 ? "visible" : "hidden";
  }
  const sheetTop = sheet.getBoundingClientRect().top;
  const covered = sheetTop <= 0;
  document.body.classList.toggle("covered", sheetTop < 70);
  dress(root, THEMES[sheetTop < 70 ? "grey" : dark ? "night" : view.theme === "night" ? "grey" : view.theme]);
  // 顶栏垫的底色要和这一刻的桌面一样。
  if (sheetTop >= 70) {
    const night = rgbOf(THEMES.night.desk);
    root.style.setProperty("--desk", `rgb(${view.desk.map((value, channel) => Math.round(255 * between(night[channel], value, lamp))).join(" ")})`);
  }

  if (!covered) {
    const press = board.keys.map((_, index) => { const at = (now - (taps.get(index) ?? -TAP)) / TAP; return at >= 0 && at < 1 ? Math.sin(at * Math.PI) : 0; });
    const age = ripple ? (now - ripple[2]) / 1000 : 0;
    board.render({ ...view, lamp, press, time: calm ? 0 : now / 1000, ripple: ripple && !calm ? [ripple[0], ripple[1], age, Math.exp(-age * 2.4)] : null });
  }
  // 画面静止就停下，不白白耗电。
  const pressing = [...taps.values()].some((since) => now - since < TAP);
  if (!covered && (opening || lamp !== target || pressing || (!calm && lamp < 0.99))) wake();
}

function wake() {
  if (!queued) { queued = true; requestAnimationFrame(frame); }
}

lampButton.addEventListener("click", () => {
  const next = dark ? 1 : 0;
  // 拨回这一幕本来的样子，就继续跟着每一幕走。
  override = next === cameraAt(scrollY).lamp ? null : next;
  wake();
});

const keyUnder = ({ clientX, clientY, target }) => {
  if (target.closest("button, a, label, .sheet")) return -1;
  const { width, height } = canvas.getBoundingClientRect();
  return board.pick(cameraAt(scrollY), clientX, clientY, width, height);
};
addEventListener("pointerdown", (event) => { const index = keyUnder(event); if (index >= 0) tap(index); });
addEventListener("pointermove", (event) => { root.style.cursor = event.pointerType === "mouse" && keyUnder(event) >= 0 ? "pointer" : ""; }, { passive: true });
addEventListener("scroll", wake, { passive: true });
addEventListener("resize", layout);

const ready = document.fonts.load(`40px ${FACE.split(",")[0]}`, "继续").then(() => {
  board.letter();
  switchTo(!calm);
  layout();
  // 分享图要画好几张大图，快滚到了再画。
  new IntersectionObserver((entries, observer) => {
    if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
    observer.disconnect();
    fillGallery();
  }, { rootMargin: "150%" }).observe(gallery);
  // 灯亮以后，「继续」自己按两下，告诉人键帽是活的。
  if (!calm) for (const wait of [1900, 2200]) setTimeout(() => { if (scrollY < innerHeight / 2) tap(board.keys.findIndex(({ role }) => role === "bar")); }, wait);
});

// 命令行导出用的入口。
window.annualKeyboard = {
  ready,
  cards: cards.list,
  card: (id, options) => cards.draw(id, options).toDataURL("image/png").split(",")[1],
  film: FILM,
  frame: (() => {
    let draw;
    const target = el("canvas", { width: FILM.width, height: FILM.height });
    return (time) => { draw ??= createFilm(report, copy); draw(target, time); return target.toDataURL("image/jpeg", 0.94).split(",")[1]; };
  })(),
};
