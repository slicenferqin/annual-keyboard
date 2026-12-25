import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const NEWLINE = 10;
const CHUNK = 1 << 22;

export function exists(file) {
  return fs.existsSync(file);
}

/** 递归列出文件；目录不存在时返回空表。 */
export function walk(dir, accept) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && accept(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

function splitLines(buffer, needles, onLine) {
  let start = 0;
  while (start < buffer.length) {
    let end = buffer.indexOf(NEWLINE, start);
    if (end < 0) end = buffer.length;
    const line = buffer.subarray(start, end);
    if (line.length > 1 && (!needles || needles.some((needle) => line.includes(needle)))) onLine(line);
    start = end + 1;
  }
}

/** 大文件按块读，避免把几百 MB 的会话一次装进内存。 */
function streamLines(file, needles, onLine) {
  const fd = fs.openSync(file, "r");
  try {
    let rest = Buffer.alloc(0);
    const chunk = Buffer.allocUnsafe(CHUNK);
    for (;;) {
      const size = fs.readSync(fd, chunk, 0, CHUNK, null);
      if (size === 0) break;
      const data = Buffer.concat([rest, chunk.subarray(0, size)]);
      const cut = data.lastIndexOf(NEWLINE);
      if (cut < 0) { rest = data; continue; }
      splitLines(data.subarray(0, cut), needles, onLine);
      rest = data.subarray(cut + 1);
    }
    splitLines(rest, needles, onLine);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * dsh 每次追加都写一个独立的压缩段，而 zstdDecompressSync 只解第一段，所以要一段段解到底。
 * 会话正在写时最后一段可能不完整：前面已经解出来的照用。
 */
function unzstd(buffer) {
  const parts = [];
  for (let offset = 0; offset < buffer.length;) {
    let frame;
    try { frame = zlib.zstdDecompressSync(buffer.subarray(offset), { info: true }); } catch (error) {
      if (parts.length === 0) throw error;
      break;
    }
    parts.push(frame.buffer);
    offset += frame.engine.bytesWritten;
  }
  return parts.length === 1 ? parts[0] : Buffer.concat(parts);
}

/**
 * 逐行解析 JSONL（支持 .gz / .zst / .zstd）。needles 是字节预筛，命中任意一个才解析。
 * 正在写入的文件最后一行可能只有半截，解析不了就跳过。
 */
export function eachJson(file, needles, onRow) {
  const marks = needles?.map((needle) => Buffer.from(needle));
  const parse = (line) => {
    let row;
    try { row = JSON.parse(line.toString("utf8")); } catch { return; }
    onRow(row);
  };
  if (file.endsWith(".gz")) splitLines(zlib.gunzipSync(fs.readFileSync(file)), marks, parse);
  else if (/\.zstd?$/.test(file)) splitLines(unzstd(fs.readFileSync(file)), marks, parse);
  else streamLines(file, marks, parse);
}

/** 只读打开 SQLite，用完即关。 */
export function withDb(file, run) {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(file, { readOnly: true });
  try { return run(db); } finally { db.close(); }
}
