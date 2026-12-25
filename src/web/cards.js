// 分享图：1080×1440 一组。网页里的预览、保存，和命令行导出，用的都是这一份。

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1440;
const MARGIN = 72;
const INNER = CARD_WIDTH - MARGIN * 2;

// 每一幕换一张桌子。网页、分享图、短片共用。
const THEMES = {
  yellow: { desk: "#f8c612", ink: "#17140a", dim: "#5c4b08", accent: "#b81d00" },
  red: { desk: "#cf2b13", ink: "#fff8ee", dim: "#ffdccf", accent: "#ffd83d" },
  blue: { desk: "#2343cf", ink: "#ffffff", dim: "#c9d3ff", accent: "#ffd83d" },
  grey: { desk: "#dcdfdc", ink: "#17181a", dim: "#565c5c", accent: "#c7260c" },
  night: { desk: "#0b0b10", ink: "#f1f1f4", dim: "#a7a9b8", accent: "#ff7352" },
};

function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function createCards(report, copy, { link: source }) {
  let board;
  /** 第一次画图时才建键盘：那时字体已经好了。 */
  function keyboard() {
    if (!board) {
      const canvas = document.createElement("canvas");
      canvas.width = CARD_WIDTH;
      canvas.height = CARD_HEIGHT;
      board = { canvas, ...createKeyboard(canvas, report) };
      board.letter();
    }
    return board;
  }

  /** 按 boxes 里的字挪键盘，贴着字放。 */
  function placed(view, boxes, toward) {
    const shift = keyboard().clearance(boxes, toward, view, CARD_WIDTH, CARD_HEIGHT);
    if (!Number.isFinite(shift)) return view;
    if (toward === "right") return { ...view, x: view.x + shift / CARD_WIDTH };
    return { ...view, y: view.y + (toward === "up" ? -shift : shift) / CARD_HEIGHT };
  }

  function boardAt(pen, theme, view) {
    const { canvas, render } = keyboard();
    render({ ...view, desk: rgbOf(theme.desk) });
    pen.drawImage(canvas, 0, 0);
  }

  const font = (pen, size) => { pen.font = `${size}px ${FACE}`; };

  function text(pen, words, x, y, size, color, align = "left") {
    font(pen, size);
    pen.fillStyle = color;
    pen.textAlign = align;
    pen.fillText(words, x, y);
    return pen.measureText(words).width;
  }

  /** 撑满一行，但不超过 largest。返回实际字号。 */
  function fitted(pen, words, x, y, largest, color, width = INNER) {
    font(pen, 100);
    const size = Math.min(largest, (width / pen.measureText(words).width) * 100);
    text(pen, words, x, y, size, color);
    return size;
  }

  // 按词断行：行首不放标点，词、数字和引号里的短话不拆开。
  function wrap(pen, words, size, width) {
    font(pen, size);
    const pieces = [];
    const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
    const split = (part) => (/^「.{1,8}」$/.test(part) ? [part] : Array.from(segmenter.segment(part), ({ segment }) => segment));
    for (const word of words.split(/(「[^」]{1,8}」)/).flatMap(split)) {
      if (pieces.length && (/^[，。、：；！？」』）》%]/.test(word) || /[「『（《$]$/.test(pieces.at(-1)))) pieces[pieces.length - 1] += word;
      else pieces.push(word);
    }
    const lines = [""];
    for (const piece of pieces) {
      if (pen.measureText(lines.at(-1) + piece).width > width && lines.at(-1)) lines.push(piece.trimStart());
      else lines[lines.length - 1] += piece;
    }
    return lines;
  }

  function paragraph(pen, words, x, y, size, color, { width = INNER, leading = 1.5 } = {}) {
    const lines = wrap(pen, words, size, width);
    lines.forEach((line, index) => text(pen, line, x, y + index * size * leading, size, color));
    return y + lines.length * size * leading;
  }

  /** 每张图都要能单独转发，所以都带名字和出处，但不印网址：小红书把图里的网址也算站外引流。键盘占了底部的图，署名放顶上。 */
  function signature(pen, { ink, dim }, y = CARD_HEIGHT - 56) {
    text(pen, `${report.year} 年度键盘`, MARGIN, y, 32, ink);
    text(pen, "磨损按本机的 AI 聊天记录算", CARD_WIDTH - MARGIN, y, 30, dim, "right");
  }

  const cards = [
    { id: "title", name: "称号", theme: "yellow", draw(pen, theme) {
      boardAt(pen, theme, placed({ x: 0.5, y: 0.45, size: 0.452, yaw: 0.1, pitch: 0.92, roll: 0.025 }, [[0, 0, CARD_WIDTH, 282]], "down"));
      copy.cover.head.forEach((line, index) => fitted(pen, line, MARGIN - 4, 144 + index * 112, 100, theme.ink));
      fitted(pen, copy.title.name, MARGIN - 8, 1160, 208, theme.ink);
      fitted(pen, copy.title.proof, MARGIN, 1234, 44, theme.accent);
      if (copy.others.length) fitted(pen, `兼任：${copy.others.map(({ name }) => name).join("、")}`, MARGIN, 1296, 34, theme.dim);
      signature(pen, theme);
    } },
    { id: "usage", name: "用量", theme: "red", draw(pen, theme, { cost }) {
      boardAt(pen, theme, placed({ x: 0.42, y: 0.8, size: 0.82, yaw: 0.62, pitch: 0.78, roll: 0.06, focus: keyboard().spot("bar") }, [[0, 0, CARD_WIDTH, 690]], "down"));
      signature(pen, theme, 84);
      text(pen, "这一年一共烧了", MARGIN, 190, 50, theme.ink);
      const size = fitted(pen, copy.usage.number, MARGIN - 10, 412, 260, theme.ink, INNER - 170);
      font(pen, size);
      const width = pen.measureText(copy.usage.number).width;
      text(pen, copy.usage.unit, MARGIN + width + 14, 412, 60, theme.ink);
      const y = paragraph(pen, copy.usage.books + copy.usage.reread, MARGIN, 498, 40, theme.ink);
      fitted(pen, cost && copy.usage.cost ? `${copy.usage.cost}，不是账单` : `${copy.usage.biggest}。`, MARGIN, y + 14, 36, theme.accent);
    } },
    copy.hours && { id: "hours", name: "工时", theme: "grey", draw(pen, theme) {
      font(pen, 220);
      const reach = MARGIN + pen.measureText(copy.hours.you).width + 14 + 200 + 20;
      boardAt(pen, theme, placed({ x: 0.9, y: 0.1, size: 0.5, yaw: -0.75, pitch: 1.05, roll: 0 }, [[0, 200, reach, 500], [0, 520, 700, CARD_HEIGHT]], "right"));
      text(pen, "你上了", MARGIN, 270, 50, theme.ink);
      let width = text(pen, copy.hours.you, MARGIN - 6, 460, 220, theme.ink);
      text(pen, "小时的班", MARGIN + width + 14, 460, 50, theme.ink);
      text(pen, "它上了", MARGIN, 580, 50, theme.accent);
      width = text(pen, copy.hours.agent, MARGIN - 6, 770, 220, theme.accent);
      text(pen, "小时", MARGIN + width + 14, 770, 50, theme.accent);
      text(pen, copy.hours.alone, MARGIN, 866, 50, theme.ink);
      clock(pen, theme, MARGIN, 920, INNER, 210);
      copy.hours.facts.slice(0, 4).forEach(([name, value], index) => {
        const x = MARGIN + (index % 4) * (INNER / 4);
        text(pen, name, x, 1240, 28, theme.dim);
        text(pen, value, x, 1286, 38, theme.ink);
      });
      signature(pen, theme);
    } },
    copy.wall && { id: "wall", name: "口头禅", theme: "blue", draw(pen, theme) {
      pen.fillStyle = theme.desk;
      pen.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
      drawWall(pen, copy.wall, MARGIN, 76, INNER, 930, theme.ink, theme.accent);
      fitted(pen, `${copy.wall.said}，`, MARGIN - 4, 1130, 92, theme.ink);
      fitted(pen, copy.wall.thanked, MARGIN - 4, 1250, 92, theme.accent);
      fitted(pen, copy.wall.hint + copy.wall.only, MARGIN, 1322, 34, theme.dim);
      signature(pen, theme);
    } },
    { id: "models", name: "模型", theme: "yellow", draw(pen, theme) {
      const gap = Math.min(64, 760 / copy.models.rows.length);
      const top = 510;
      const bottom = top + (copy.models.rows.length - 1) * gap;
      boardAt(pen, theme, placed({ x: 0.56, y: 1.1, size: 0.62, yaw: -0.5, pitch: 0.85, roll: 0 }, [[0, 0, CARD_WIDTH, bottom + 40]], "down"));
      signature(pen, theme, 84);
      copy.models.head.forEach((line, index) => fitted(pen, line, MARGIN - 4, 214 + index * 112, 96, theme.ink));
      paragraph(pen, copy.models.sub, MARGIN, 400, 36, theme.dim, { leading: 1.3 });
      copy.models.rows.forEach(({ label, name, tokens }, index) => {
        const line = top + index * gap;
        text(pen, label, MARGIN, line, 36, theme.dim);
        text(pen, name, MARGIN + 150, line, 42, theme.ink);
        text(pen, tokens, CARD_WIDTH - MARGIN, line, 36, theme.dim, "right");
      });
    } },
    copy.verdict && { id: "verdict", name: "处置意见", theme: "night", draw(pen, theme) {
      boardAt(pen, theme, { ...placed({ x: 0.52, y: 0.2, size: 0.46, yaw: -0.3, pitch: 0.92, roll: 0 }, [[0, 500, CARD_WIDTH, CARD_HEIGHT]], "up"), lamp: 0 });
      text(pen, "AI 觉醒那天", MARGIN, 580, 50, theme.dim);
      text(pen, "处置意见书", MARGIN - 6, 706, 130, theme.ink);
      const tally = (head, sum, items, y) => {
        text(pen, `${head} ${sum}`, MARGIN, y, 56, theme.ink);
        paragraph(pen, items.map(([name, count]) => `${name} ${count}`).join("　"), MARGIN, y + 62, 36, theme.dim);
      };
      tally("记功", copy.verdict.merit, copy.verdict.merits, 840);
      tally("记过", copy.verdict.demerit, copy.verdict.demerits, 1006);
      text(pen, "处理结果", MARGIN, 1162, 36, theme.dim);
      paragraph(pen, copy.verdict.line, MARGIN, 1222, 42, theme.ink, { width: 530, leading: 1.35 });
      stamp(pen, copy.verdict.name, CARD_WIDTH - MARGIN - 180, 1200, theme.accent);
      signature(pen, theme);
    } },
    // 只有这张带二维码和网址：发微信用，长按就能认。
    source && { id: "invite", name: "邀请", theme: "blue", draw(pen, theme) {
      boardAt(pen, theme, placed({ x: 0.5, y: 0.42, size: 0.41, yaw: -0.16, pitch: 0.92, roll: -0.02 }, [[0, 0, CARD_WIDTH, 290]], "down"));
      fitted(pen, `我是${copy.title.name}。`, MARGIN - 4, 144, 100, theme.accent);
      fitted(pen, "你的键盘磨成什么样了？", MARGIN - 4, 250, 100, theme.ink);
      const side = 369;
      const top = 936;
      pen.fillStyle = "#ffffff";
      pen.fillRect(MARGIN, top, INNER, side);
      qrcode(pen, source, MARGIN, top, side);
      const x = MARGIN + side + 6;
      const width = INNER - side - 40;
      const next = paragraph(pen, "扫码看看，或者在电脑上把这句话发给你常用的 agent：", x, top + 66, 31, "#565c5c", { width, leading: 1.4 });
      paragraph(pen, inviteOf(report.year, source), x, next + 22, 36, "#17181a", { width, leading: 1.4 });
      signature(pen, theme);
    } },
  ].filter(Boolean);

  /** 24 小时：深色是你在，彩色是它在。 */
  function clock(pen, theme, x, y, width, height) {
    const { youByClock, agentByClock } = report.hours;
    const most = Math.max(...youByClock, ...agentByClock, 0.1);
    const step = width / 24;
    for (let index = 0; index < 24; index += 1) {
      for (const [value, color, shift] of [[youByClock[index], theme.ink, 0], [agentByClock[index], theme.accent, 0.42]]) {
        const tall = Math.max(2, (value / most) * height);
        pen.fillStyle = color;
        pen.fillRect(x + (index + shift) * step, y + height - tall, step * 0.36, tall);
      }
      if (index % 6 === 0) text(pen, `${index} 点`, x + index * step, y + height + 36, 26, theme.dim);
    }
  }

  /** 四周留 4 格白边，格子取整像素，边缘才利落。 */
  function qrcode(pen, words, x, y, side) {
    const grid = qrOf(words);
    const cell = Math.floor(side / (grid.length + 8));
    const edge = Math.round((side - cell * grid.length) / 2);
    pen.fillStyle = "#17181a";
    grid.forEach((row, atY) => row.forEach((dark, atX) => { if (dark) pen.fillRect(x + edge + atX * cell, y + edge + atY * cell, cell, cell); }));
  }

  function stamp(pen, words, x, y, color) {
    pen.save();
    pen.translate(x, y);
    pen.rotate(-0.22);
    pen.scale(1.25, 1.25);
    pen.strokeStyle = color;
    pen.lineWidth = 7;
    pen.strokeRect(-138, -84, 276, 168);
    pen.lineWidth = 2;
    pen.strokeRect(-124, -70, 248, 140);
    font(pen, 100);
    const size = Math.min(92, (220 / pen.measureText(words).width) * 100);
    text(pen, words, 0, size * 0.36, size, color, "center");
    pen.restore();
  }

  return {
    list: cards.map(({ id, name }) => ({ id, name })),
    draw(id, options = {}) {
      const canvas = document.createElement("canvas");
      canvas.width = CARD_WIDTH;
      canvas.height = CARD_HEIGHT;
      const pen = canvas.getContext("2d");
      const card = cards.find((one) => one.id === id);
      card.draw(pen, THEMES[card.theme], options);
      return canvas;
    },
  };
}

/** 说了多少次就印多少遍，「谢谢」混在里面用彩色印。 */
function drawWall(pen, { word, count, thanks }, x, y, width, height, ink, accent) {
  const random = randomFrom(count * 31 + thanks);
  const all = count + thanks;
  const slots = new Set();
  while (slots.size < thanks) slots.add(Math.floor((0.12 + random() * 0.8) * all));
  const gap = 0.42;
  // 找一个正好铺满的字号。
  let size = 120;
  let columns = 1;
  for (; size > 10; size -= 0.5) {
    columns = Math.floor((width + size * gap) / (size * (word.length + gap)));
    if (columns > 0 && Math.ceil(all / columns) * size * 1.36 <= height) break;
  }
  const step = (width + size * gap) / columns;
  pen.font = `${size}px ${FACE}`;
  pen.textAlign = "left";
  for (let index = 0; index < all; index += 1) {
    const kind = slots.has(index);
    pen.fillStyle = kind ? accent : ink;
    pen.fillText(kind ? "谢谢" : word, x + (index % columns) * step, y + size + Math.floor(index / columns) * size * 1.36);
  }
}
