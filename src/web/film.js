// 10 秒竖屏短片：黑里亮着背光 → 开灯 → 说得最多的词越按越快，字磨掉 → 说了几次「谢谢」 → 亮出称号。
// 每一帧只由时间决定，所以网页录制和命令行逐帧导出是同一条片子。

const FILM = { width: 1080, height: 1920, seconds: 10, fps: 30 };

function createFilm(report, copy) {
  const stage = document.createElement("canvas");
  stage.width = FILM.width;
  stage.height = FILM.height;
  const board = createKeyboard(stage, report);
  board.letter();
  const { keys, spoken } = board;
  const bar = keys.findIndex(({ role }) => role === "bar");
  // 「谢谢」多半挤不上键盘；它自己就是第一名时，前面已经演过了。
  const thanks = keys.findIndex(({ word }) => word === "谢谢");
  const polite = spoken && thanks !== bar;
  const thankCount = keys[thanks]?.count ?? report.habits.thanks;
  const theme = THEMES.yellow;
  const desk = rgbOf(theme.desk);
  const ramp = (time, from, to) => { const at = Math.min(1, Math.max(0, (time - from) / (to - from))); return at * at * (3 - 2 * at); };
  const mix = (from, to, at) => from + (to - from) * at;
  const blend = (from, to, at) => ({
    x: mix(from.x, to.x, at), y: mix(from.y, to.y, at), size: from.size * (to.size / from.size) ** at,
    yaw: mix(from.yaw, to.yaw, at), pitch: mix(from.pitch, to.pitch, at), roll: mix(from.roll, to.roll, at),
    focus: [0, 1].map((axis) => mix(from.focus[axis], to.focus[axis], at)),
  });

  const opening = { x: 0.5, y: 0.36, size: 0.46, yaw: -0.35, pitch: 0.85, roll: 0, focus: [0, 0] };
  const onBar = { x: 0.5, y: 0.37, size: 0.86, yaw: -0.12, pitch: 0.9, roll: 0.04, focus: board.spot("bar") };
  const onThanks = thanks < 0 ? { x: 0.5, y: 0.34, size: 0.48, yaw: 0.4, pitch: 0.8, roll: 0, focus: [0, 0] }
    // 只左右对准那个键，前后始终对准最前一排：不然键在后排时，前面几排会往下盖住字。
    : { x: 0.5, y: 0.37, size: 1, yaw: 0.12, pitch: 0.9, roll: 0, focus: [keys[thanks].x, board.spot("bar")[1]] };
  const ending = { x: 0.5, y: 0.31, size: 0.48, yaw: 0.12, pitch: 1, roll: 0.03, focus: [0, 0] };

  // 越按越快。
  const HITS = 16;
  const barHits = Array.from({ length: Math.min(HITS, keys[bar].count) }, (_, index) => 2.3 + 2.6 * Math.sqrt(index / HITS));
  const thankHits = thanks < 0 ? [] : Array.from({ length: Math.min(3, thankCount) }, (_, index) => 5.95 + index * 0.36);
  const pushed = (hits, time) => Math.max(0, ...hits.map((hit) => { const at = (time - hit) / 0.17; return at > 0 && at < 1 ? Math.sin(at * Math.PI) : 0; }));
  const unit = spoken ? " 次" : "%";

  return function draw(canvas, time) {
    const pen = canvas.getContext("2d");
    const flicker = time > 1.4 && time < 1.7 ? (Math.floor(time * 24) % 2) * 0.8 : 0;
    const lamp = Math.max(flicker, ramp(time, 1.65, 1.8));
    const counted = ramp(time, 2.2, 5) ** 1.4;
    const thanked = polite ? ramp(time, 5.15, 5.8) : 0;
    let view = blend(opening, onBar, ramp(time, 1.7, 2.4));
    view = blend(view, onThanks, thanked);
    view = blend(view, ending, ramp(time, 7.1, 7.8));
    view.yaw += 0.02 * (time - 5);
    const press = keys.map(() => 0);
    press[bar] = pushed(barHits, time);
    if (polite && thanks >= 0) press[thanks] = pushed(thankHits, time);
    board.render({ ...view, desk, lamp, press, time, used: time < 1.7 ? 1 : counted });
    pen.drawImage(stage, 0, 0);

    const write = (words, x, y, size, color, alpha) => {
      if (alpha <= 0) return;
      pen.globalAlpha = alpha;
      pen.font = `${size}px ${FACE}`;
      pen.fillStyle = color;
      pen.fillText(words, x, y);
      pen.globalAlpha = 1;
    };
    const fit = (words, largest) => { pen.font = `100px ${FACE}`; return Math.min(largest, ((FILM.width - 150) / pen.measureText(words).width) * 100); };

    // 第一帧就有字：各平台默认拿它当封面。
    const intro = 1 - ramp(time, 1.35, 1.5);
    copy.cover.head.forEach((line, index) => write(line, 72, 1370 + index * 132, fit(line, 108), THEMES.night.ink, intro));

    const counting = ramp(time, 2.1, 2.3) * (1 - (polite ? ramp(time, 5.1, 5.3) : ramp(time, 6.8, 7)));
    write(spoken ? `你说「${keys[bar].word}」` : `你用 ${keys[bar].word}`, 76, 1350, 72, theme.ink, counting);
    write(`${Math.round(keys[bar].count * counted)}${unit}`, 66, 1610, 260, theme.ink, counting);

    if (polite) {
      const shown = ramp(time, 5.5, 5.7) * (1 - ramp(time, 6.95, 7.1));
      write("你说「谢谢」", 76, 1350, 72, theme.ink, shown);
      write(`${Math.round(thankCount * ramp(time, 5.7, 6.2))} 次`, 66, 1610, 260, theme.accent, shown);
      if (thanks < 0) write("没挤上键盘。", 76, 1710, 56, theme.ink, shown * ramp(time, 6.1, 6.3));
    }

    const reveal = ramp(time, 7.6, 8);
    write(copy.title.name, 64, 1340 + (1 - reveal) * 30, fit(copy.title.name, 250), theme.ink, reveal);
    write(copy.title.proof, 76, 1430, fit(copy.title.proof, 48), theme.accent, ramp(time, 8, 8.3));
    write(copy.title.line, 76, 1510, fit(copy.title.line, 48), theme.ink, ramp(time, 8.2, 8.5));
    write(`${report.year} 年度键盘`, 76, 1640, 42, theme.dim, ramp(time, 8.4, 8.7));
  };
}
