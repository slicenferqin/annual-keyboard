#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const HELP = `年度键盘：把本机一年的 AI 使用记录做成一把磨秃了的键盘。只读本机文件，不联网。

用法：node src/cli.js [选项]
  --out <目录>     放结果的地方，默认 ./annual-keyboard-<年份>
  --year <年份>    默认今年（1 月里默认去年）
  --note <一句话>  年终评语，会放进报告
  --by <署名>      评语是谁写的
  --hide <词,词>   不想出现在键帽和关键词里的词
  --cost           「用量」那张分享图写上折算花费
  --video          再导出一条 10 秒竖屏短片（要装 ffmpeg）
  --no-cards       只要网页，不导出分享图
  --stats          只把统计数字打印成 JSON，不生成文件
  --open           做完用浏览器打开
  --home <目录>    从别的主目录读记录`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 15)) {
  // 直接装二进制包：node@24 那个包要在安装时再跑一次 npm，有些 npm 设置会让它不出声地失败。
  const system = process.platform === "win32" ? "win" : process.platform;
  const binary = `node${system === "darwin" && process.arch === "arm64" ? "-bin" : ""}-${system}-${process.arch}`;
  fail(`需要 Node 22.15 或更新（现在是 ${process.versions.node}）。不想升级的话：npx -y -p ${binary}@24 node "${process.argv[1]}"`);
}
// node:sqlite 在 22、24 里会打一行「实验功能」提示，对用户没用。
process.removeAllListeners("warning");

let options;
try {
  options = parseArgs({ options: {
    out: { type: "string" }, year: { type: "string" }, note: { type: "string" }, by: { type: "string" }, hide: { type: "string", default: "" }, home: { type: "string" },
    cost: { type: "boolean", default: false }, video: { type: "boolean", default: false }, cards: { type: "boolean", default: true }, stats: { type: "boolean", default: false },
    open: { type: "boolean", default: false }, help: { type: "boolean", short: "h", default: false },
  }, allowNegative: true }).values;
} catch (error) { fail(`${error.message}\n\n${HELP}`); }
if (options.help) { console.log(HELP); process.exit(0); }

const today = new Date();
const year = options.year ? Number(options.year) : today.getFullYear() - (today.getMonth() === 0 ? 1 : 0);
if (!Number.isInteger(year)) fail(`--year 要写年份，比如 2026，收到的是「${options.year}」`);

const { collect } = await import("./collect.js");
const { buildReport } = await import("./report.js");
const data = options.home ? collect(path.resolve(options.home), {}) : collect(os.homedir());
for (const warning of data.warnings) console.error(`提醒：${warning}`);
const report = buildReport(data, { year, hidden: new Set(options.hide.split(/[,，]/).filter(Boolean)), note: options.note, by: options.by });
if (!report) {
  fail(`没找到 ${year} 年的使用记录。会读这些地方：magpie、cc-switch、Claude Code、Codex、Gemini CLI、OpenCode、DeepSeek Harness、Grok CLI、Kimi Code、WorkBuddy、ZCode、pi、omp。`);
}

if (options.stats) {
  console.log(JSON.stringify(report, null, 1));
  process.exit(0);
}

const { renderPage } = await import("./page.js");
const { repository } = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const out = path.resolve(options.out ?? `annual-keyboard-${year}`);
fs.mkdirSync(out, { recursive: true });
const page = path.join(out, `${year}年度键盘.html`);
fs.writeFileSync(page, renderPage(report, { link: repository ?? null }));
console.log(`报告：${page}`);

if (options.cards || options.video) {
  const { findBrowser, withPage } = await import("./chrome.js");
  const browser = findBrowser();
  if (!browser) console.log("没找到 Chrome 或 Edge，分享图没导出。打开报告拉到最底下，可以在网页里存。");
  else {
    // 沙箱里常常不许开浏览器。网页已经写好了，别因为这个让人以为全失败了。
    try { await withPage(browser, page, { width: 1200, height: 900 }, ({ evaluate }) => exportMedia(evaluate)); } catch (error) {
      console.error(`分享图没导出完：${error.message}\n报告是好的，打开它拉到最底下，可以在网页里存图、录短片。`);
      process.exitCode = 1;
    }
  }
}

if (options.open) {
  const [command, ...args] = { darwin: ["open"], win32: ["cmd", "/c", "start", ""] }[process.platform] ?? ["xdg-open"];
  spawn(command, [...args, page], { stdio: "ignore", detached: true }).unref();
}

async function exportMedia(evaluate) {
  await evaluate("annualKeyboard.ready");
  if (options.cards) {
    for (const [index, { id, name }] of (await evaluate("annualKeyboard.cards")).entries()) {
      const file = path.join(out, `${index + 1}-${name}.png`);
      fs.writeFileSync(file, Buffer.from(await evaluate(`annualKeyboard.card(${JSON.stringify(id)}, { cost: ${options.cost} })`), "base64"));
      console.log(`分享图：${file}`);
    }
  }
  if (options.video) await exportFilm(evaluate);
}

async function exportFilm(evaluate) {
  if (spawnSync("ffmpeg", ["-version"]).error) { console.log("没装 ffmpeg，短片没导出。打开报告拉到最底下，可以在网页里录。"); return; }
  const { fps, seconds } = await evaluate("annualKeyboard.film");
  const file = path.join(out, `${year}年度键盘.mp4`);
  const encoder = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", "-movflags", "+faststart", file], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((resolve, reject) => { encoder.on("error", reject); encoder.on("close", (code) => (code ? reject(new Error(`ffmpeg 退出码 ${code}`)) : resolve())); });
  for (let index = 0; index < fps * seconds; index += 1) {
    const frame = Buffer.from(await evaluate(`annualKeyboard.frame(${index / fps})`), "base64");
    if (!encoder.stdin.write(frame)) await new Promise((resolve) => { encoder.stdin.once("drain", resolve); });
  }
  encoder.stdin.end();
  await done;
  console.log(`短片：${file}`);
}
