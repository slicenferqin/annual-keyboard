// 年度键盘：键帽是你说得最多的词，磨损看次数，关灯后的背光是你用的模型。
// 网格只建一次，之后每帧只换镜头和按键深度，手机和没有显卡的环境也画得动。

const FACE = "Zhuque, FangSong, STFangsong, serif";
const BOARD_HALF = 3; // 键区半宽，单位是一个普通键的深度
const ROW = 1.06;
const RIM = 0.32;
const DESK_Y = -0.62;
const CAP = 0.62;
const EYE = 16; // 镜头离得远，透视才不夸张
const MOST_KEYS = 8;

// 背光颜色：模型家族 → 颜色。
const LIGHT = {
  claude: "#ff6a2b", gpt: "#17d492", gemini: "#3f7bff", deepseek: "#7a5cff", qwen: "#b44dff", grok: "#e8ecff", kimi: "#ff3d81",
  glm: "#22c7ff", minimax: "#ff4d4d", mistral: "#ffb01f", doubao: "#29e0d0", hunyuan: "#4fa8ff", mimo: "#ff8a3d", swe: "#c6f02f", other: "#8d93a8",
};
const rgbOf = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
const linear = (color) => color.map((value) => value ** 2.2);

/** 这个人的键盘上有哪些键：第一名占空格键，第二名起从左上往右下排，末位是蓝键。没说过几句话的，键帽就印模型家族。 */
function layKeys({ phrases, families }) {
  const spoken = phrases.length > 0;
  const ranked = spoken ? phrases : families.map(({ name, share }) => ({ word: name, count: Math.round(share * 100) })).filter(({ count }) => count > 0);
  const [bar, ...small] = ranked.slice(0, MOST_KEYS);
  const tail = small.pop();
  const wideOf = (word, base) => base + 0.4 * Math.min(6, word.length);
  const split = small.length > 3 ? Math.ceil(small.length / 2) : small.length;
  const rows = [small.slice(0, split), small.slice(split), [{ ...bar, role: "bar", wide: 4.6 }]].filter((row) => row.length);
  if (tail) rows.at(-1).push({ ...tail, role: "tail", wide: wideOf(tail.word, 0.6) });

  const most = bar.count;
  // 磨得最狠的也留一点笔画，还猜得出是什么字。
  const wearOf = (count) => 0.88 * (count / most) ** 0.6 * (spoken ? Math.min(1, most / 150) ** 0.4 : 0.5);
  const keys = rows.flatMap((row, line) => {
    const wants = row.map(({ word, wide }) => wide ?? wideOf(word, 1.2));
    const scale = (BOARD_HALF * 2) / wants.reduce((sum, want) => sum + want, 0);
    let left = -BOARD_HALF;
    return row.map(({ word, count, role = "small" }, index) => {
      const half = (wants[index] * scale) / 2;
      left += half * 2;
      return { word, count, role, label: spoken ? `${count} 次` : `${count}%`, x: left - half, z: (line - (rows.length - 1) / 2) * ROW, half, wear: wearOf(count) };
    });
  });
  return { spoken, keys, depth: (rows.length * ROW) / 2 };
}

/* ---------- 网格：一圈圈圆角矩形叠起来，再缝成面 ---------- */

const EDGE = 8;
const ARC = 6;
const AROUND = 4 * (EDGE + ARC);

function ringAt(halfX, halfZ, corner) {
  const round = Math.min(corner, halfX, halfZ);
  const [cx, cz] = [halfX - round, halfZ - round];
  const corners = [[cx, cz, 0], [-cx, cz, 1], [-cx, -cz, 2], [cx, -cz, 3]];
  return corners.flatMap(([x, z, turn], index) => {
    const arc = Array.from({ length: ARC + 1 }, (_, step) => {
      const angle = (turn + step / ARC) * (Math.PI / 2);
      return [x + round * Math.cos(angle), z + round * Math.sin(angle)];
    });
    const [nextX, nextZ, nextTurn] = corners[(index + 1) % 4];
    const to = [nextX + round * Math.cos((nextTurn * Math.PI) / 2), nextZ + round * Math.sin((nextTurn * Math.PI) / 2)];
    const from = arc.at(-1);
    const edge = Array.from({ length: EDGE - 1 }, (_, step) => [0, 1].map((axis) => from[axis] + ((to[axis] - from[axis]) * (step + 1)) / EDGE));
    return [...arc, ...edge];
  });
}

/** rings 每项是一圈 [x, y, z]，从外往里、从下往上。 */
function stitch(mesh, rings, part, [offsetX, offsetZ]) {
  const base = mesh.vertices.length / 10;
  const normals = rings.map((ring) => ring.map(() => [0, 0, 0]));
  const faces = [];
  for (let level = 0; level + 1 < rings.length; level += 1) {
    for (let step = 0; step < AROUND; step += 1) {
      const next = (step + 1) % AROUND;
      faces.push([[level, step], [level + 1, step], [level + 1, next]], [[level, step], [level + 1, next], [level, next]]);
    }
  }
  for (const face of faces) {
    const [a, b, c] = face.map(([level, step]) => rings[level][step]);
    const [u, v] = [b.map((value, axis) => value - a[axis]), c.map((value, axis) => value - a[axis])];
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const [level, step] of face) cross.forEach((value, axis) => { normals[level][step][axis] += value; });
    for (const [level, step] of face) mesh.indices.push(base + level * AROUND + step);
  }
  rings.forEach((ring, level) => ring.forEach(([x, y, z], step) => {
    const normal = normals[level][step];
    const size = Math.hypot(...normal) || 1;
    mesh.vertices.push(x + offsetX, y, z + offsetZ, ...normal.map((value) => value / size), x, y, z, part);
  }));
}

function capRings(half, role) {
  const [baseX, baseZ] = [half - 0.035, ROW / 2 - 0.045];
  const fillet = 0.085;
  const profile = [];
  const lean = (y) => (0.14 * y) / CAP;
  for (let step = 0; step <= 5; step += 1) { const y = ((CAP - fillet) * step) / 5; profile.push([lean(y), y, 1]); }
  for (let step = 1; step <= 6; step += 1) {
    const angle = (step / 6) * (Math.PI / 2);
    profile.push([lean(CAP - fillet) + fillet * (1 - Math.cos(angle)), CAP - fillet + fillet * Math.sin(angle), 1]);
  }
  const lip = profile.at(-1)[0];
  for (const shrink of [0.97, 0.9, 0.78, 0.6, 0.4, 0.2, 0.002]) profile.push([lip, CAP, shrink]);
  return profile.map(([inset, y, shrink]) => {
    const [halfX, halfZ] = [(baseX - inset) * shrink, (baseZ - inset) * shrink];
    const bend = Math.min(1, Math.max(0, y / CAP - 0.35) / 0.65) ** 2;
    return ringAt(halfX, halfZ, 0.13 * shrink).map(([x, z]) => {
      // 普通键中间凹下去托住手指，空格键反过来微微鼓起。
      const dish = role === "bar" ? 0.05 * (1 - (z / (baseZ - lip)) ** 2) : -0.06 * (1 - (x / (baseX - lip)) ** 2);
      return [x, y + bend * dish, z - 0.05 * (y / CAP)];
    });
  });
}

function caseRings(halfX, halfZ) {
  const profile = [[0.06, DESK_Y], [0.01, DESK_Y + 0.05], [0, DESK_Y + 0.12], [0, 0.02]];
  for (let step = 1; step <= 5; step += 1) { const angle = (step / 5) * (Math.PI / 2); profile.push([0.1 * (1 - Math.cos(angle)), 0.02 + 0.1 * Math.sin(angle)]); }
  profile.push([0.2, 0.12], [0.24, 0.1], [0.26, 0.04], [0.27, -0.06], [0.3, -0.08]);
  const rings = profile.map(([inset, y]) => ringAt(halfX - inset, halfZ - inset, Math.max(0.05, 0.34 - inset)).map(([x, z]) => [x, y, z]));
  rings.push(ringAt(0.01, 0.01, 0.005).map(([x, z]) => [x, -0.08, z]));
  return rings;
}

function buildMesh({ keys, depth }) {
  const mesh = { vertices: [], indices: [] };
  keys.forEach((key, index) => stitch(mesh, capRings(key.half, key.role), index, [key.x, key.z]));
  stitch(mesh, caseRings(BOARD_HALF + RIM, depth + RIM), -1, [0, 0]);
  const solid = mesh.indices.length;
  const corner = mesh.vertices.length / 10;
  for (const [x, z] of [[-90, -90], [-90, 90], [90, 90], [90, -90]]) mesh.vertices.push(x, DESK_Y, z, 0, 1, 0, x, 0, z, -2);
  mesh.indices.push(corner, corner + 1, corner + 2, corner, corner + 2, corner + 3);
  return { ...mesh, solid };
}

/* ---------- 着色器 ---------- */

const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aAt; layout(location = 1) in vec3 aNormal; layout(location = 2) in vec4 aLocal;
uniform mat4 uView; uniform float uPress[${MOST_KEYS}];
out vec3 vAt; out vec3 vNormal; out vec3 vLocal; flat out int vPart;
void main() {
  vPart = int(aLocal.w);
  vAt = aAt; vNormal = aNormal; vLocal = aLocal.xyz;
  if (vPart >= 0) vAt.y -= uPress[vPart];
  gl_Position = uView * vec4(vAt, 1.);
}`;

const DEPTH_ONLY = `#version 300 es
void main() {}`;

const FRAGMENT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
in vec3 vAt; in vec3 vNormal; in vec3 vLocal; flat in int vPart;
uniform mat4 uSunView; uniform vec3 uEye, uSun, uDesk; uniform vec2 uCase;
uniform sampler2DShadow uShade; uniform sampler2D uPrint;
uniform vec4 uKey[${MOST_KEYS}]; // 磨损，颜色号，键面字宽，正面字宽
uniform vec4 uBand[6]; uniform int uBands; // 背光：颜色，到哪里为止
uniform vec4 uRipple; uniform float uLamp, uTime;
out vec4 color;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a*noise(p); p = mat2(1.6, 1.2, -1.2, 1.6)*p; a *= .5; } return s; }

float sunlight(vec3 n, float soft) {
  vec3 c = (uSunView * vec4(vAt + n*.025, 1.)).xyz * .5 + .5;
  if (any(lessThan(c.xy, vec2(.01))) || any(greaterThan(c.xy, vec2(.99)))) return 1.;
  float s = 0.;
  for (int i = 0; i < 24; i++) { float a = float(i)*2.39996, r = sqrt((float(i) + .5)/24.)*soft; s += texture(uShade, vec3(c.xy + r*vec2(cos(a), sin(a)), c.z - .002)); }
  return s / 24.;
}
vec3 glow(vec2 p, float blur) {
  float u = p.x/${(BOARD_HALF * 2).toFixed(1)} + .5;
  vec3 c = uBand[0].rgb;
  for (int i = 1; i < uBands; i++) c = mix(c, uBand[i].rgb, smoothstep(-blur, blur, u - uBand[i - 1].w));
  float ring = length(p - uRipple.xy) - uRipple.z*5.5;
  return c * (.86 + .14*sin(p.x*1.5 + p.y*.9 - uTime*2.) + 2.2*uRipple.w*exp(-ring*ring*4.));
}
// 先采样再裁：放在分支里采样，边界上会挑错精度，露出一圈虚线。
float printed(vec2 corner, vec2 size, vec2 at) { float ink = texture(uPrint, (corner + (at + .5)*size)/2560.).r; return ink * step(max(abs(at.x), abs(at.y)), .49); }

void main() {
  vec3 n = normalize(vNormal), v = normalize(uEye - vAt), h = normalize(uSun + v), lit;
  float dark = 1. - uLamp;
  if (vPart == -2) {
    float d = max(0., length(max(abs(vAt.xz) - uCase + .34, 0.)) - .34);
    vec3 day = uDesk * (1. - .52*(1. - sunlight(n, .011))) * (1. - .38*exp(-d*5.));
    vec3 night = vec3(.0033, .0033, .0062) + glow(clamp(vAt.xz, -uCase, uCase), .05 + d*.14) * (.2*exp(-d*.85) + .3*exp(-d*4.));
    lit = mix(night, day, uLamp);
  } else {
    float shade = sunlight(n, .0045), facing = max(0., dot(n, uSun));
    vec3 base = vec3(.012, .0125, .015), shine = vec3(0.);
    float gloss = .07, sharp = 34., open = 1.;
    if (vPart == -1) {
      bool inside = all(lessThan(abs(vAt.xz), uCase - .235)) && vAt.y < .1;
      open = inside ? .3 : smoothstep(${DESK_Y.toFixed(2)} - .1, .1, vAt.y)*.7 + .3;
      if (inside) { base *= .5; gloss = 0.; shine = glow(vAt.xz, .045)*1.25; }
      else shine = glow(vAt.xz, .045)*.03*smoothstep(.0, .12, vAt.y);
    } else {
      vec4 key = uKey[vPart];
      vec3 cap = key.y < .5 ? vec3(.8, .81, .785) : key.y < 1.5 ? vec3(.74, .035, .012) : vec3(.013, .06, .66);
      vec3 ink = key.y < .5 ? vec3(.008, .009, .013) : vec3(.95, .9, .82);
      float top = smoothstep(.72, .93, n.y), front = smoothstep(.55, .8, n.z);
      vec2 cell = vec2(vPart % 2, vPart / 2) * vec2(1024., 512.);
      float word = printed(cell, vec2(1024., 512.), vec2(vLocal.x, (vLocal.z + .05)*2.)/key.z) * top;
      float times = printed(vec2(2048., float(vPart)*256.), vec2(512., 256.), vec2(vLocal.x, (.33 - vLocal.y)*2.)/key.w) * front;
      // 手指总落在中间：那里的字先一块块掉，塑料也磨得发亮。
      vec2 finger = vLocal.xz / vec2(key.y > .5 && key.y < 1.5 ? .95 : .72, .42);
      float rub = key.x * exp(-dot(finger, finger)*.55);
      float left = smoothstep(0., .14, fbm(vLocal.xz*vec2(5., 9.) + float(vPart)*7.)*.75 + fbm(vLocal.xz*26. + 3.)*.4 - rub*.74);
      word *= left;
      float grain = (hash(floor(vLocal.xz*130.)) - .5) * .05 * (1. - rub) * top;
      base = mix(cap*(1. - .13*rub*top + grain), ink, max(word, times)*.95);
      gloss = .035 + .3*rub*top; sharp = mix(14., 80., rub*top);
      open = mix(smoothstep(-.12, .5, vLocal.y)*.9 + .1, 1., top);
      vec3 under = glow(vAt.xz, .045);
      shine = under * (exp(-max(0., vLocal.y)*5.5)*.95*(1. - top) + word*1.9 + times*.5) + word*vec3(.12);
    }
    vec3 sky = mix(vec3(.3, .31, .34), vec3(.44, .47, .53), n.y*.5 + .5) * open;
    vec3 bounce = uDesk * .3 * max(0., .45 - n.y*.55) * open;
    vec3 day = base * (vec3(.82, .785, .73)*facing*shade + sky + bounce) + gloss*pow(max(0., dot(n, h)), sharp)*(.2 + .8*shade);
    float rim = pow(1. - max(0., dot(n, v)), 4.);
    vec3 night = base*vec3(.018, .02, .03)*open + rim*.006 + shine;
    lit = mix(night, day, uLamp) + shine*dark*uLamp;
  }
  color = vec4(pow(clamp(lit, 0., 1.), vec3(1./2.2)), 1.);
}`;

function link(gl, fragment) {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return { program, at: (name) => gl.getUniformLocation(program, name) };
}

/* ---------- 镜头：x、y 是焦点落在画面哪里（0 到 1），size 是键盘半宽占画面短边多少 ---------- */

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (from, direction, reach) => from.map((value, axis) => value + direction[axis] * reach);

function cameraOf({ x, y, size, yaw, pitch, roll = 0, focus = [0, 0] }, width, height) {
  const [sinYaw, cosYaw, sinPitch, cosPitch] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  const back = [sinYaw * cosPitch, sinPitch, cosYaw * cosPitch];
  const [flatRight, flatUp] = [[cosYaw, 0, -sinYaw], [-sinYaw * sinPitch, cosPitch, -cosYaw * sinPitch]];
  const right = flatRight.map((value, axis) => value * Math.cos(roll) + flatUp[axis] * Math.sin(roll));
  const up = flatUp.map((value, axis) => value * Math.cos(roll) - flatRight[axis] * Math.sin(roll));
  const eye = along([focus[0], 0.3, focus[1]], back, EYE);
  const zoom = (size * Math.min(width, height) * EYE) / (BOARD_HALF + RIM);
  const [centerX, centerY] = [x * width, y * height];
  return {
    eye, right, up, back, zoom, yaw, width, height, centerX, centerY,
    project(point) {
      const ray = point.map((value, axis) => value - eye[axis]);
      const far = -dot(ray, back);
      return [centerX + (zoom * dot(ray, right)) / far, centerY - (zoom * dot(ray, up)) / far];
    },
  };
}

function matrixOf({ eye, right, up, back, zoom, width, height, centerX, centerY }) {
  const [near, far] = [3, 160];
  const ahead = back.map((value) => -value);
  const rows = [
    right.map((value, axis) => ((2 * zoom) / width) * value + ((2 * centerX) / width - 1) * ahead[axis]),
    up.map((value, axis) => ((2 * zoom) / height) * value + (1 - (2 * centerY) / height) * ahead[axis]),
    ahead.map((value) => ((far + near) / (far - near)) * value), ahead,
  ];
  const tail = rows.map((row, index) => -dot(row, eye) - (index === 2 ? (2 * far * near) / (far - near) : 0));
  return [0, 1, 2].flatMap((axis) => rows.map((row) => row[axis])).concat(tail);
}

/* ---------- 对外：画、让位、点到了哪个键 ---------- */

function createKeyboard(canvas, report) {
  const layout = layKeys(report);
  const { keys, depth } = layout;
  const bands = bandsOf(report.families);
  const outer = [BOARD_HALF + RIM, depth + RIM];
  const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [DESK_Y, CAP].map((y) => [x * outer[0], y, z * outer[1]])));

  /** 某个键的位置，给镜头当焦点。 */
  const spot = (role) => { const key = keys.find((one) => one.role === role); return key ? [key.x, key.z] : [0, 0]; };

  /**
   * 键盘往 toward（right、up、down）挪多少像素，才不压 boxes 里的字。boxes 每项是 [左, 上, 右, 下]。
   * 负数表示还能往字那边靠多少。
   */
  function clearance(boxes, toward, view, width, height) {
    const camera = cameraOf(view, width, height);
    const points = corners.map(camera.project);
    const axis = toward === "right" ? 1 : 0;
    let shift = -Infinity;
    for (const [left, top, right, bottom] of boxes) {
      const [from, to] = axis ? [top, bottom] : [left, right];
      for (const a of points) for (const b of points) {
        // 连线落在字这一条带子里的部分，两头就是最突出的地方。
        const run = b[axis] - a[axis];
        const cuts = run ? [(from - a[axis]) / run, (to - a[axis]) / run].map((cut) => Math.min(1, Math.max(0, cut))) : [0];
        for (const cut of cuts) {
          const spotOn = a[axis] + run * cut;
          if (spotOn < from - 0.5 || spotOn > to + 0.5) continue;
          const other = a[1 - axis] + (b[1 - axis] - a[1 - axis]) * cut;
          shift = Math.max(shift, toward === "right" ? right - other : toward === "up" ? other - top : bottom - other);
        }
      }
    }
    return shift;
  }

  function pick(view, x, y, width, height) {
    const { eye, right, up, back, zoom, centerX, centerY } = cameraOf(view, width, height);
    const ray = [0, 1, 2].map((axis) => (right[axis] * (x - centerX) - up[axis] * (y - centerY)) / zoom - back[axis]);
    // 从键面往下一层层找，点在键帽侧面也算；先碰到的就是挡在前面的那个。
    for (let level = CAP - 0.05; level > 0; level -= 0.06) {
      const [atX, , atZ] = along(eye, ray, (level - eye[1]) / ray[1]);
      const hit = keys.findIndex((key) => Math.abs(atX - key.x) < key.half - 0.08 && Math.abs(atZ - key.z) < ROW / 2 - 0.06);
      if (hit >= 0) return hit;
    }
    return -1;
  }

  const shared = { keys, spoken: layout.spoken, spot, clearance, pick };
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  if (!gl) return { ...shared, letter() {}, render: (view) => paintFlat(canvas, keys, corners, bands, view) };

  const mesh = buildMesh(layout);
  const scene = link(gl, FRAGMENT);
  const shadow = link(gl, DEPTH_ONLY);
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.indices), gl.STATIC_DRAW);
  [[0, 3, 0], [1, 3, 12], [2, 4, 24]].forEach(([slot, size, offset]) => { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 40, offset); });

  const SHADE = 2048;
  gl.activeTexture(gl.TEXTURE0);
  const shadeMap = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadeMap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADE, SHADE);
  for (const [key, value] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
  const shadeFrame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadeFrame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadeMap, 0);
  gl.drawBuffers([gl.NONE]);
  gl.enable(gl.DEPTH_TEST);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());

  gl.useProgram(scene.program);
  gl.uniform1i(scene.at("uShade"), 0);
  gl.uniform1i(scene.at("uPrint"), 1);
  gl.uniform2f(scene.at("uCase"), ...outer);
  gl.uniform4fv(scene.at("uBand"), bands.flatMap(({ color, end }) => [...linear(rgbOf(color)), end]));
  gl.uniform1i(scene.at("uBands"), bands.length);
  let widths = keys.map(() => [1, 1]);

  /** 把字印到键帽上。字体加载好以后再调。 */
  function letter() {
    const sheet = document.createElement("canvas");
    sheet.width = 2560;
    sheet.height = 2560;
    const pen = sheet.getContext("2d");
    pen.fillRect(0, 0, 2560, 2560);
    Object.assign(pen, { fillStyle: "#fff", strokeStyle: "#fff", textAlign: "center", lineJoin: "round" });
    const print = (words, x, y, size) => { pen.font = `${size}px ${FACE}`; pen.lineWidth = size * 0.03; pen.fillText(words, x, y + size * 0.36); pen.strokeText(words, x, y + size * 0.36); };
    widths = keys.map(({ word, label, half, role }, index) => {
      pen.font = `100px ${FACE}`;
      const ems = pen.measureText(word).width / 100;
      const world = Math.min(role === "bar" ? 0.6 : 0.52, ((half - 0.2) * 2 - 0.12) / ems);
      const size = Math.min(380, 960 / ems);
      print(word, (index % 2) * 1024 + 512, (index >> 1) * 512 + 256, size);
      print(label, 2048 + 256, index * 256 + 128, 130);
      return [(1024 * world) / size, (512 * 0.23) / 130];
    });
    gl.activeTexture(gl.TEXTURE1);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, sheet);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const sharper = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharper) gl.texParameteri(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }

  /** view 除了镜头，还有 desk 桌面颜色、lamp 灯、press 每个键按下多少、used 磨损进度、ripple 光波、time。 */
  function render(view) {
    const { width, height } = canvas;
    const camera = cameraOf(view, width, height);
    // 光总从画面左上方来，键盘怎么转都一样。
    const toward = [Math.sin(view.yaw), 0, Math.cos(view.yaw)];
    const raw = [0, 1, 2].map((axis) => -0.62 * [toward[2], 0, -toward[0]][axis] + (axis === 1 ? 1 : 0) + 0.16 * toward[axis]);
    const sun = raw.map((value) => value / Math.hypot(...raw));
    const side = [sun[1], -sun[0], 0].map((value) => value / Math.hypot(sun[0], sun[1]));
    const over = [sun[1] * side[2] - sun[2] * side[1], sun[2] * side[0] - sun[0] * side[2], sun[0] * side[1] - sun[1] * side[0]];
    const sunView = [0, 1, 2].flatMap((axis) => [side[axis] / 5.6, over[axis] / 5.6, -sun[axis] / 8, 0]).concat([0, 0, 0, 1]);
    const press = new Float32Array(MOST_KEYS).map((_, index) => (view.press?.[index] ?? 0) * 0.27);

    gl.useProgram(shadow.program);
    gl.uniformMatrix4fv(shadow.at("uView"), false, sunView);
    gl.uniform1fv(shadow.at("uPress"), press);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadeFrame);
    gl.viewport(0, 0, SHADE, SHADE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, mesh.solid, gl.UNSIGNED_INT, 0);

    gl.useProgram(scene.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.uniformMatrix4fv(scene.at("uView"), false, matrixOf(camera));
    gl.uniformMatrix4fv(scene.at("uSunView"), false, sunView);
    gl.uniform1fv(scene.at("uPress"), press);
    gl.uniform3f(scene.at("uEye"), ...camera.eye);
    gl.uniform3f(scene.at("uSun"), ...sun);
    gl.uniform3f(scene.at("uDesk"), ...linear(view.desk));
    gl.uniform4f(scene.at("uRipple"), ...(view.ripple ?? [0, 0, 0, 0]));
    gl.uniform1f(scene.at("uLamp"), view.lamp ?? 1);
    gl.uniform1f(scene.at("uTime"), view.time ?? 0);
    gl.uniform4fv(scene.at("uKey"), keys.flatMap(({ wear, role }, index) => [wear * (view.used ?? 1), { small: 0, bar: 1, tail: 2 }[role], ...widths[index]]));
    gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
  }
  return { ...shared, letter, render };
}

/** 背光从左到右按模型家族的占比分段。 */
function bandsOf(families) {
  const shown = families.filter(({ share }, index) => index === 0 || share >= 0.03).slice(0, 6);
  const all = shown.reduce((sum, { share }) => sum + share, 0) || 1;
  let end = 0;
  return shown.map(({ id, share }) => ({ color: LIGHT[id] ?? LIGHT.other, end: (end += share / all) }));
}

/** 没有 WebGL2 的老浏览器：同一个镜头，用平面多边形画，没有阴影和磨痕。 */
function paintFlat(canvas, keys, corners, bands, view) {
  const pen = canvas.getContext("2d");
  const { width, height } = canvas;
  const { project } = cameraOf(view, width, height);
  const night = (view.lamp ?? 1) < 0.5;
  const fill = (points, color) => { pen.fillStyle = color; pen.beginPath(); points.forEach(([x, y], index) => (index ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.closePath(); pen.fill(); };
  const box = (x, z, halfX, halfZ, y) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([atX, atZ]) => project([x + atX * halfX, y, z + atZ * halfZ]));
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.fillStyle = night ? "#0b0b10" : `rgb(${view.desk.map((value) => Math.round(value * 255)).join(" ")})`;
  pen.fillRect(0, 0, width, height);
  const [, , halfZ] = corners.at(-1);
  for (let step = 0; step <= 40; step += 1) fill(box(0, 0, BOARD_HALF + RIM, halfZ, DESK_Y + (step / 40) * (0.1 - DESK_Y)), step === 40 ? "#1b1b20" : "#121216");
  // 离镜头远的先画。
  const sorted = keys.map((key, index) => ({ ...key, down: (view.press?.[index] ?? 0) * 0.27 })).sort((left, right) => project([left.x, 0, left.z])[1] - project([right.x, 0, right.z])[1]);
  for (const { word, x, z, half, wear, role, down } of sorted) {
    const cap = { small: ["#e6e7e3", "#a9aba6"], bar: ["#e0301a", "#9c1c0c"], tail: ["#2446d8", "#142a8c"] }[role];
    const band = bands.find(({ end }) => x / (BOARD_HALF * 2) + 0.5 <= end) ?? bands.at(-1);
    for (let step = 0; step <= 12; step += 1) fill(box(x, z, half - 0.04 - step * 0.011, ROW / 2 - 0.05 - step * 0.011, (step / 12) * CAP - down), night ? (step ? "#17171d" : band.color) : step === 12 ? cap[0] : cap[1]);
    const [origin, right, front] = [[x, z], [x + 1, z], [x, z + 1]].map(([atX, atZ]) => project([atX, CAP - down, atZ]));
    pen.setTransform((right[0] - origin[0]) / 100, (right[1] - origin[1]) / 100, (front[0] - origin[0]) / 100, (front[1] - origin[1]) / 100, ...origin);
    pen.font = `50px ${FACE}`;
    pen.textAlign = "center";
    const size = Math.min(1, ((half - 0.2) * 190) / pen.measureText(word).width);
    pen.scale(size, size);
    pen.globalAlpha = 1 - 0.7 * wear * (view.used ?? 1);
    pen.fillStyle = night ? band.color : role === "small" ? "#17181a" : "#fff6ea";
    pen.fillText(word, 0, 18);
    pen.globalAlpha = 1;
    pen.setTransform(1, 0, 0, 1, 0, 0);
  }
}
