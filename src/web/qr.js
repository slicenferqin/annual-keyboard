// 二维码：字节模式、M 级纠错、版本 1 到 6，装得下 106 字节，放仓库地址够了。

// 每个版本：每块几个纠错码字、分几块、每块几个数据码字。
const QR_BLOCKS = [[10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]];
const QR_MASKS = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => ((x / 3 | 0) + (y / 2 | 0)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

/** 返回一行行的 0 和 1，1 是黑格，不含四周的留白。 */
function qrOf(words) {
  const bytes = new TextEncoder().encode(words);
  const version = QR_BLOCKS.findIndex(([, blocks, each]) => blocks * each - 2 >= bytes.length) + 1;
  if (!version) throw new Error(`二维码装不下这么长的地址：${words}`);
  const size = 17 + version * 4;
  const stream = qrCodewords(bytes, QR_BLOCKS[version - 1]);

  const grid = Array.from({ length: size }, () => new Uint8Array(size));
  const fixed = Array.from({ length: size }, () => new Uint8Array(size));
  const put = (x, y, dark) => { if (grid[y]?.[x] === undefined) return; grid[y][x] = dark ? 1 : 0; fixed[y][x] = 1; };
  const rings = (centerX, centerY, reach, light) => {
    for (let y = -reach; y <= reach; y += 1) for (let x = -reach; x <= reach; x += 1) put(centerX + x, centerY + y, !light.includes(Math.max(Math.abs(x), Math.abs(y))));
  };
  for (let index = 0; index < size; index += 1) { put(6, index, index % 2 === 0); put(index, 6, index % 2 === 0); }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) rings(x, y, 4, [2, 4]);
  if (version > 1) rings(size - 7, size - 7, 2, [1]);
  const sign = (mask) => {
    let rest = mask;
    for (let index = 0; index < 10; index += 1) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const bits = ((mask << 10) | rest) ^ 0x5412;
    for (let index = 0; index < 15; index += 1) {
      const dark = (bits >> index) & 1;
      if (index < 8) { put(8, index < 6 ? index : index + 1, dark); put(size - 1 - index, 8, dark); }
      else { put(index === 8 ? 7 : 14 - index, 8, dark); put(8, size - 15 + index, dark); }
    }
    put(8, size - 8, true);
  };
  sign(0);

  // 从右下角开始，两列一组，上上下下地填。
  let at = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const y = (right + 1) & 2 ? step : size - 1 - step;
      for (const x of [right, right - 1]) if (!fixed[y][x]) { grid[y][x] = (stream[at >> 3] >> (7 - (at & 7))) & 1; at += 1; }
    }
  }

  // 八种花纹里挑最不容易认错的。
  const plain = grid.map((row) => row.slice());
  const made = QR_MASKS.map((flips, mask) => {
    sign(mask);
    return grid.map((row, y) => row.map((_, x) => (fixed[y][x] ? grid[y][x] : plain[y][x] ^ flips(x, y))));
  });
  return made.sort((left, right) => qrPenalty(left) - qrPenalty(right))[0];
}

function qrCodewords(bytes, [check, blocks, each]) {
  const data = [0x40 | (bytes.length >> 4)];
  let carry = bytes.length & 15;
  for (const byte of bytes) { data.push((carry << 4) | (byte >> 4)); carry = byte & 15; }
  data.push(carry << 4);
  for (let pad = 0xec; data.length < blocks * each; pad ^= 0xec ^ 0x11) data.push(pad);

  const times = (left, right) => {
    let product = 0;
    for (let bit = 7; bit >= 0; bit -= 1) product = (product << 1) ^ ((product >> 7) * 0x11d) ^ (((right >> bit) & 1) * left);
    return product;
  };
  // 纠错多项式，最高次的 1 省略不写。
  const divisor = [...new Array(check - 1).fill(0), 1];
  for (let index = 0, root = 1; index < check; index += 1, root = times(root, 2)) {
    for (let term = 0; term < check; term += 1) divisor[term] = times(divisor[term], root) ^ (divisor[term + 1] ?? 0);
  }
  const parts = Array.from({ length: blocks }, (_, index) => data.slice(index * each, (index + 1) * each));
  const checks = parts.map((part) => part.reduce((rest, byte) => {
    const factor = byte ^ rest[0];
    return divisor.map((term, index) => (rest[index + 1] ?? 0) ^ times(term, factor));
  }, new Array(check).fill(0)));
  // 各块轮流取一个，污损一片时不会毁掉同一块。末尾多一个 0，补齐剩下的几格。
  const weave = (rows) => rows[0].flatMap((_, index) => rows.map((row) => row[index]));
  return [...weave(parts), ...weave(checks), 0];
}

/** 长条、大色块、像定位角的花纹、黑白不匀，都扣分。 */
function qrPenalty(grid) {
  const lines = [...grid.map((row) => row.join("")), ...grid.map((_, x) => grid.map((row) => row[x]).join(""))];
  let score = 0;
  for (const line of lines) {
    for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) score += run.length - 2;
    score += 40 * [...line.matchAll(/(?=10111010000|00001011101)/g)].length;
  }
  for (let y = 1; y < grid.length; y += 1) for (let x = 1; x < grid.length; x += 1) if (grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x - 1]) score += 3;
  const dark = grid.flatMap((row) => [...row]).reduce((sum, one) => sum + one, 0) / grid.length ** 2;
  return score + 10 * Math.floor(Math.abs(dark - 0.5) * 20);
}
