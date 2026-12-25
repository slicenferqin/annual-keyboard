import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const local = process.env.LOCALAPPDATA ?? "";
const CANDIDATES = {
  darwin: ["Google Chrome", "Microsoft Edge", "Chromium", "Brave Browser", "Arc"].flatMap((name) => ["/Applications", path.join(os.homedir(), "Applications")].map((root) => `${root}/${name}.app/Contents/MacOS/${name}`)),
  win32: [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], local].filter(Boolean).flatMap((root) => [path.join(root, "Google/Chrome/Application/chrome.exe"), path.join(root, "Microsoft/Edge/Application/msedge.exe")]),
  linux: (process.env.PATH ?? "").split(":").flatMap((dir) => ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"].map((name) => path.join(dir, name))),
};

export function findBrowser() {
  return [process.env.CHROME_PATH, ...(CANDIDATES[process.platform] ?? [])].find((file) => file && fs.existsSync(file)) ?? null;
}

/**
 * 在后台浏览器里打开本地网页，把 evaluate(表达式) 交给 use。用独立的临时资料目录，碰不到用户自己的浏览器数据。
 * 只用 Node 自带的 WebSocket 走调试协议，不需要装 puppeteer。
 */
export async function withPage(browser, file, { width, height }, use) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "annual-keyboard-chrome-"));
  const child = spawn(browser, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    // 只打开自己刚生成的本地网页。agent 的沙箱和容器里，浏览器自带的沙箱套不进去，开着就起不来。
    "--no-sandbox", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--enable-unsafe-swiftshader",
    // 说了不联网：浏览器自己也不许去下组件、查更新、报数据。解析不了任何域名，漏掉的开关也连不出去。
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "--disable-domain-reliability", "--no-pings", "--host-resolver-rules=MAP * ~NOTFOUND", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  try {
    const endpoint = await new Promise((resolve, reject) => {
      let log = "";
      const timer = setTimeout(() => reject(new Error("浏览器 20 秒没启动起来")), 20_000);
      const fail = (error) => { clearTimeout(timer); reject(error); };
      child.on("error", fail);
      child.on("exit", (code, signal) => fail(new Error(`浏览器自己退出了（${code ?? signal}）`)));
      child.stderr.on("data", (chunk) => {
        log += chunk;
        const found = log.match(/ws:\/\/\S+/);
        if (found) { clearTimeout(timer); resolve(found[0]); }
      });
    });
    const socket = new WebSocket(endpoint);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error("连不上后台浏览器")); });
    // 浏览器中途没了，等着的回复永远不会来，要主动报错。
    const broken = new Promise((_, reject) => { socket.onclose = () => reject(new Error("后台浏览器中途退出了")); });
    broken.catch(() => {});
    const waiting = new Map();
    const listeners = new Map();
    let serial = 0;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (!message.id) { listeners.get(message.method)?.(message.params); return; }
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    };
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      serial += 1;
      waiting.set(serial, { resolve, reject });
      socket.send(JSON.stringify({ id: serial, method, params, sessionId }));
    });
    const work = async () => {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      const page = (method, params) => send(method, params, sessionId);
      const crashed = new Promise((_, reject) => { listeners.set("Inspector.targetCrashed", () => reject(new Error("后台浏览器的页面崩溃了"))); });
      await page("Inspector.enable");
      await page("Page.enable");
      const loaded = new Promise((resolve) => { listeners.set("Page.loadEventFired", resolve); });
      await page("Page.navigate", { url: pathToFileURL(file).href });
      await Promise.race([loaded, crashed]);
      const evaluate = async (expression) => {
        const { result, exceptionDetails } = await Promise.race([page("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }), crashed]);
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      };
      return use({ evaluate, page });
    };
    return await Promise.race([work(), broken]);
  } finally {
    // 没启动成或者已经退出的，不会再有下一次 exit，不能等。
    if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) {
      const gone = new Promise((resolve) => { child.once("exit", resolve); });
      child.kill();
      await gone;
    }
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
