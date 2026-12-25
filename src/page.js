import fs from "node:fs";

const read = (name) => fs.readFileSync(new URL(name, import.meta.url), "utf8");
const SCRIPTS = ["keyboard", "copy", "qr", "cards", "film", "main"];

/** 拼成一个自带字体和数据的 HTML 文件，双击就能看，不需要网络。 */
export function renderPage(report, { link = null } = {}) {
  const parts = {
    title: `${report.year} 年度键盘`,
    year: String(report.year),
    font: fs.readFileSync(new URL("../assets/zhuque.woff2", import.meta.url)).toString("base64"),
    style: read("web/style.css"),
    data: JSON.stringify({ report, link }).replaceAll("<", "\\u003c"),
    script: SCRIPTS.map((name) => read(`web/${name}.js`)).join("\n"),
  };
  return read("web/index.html").replace(/\{\{(\w+)\}\}/g, (_, name) => parts[name]);
}
