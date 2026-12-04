// Checks the BigInt renderer (src/render.ts) on the computer against a plain renderer that visits every pixel.
//
// Usage: node tools/field.ts check [frames=2000]   random and worst-case hills and pools, with the lamp lit to every
//                                                  step: every level must be equal, and the colours must fade as
//                                                  they should.
//                                                  Also prints how far the levels are from exact Gaussians with no
//                                                  rounding.
//        node tools/field.ts png out.png            a few scenes, with the LED look.
//        node tools/field.ts time [frames=2000]     milliseconds per frame here, to compare versions; the bar is slower.
//        node tools/field.ts lamp out.png [frames=12] [seconds between=0.5] [seconds before=40] [bg] [fg]
//                                                   the lamp itself: physics and renderer, as plain pixels, one frame
//                                                   under the other. The heater goes off for the last third.
import { writeFileSync } from "node:fs";
import { BLOBS, H, POOLS, POOL_FROM, POOL_STEP, W, controls, spawn, step } from "../src/lava.ts";
import { SPEC, imageText, render, setup } from "../src/render.ts";
import { led, png } from "./led.mjs";

const { SIZES, TALL_SIZES, SIGMA_MIN, SIGMA_RATIO, REACH, X_PEAK, Y_PEAK, X_PHASES, WEIGHT, HEATS, BIAS, LEVEL, EDGE, ROOM, POOL_SIGMA, POOL_RY, COLD_LEVEL, STEPS, DIGITS } = SPEC;

/** The hottest wax, and wax half as hot. */
const HOT = HEATS - 1;
const WARM = HOT >> 1;

/** Sigmas from the centre of a hill to the outline. */
const reach = (heat: number) => Math.sqrt(2 * Math.log((X_PEAK * Y_PEAK * (WEIGHT + heat)) / EDGE));
const sigmaOf = (size: number) => SIGMA_MIN * SIGMA_RATIO ** size;
const top = sigmaOf(SIZES - 1);
const tallest = sigmaOf(TALL_SIZES - 1);
/** The size the renderer has for a sigma, from its eighths. */
const sizeFor = (eighths: number) => {
  const i = Math.round(Math.log(Math.max(Math.min(eighths, Math.floor(top * 8)), 1) / 8 / SIGMA_MIN) / Math.log(SIGMA_RATIO));
  return Math.min(Math.max(i, 0), SIZES - 1);
};
/** The size the renderer draws a radius with. */
const sizeOf = (r: number, heat: number) => sizeFor(Math.floor((r * 8) / reach(heat)));
/** The level of a field in row y, with the lamp lit to `step`. */
const level = (v: number, y: number, step: number) =>
  Math.max(Math.min(Math.floor((v + BIAS) / LEVEL), 31), SPEC.litLevel(y, step));

/** The most weight on one lane of three pixels, when a bump puts all its weight on every lane that its hill reaches. */
function load(list: number[][]): number {
  const lanes = new Array<number>(W / 3).fill(0);
  for (const [bx, , rx, , heat] of list) {
    const reach = Math.ceil((Math.ceil(REACH * sigmaOf(sizeOf(rx, heat))) + 2) / 3);
    const lane = Math.floor(Math.min(Math.max(Math.trunc(bx * X_PHASES - 1.5), 0), W * X_PHASES - 1) / X_PHASES / 3);
    for (let i = Math.max(lane - reach, 0); i <= Math.min(lane + reach + 1, lanes.length - 1); i++) lanes[i] += WEIGHT + heat;
  }
  return Math.max(...lanes);
}

/**
 * The bumps the renderer draws. When a lane has more weight than the room, no bump is hotter than fits. When even
 * cold bumps do not fit, those on the screen are drawn in order while there is room for their weight.
 */
function drawn(bumps: number[], count: number): number[][] {
  const all = Array.from({ length: count }, (_, i) => bumps.slice(i * 5, i * 5 + 5));
  const capped = (cap: number) => all.map((b) => [b[0], b[1], b[2], b[3], Math.min(b[4], cap)]);
  let cap = HOT;
  while (cap > 0 && load(capped(cap)) > ROOM) cap--;
  const list = capped(cap);
  const out: number[][] = [];
  let room = load(list) > ROOM ? ROOM : Infinity;
  for (const [bx, by, rx, ry, heat] of list) {
    const iy = Math.floor(by - 0.5) + (Math.round((by - 0.5 - Math.floor(by - 0.5)) * (WEIGHT + heat)) === WEIGHT + heat ? 1 : 0);
    const rows = Math.ceil(REACH * sigmaOf(Math.min(sizeOf(ry, heat), TALL_SIZES - 1)));
    if (iy - rows >= H || iy + 1 + rows < 0) continue;
    room -= WEIGHT + heat;
    if (room < 0) break;
    out.push([bx, by, rx, ry, heat]);
  }
  return out;
}

/**
 * The pool, with the same rounding as the renderer: after the bumps come the rows of wax and the heat of each cell.
 * A cell is a hill with its centre one row under the screen, between two sizes: a mix of the two.
 */
function pool(v: number[][], bumps: number[], count: number): void {
  for (let cell = 0; cell < POOLS; cell++) {
    const rows = bumps[count * 5 + cell * 2];
    const heat = bumps[count * 5 + cell * 2 + 1];
    if (!(rows > 0)) continue;
    const weight = WEIGHT + heat;
    const size = (rows + POOL_RY) * (8 / reach(heat));
    let tall = sizeFor(Math.floor(size));
    if (tall > 0 && sigmaOf(tall) * 8 > size) tall--;
    tall = Math.min(tall, TALL_SIZES - 2);
    const between = (size - sigmaOf(tall) * 8) / (sigmaOf(tall + 1) * 8 - sigmaOf(tall) * 8);
    const part = Math.min(Math.max(Math.trunc(between * weight + 0.5), 0), weight);
    const row = (size: number, d: number) => Math.round(Y_PEAK * Math.exp((-1 / (2 * sigmaOf(size) ** 2)) * d * d));
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const d = x + 0.5 - (POOL_FROM + cell * POOL_STEP);
        const column = Math.round(X_PEAK * Math.exp((-1 / (2 * POOL_SIGMA * POOL_SIGMA)) * d * d));
        v[y][x] += column * (row(tall, H - y) * (weight - part) + row(tall + 1, H - y) * part);
      }
  }
}

/** The same rounding as the renderer, one pixel at a time. */
function rounded(bumps: number[], count: number, step: number): number[][] {
  const v = Array.from({ length: H }, () => new Array<number>(W).fill(0));
  pool(v, bumps, count);
  for (const [bx, by, rx, ry, heat] of drawn(bumps, count)) {
    const weight = WEIGHT + heat;
    let iy = Math.floor(by - 0.5);
    let phase = Math.round((by - 0.5 - iy) * weight);
    if (phase === weight) (phase = 0), iy++;
    const xq = Math.min(Math.max(Math.trunc(bx * X_PHASES - 1.5), 0), W * X_PHASES - 1);
    const cx = xq / X_PHASES;
    const kx = -1 / (2 * sigmaOf(sizeOf(rx, heat)) ** 2);
    const ky = -1 / (2 * sigmaOf(Math.min(sizeOf(ry, heat), TALL_SIZES - 1)) ** 2);
    const tall = (d: number) => Math.round(Y_PEAK * Math.exp(ky * d * d));
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        v[y][x] +=
          Math.round(X_PEAK * Math.exp(kx * (x - cx) ** 2)) * (tall(y - iy) * (weight - phase) + tall(y - iy - 1) * phase);
  }
  return v.map((row, y) => row.map((value) => level(value, y, step)));
}

/** Exact Gaussians at the exact place and size. */
function exact(bumps: number[], count: number, step: number): number[][] {
  const v = Array.from({ length: H }, () => new Array<number>(W).fill(0));
  for (const [bx, by, rx, ry, heat] of drawn(bumps, count)) {
    const sx = rx / reach(heat);
    const sy = ry / reach(heat);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        v[y][x] +=
          X_PEAK * Y_PEAK * (WEIGHT + heat) * Math.exp(-((x + 0.5 - bx) ** 2) / (2 * sx * sx) - (y + 0.5 - by) ** 2 / (2 * sy * sy));
  }
  return v.map((row, y) => row.map((value) => level(value, y, step)));
}

/** The last frame drawn: its rows of pixels as text, and the colour of each level. */
function last(): { rows: string[]; colors: number[] } {
  const lines = imageText("", "").split("\\n");
  if (lines[0] !== "! XPM2" || lines[1] !== `${W} ${H} 31 1` || lines.length !== 2 + 31 + H) throw new Error(`image: ${lines}`);
  const colors: number[] = [];
  for (const line of lines.slice(2, -H)) {
    if (!/^[0-9a-v] c #[0-9a-f]{6}$/.test(line)) throw new Error(`colour: ${line}`);
    colors[DIGITS.indexOf(line[0])] = parseInt(line.slice(5), 16);
  }
  const rows = lines.slice(-H);
  rows.forEach((row, y) => {
    if (row.length !== W) throw new Error(`row ${y} has ${row.length} pixels: ${row}`);
  });
  return { rows, colors };
}

/** Draws a frame of `count` bumps with the lamp lit to `step`, and returns its rows of pixels as text. */
function frame(bumps: number[], count: number, step: number): string[] {
  render(bumps, count, step / STEPS);
  return last().rows;
}

const levels = (rows: string[]) => rows.map((row) => Array.from(row, (c) => DIGITS.indexOf(c)));

const rnd = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const hill = (x: number, y: number, rx: number, ry: number, heat: number) => [x, y, rx, ry, heat];

function randomBumps(): number[] {
  const out: number[] = [];
  const n = Math.floor(rnd(0, 16));
  for (let i = 0; i < n; i++)
    out.push(...hill(rnd(-2, W + 2), rnd(-6, H + 6), rnd(0.3, 9), rnd(0.3, 9), Math.floor(rnd(0, HEATS))));
  return out;
}

/** A pool: some cells with no wax, and some with more than the renderer has a size for. */
function randomPool(): number[] {
  const out: number[] = [];
  for (let cell = 0; cell < POOLS; cell++) out.push(Math.random() < 0.15 ? 0 : rnd(0.05, 7), Math.floor(rnd(0, HEATS)));
  return out;
}

/** Hills the renderer is made for: on the screen, and no larger than the tables. */
function lampBumps(): number[] {
  const out: number[] = [];
  const n = Math.floor(rnd(1, 9));
  for (let i = 0; i < n; i++) {
    const heat = Math.floor(rnd(0, HEATS));
    const r = () => rnd(1, tallest * reach(heat));
    out.push(...hill(rnd(0.5, W - 0.5), rnd(-2, H), r(), r(), heat));
  }
  return out;
}

const worst: number[][] = [
  [],
  // Every hill at its highest, on one pixel: the sum must not carry into the next lane.
  ...[0, 0.5, 12.25, 36, 71.5, 72].flatMap((x) =>
    [0, 6.5, 7, 13.5, 14, 15.5, 16].map((y) => Array.from({ length: 16 }, () => hill(x, y, 9, 9, HOT)).flat()),
  ),
  // As many of the hottest as just fit, and one more: on one pixel, and in two groups that do not touch.
  ...[9, 10, 14, 15].map((n) => Array.from({ length: n }, () => hill(36, 7, 3, 3, HOT)).flat()),
  ...[9, 10].map((n) => Array.from({ length: 2 * n }, (_, i) => hill(i % 2 ? 60 : 12, 7, 2, 2, HOT)).flat()),
  ...[3, 4, 5].map((r) => Array.from({ length: 18 }, (_, i) => hill(i % 2 ? 44 : 28, 7, r, r, HOT)).flat()),
  // Each corner and side, and far outside.
  ...[0, 0.1, 0.9, 1, 71, 71.9, 72].flatMap((x) => [-40, -1, 0, 0.4, 13.6, 14, 15.6, 16, 40].map((y) => hill(x, y, 3, 3, WARM))),
  // The smallest and the largest.
  hill(30.3, 7.2, 0.1, 0.1, 0),
  hill(30.3, 7.2, 50, 50, HOT),
];

/** The pool at its highest and hottest, and every hill at its highest on a cell of it, between two, and at each end. */
const full = Array.from({ length: POOLS }, () => [50, HOT]).flat();
const worstPools: [number[], number[]][] = [
  [[], full],
  [[], Array.from({ length: POOLS }, (_, cell) => [0.01 + cell, cell % HEATS]).flat()],
  ...[0, POOL_FROM, POOL_FROM + POOL_STEP, POOL_FROM + 1.5 * POOL_STEP, POOL_FROM + 2 * POOL_STEP, W].flatMap((x) =>
    [13.5, 15, 15.5, 16].map((y): [number[], number[]] => [Array.from({ length: 16 }, () => hill(x, y, 9, 9, HOT)).flat(), full]),
  ),
];

function diff(a: number[][], b: number[][]): string | null {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (a[y][x] !== b[y][x]) return `x ${x}, y ${y}: ${a[y][x]}, not ${b[y][x]}`;
  return null;
}

/**
 * The colours as the lamp lights up. Levels up to COLD_LEVEL keep theirs. Higher ones start from the colour of
 * COLD_LEVEL, and each part of them goes one way only.
 */
function checkColors(): void {
  const all: number[][] = [];
  for (let step = 0; step <= STEPS; step++) (render([], 0, step / STEPS), all.push(last().colors));
  for (let l = 1; l < 32; l++)
    for (let step = 0; step <= STEPS; step++) {
      const [dark, now, lit] = [l > COLD_LEVEL ? all[0][COLD_LEVEL] : all[STEPS][l], all[step][l], all[STEPS][l]];
      const before = step ? all[step - 1][l] : dark;
      for (let shift = 0; shift < 24; shift += 8) {
        const [a, b, c, d] = [dark, before, now, lit].map((color) => (color >> shift) & 255);
        if (Math.min(a, d) > c || c > Math.max(a, d) || Math.abs(c - a) < Math.abs(b - a))
          throw new Error(`level ${l}, step ${step}: #${now.toString(16)} from #${dark.toString(16)} to #${lit.toString(16)}`);
      }
    }
}

function check(frames: number): void {
  if (POOL_STEP !== (W - 2 * POOL_FROM) / (POOLS - 1)) throw new Error(`POOL_STEP is not ${(W - 2 * POOL_FROM) / (POOLS - 1)}`);
  checkColors();
  const off = new Array<number>(32).fill(0);
  let pixels = 0;
  for (let f = 0; f < frames; f++) {
    // Half of the random frames have a pool after the bumps.
    const w = f - worst.length;
    const [hills, cells] = w < 0 ? [worst[f], []] : w < worstPools.length ? worstPools[w] : [randomBumps(), f % 2 ? randomPool() : []];
    const count = hills.length / 5;
    const bumps = hills.concat(cells);
    const step = f % (STEPS + 1);
    const got = levels(frame(bumps, count, step));
    const bad = diff(got, rounded(bumps, count, step));
    if (bad) throw new Error(`frame ${f}, step ${step}, ${bad}\nbumps ${JSON.stringify(bumps)}`);
    const lamp = lampBumps();
    const shown = levels(frame(lamp, lamp.length / 5, step));
    const want = exact(lamp, lamp.length / 5, step);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        off[Math.abs(shown[y][x] - want[y][x])]++;
        pixels++;
      }
  }
  // The renderer keeps the rows of the last frame and writes only those that changed: draw lists that change a
  // little from one frame to the next.
  let list: number[][] = [];
  let cells = randomPool();
  let stills = 0;
  const stepOf = (f: number) => Math.floor(f / 5) % (STEPS + 1);
  for (let f = 0; f < frames; f++) {
    const step = stepOf(f);
    const before = JSON.stringify([list, cells, f > 0 ? stepOf(f - 1) : -1]);
    const roll = Math.random();
    if (roll < 0.15 && list.length < 15) list.splice(Math.floor(rnd(0, list.length + 1)), 0, hill(rnd(0, W), rnd(-3, H + 3), rnd(0.3, 7), rnd(0.3, 7), Math.floor(rnd(0, HEATS))));
    else if (roll < 0.25 && list.length) list.splice(Math.floor(rnd(0, list.length)), 1);
    else if (roll < 0.3 && list.length) list.push([...list[Math.floor(rnd(0, list.length))]]);
    else if (roll < 0.35 && list.length > 1) list.push(list.shift()!);
    else if (roll < 0.9)
      for (const b of list) if (Math.random() < 0.4) (b[0] += rnd(-0.2, 0.2)), (b[1] += rnd(-0.2, 0.2)), (b[2] *= rnd(0.97, 1.03));
    // The pool changes a little too, less often.
    if (roll > 0.6) cells = cells.map((value, i) => (i % 2 || Math.random() < 0.5 ? value : Math.max(value + rnd(-0.03, 0.03), 0)));
    const bumps = list.flat().concat(cells);
    const still = !render(bumps, list.length, step / STEPS);
    if (still) stills++;
    if (!still && JSON.stringify([list, cells, step]) === before) throw new Error(`list frame ${f}: drawn again with nothing new`);
    if (still && f > 0 && step !== stepOf(f - 1)) throw new Error(`list frame ${f}: a new step was not drawn`);
    const got = levels(last().rows);
    const bad = diff(got, rounded(bumps, list.length, step));
    if (bad) throw new Error(`list frame ${f}, ${bad}\nbumps ${JSON.stringify(bumps)}`);
  }
  console.log(`${frames} frames equal to the per-pixel renderer, and ${frames} more of a list that changes slowly (${stills} with no change)`);
  console.log(
    "levels away from exact Gaussians: " +
      off.map((n, i) => (n ? `${i}: ${((100 * n) / pixels).toFixed(2)}%` : "")).filter(Boolean).join(", "),
  );
}

/** Scenes for the look: bumps, and whether the lamp is lit. */
const scenes: [number[], boolean][] = [
  [[...hill(12, 7, 2, 2, 0), ...hill(30, 7, 3, 3, WARM), ...hill(52, 7, 4.5, 4.5, HOT)], true],
  [[...hill(12, 7, 2, 2, 0), ...hill(30, 7, 3, 3, WARM), ...hill(52, 7, 4.5, 4.5, HOT)], false],
  // Two blobs coming together.
  [[...hill(10, 7, 3, 3, WARM), ...hill(18, 7, 3, 3, WARM), ...hill(32, 7, 3, 3, WARM), ...hill(38.5, 7, 3, 3, WARM), ...hill(54, 7, 3, 3, WARM), ...hill(58, 7, 3, 3, WARM)], true],
  // Rising from the pool on a neck; squashed on the pool and against the top.
  [[...hill(12, 15, 5, 3.5, HOT), ...hill(30, 8, 3.2, 3.6, HOT), ...hill(30, 13, 1.4, 4, HOT), ...hill(50, 1, 6, 2, 0), ...hill(62, 14.5, 7, 2, 0)], true],
];

function image(file: string): void {
  const bgr = Buffer.alloc(W * H * 3 * scenes.length);
  scenes.forEach(([bumps, lit], s) => {
    render(bumps, bumps.length / 5, lit ? 1 : 0);
    const { rows, colors } = last();
    rows.forEach((row, y) =>
      Array.from(row, (c, x) => {
        const rgb = colors[DIGITS.indexOf(c)];
        bgr.set([rgb & 255, (rgb >> 8) & 255, rgb >> 16], ((s * H + y) * W + x) * 3);
      }),
    );
  });
  const parts = scenes.map((_, s) => led(bgr.subarray(s * W * H * 3, (s + 1) * W * H * 3)));
  const { w, h } = parts[0];
  const rgb = Buffer.concat(parts.map((p) => p.rgb));
  writeFileSync(file, png({ w, h: h * parts.length, rgb }));
}

/** Seconds per frame on the bar, and the Normal speed setting. */
const TICK = 0.067;
const SPEED = 0.4;

function lamp(file: string, frames: number, every: number, before: number): void {
  const SCALE = 6;
  const GAP = 1;
  const w = W * SCALE;
  const h = ((H + GAP) * frames - GAP) * SCALE;
  const rgb = Buffer.alloc(w * h * 3, 40);
  const lava = spawn(BLOBS);
  const c = controls();
  const bumps: number[] = [];
  let shot = 0;
  for (let t = 0; shot < frames; t += TICK) {
    c.heating = shot < (frames * 2) / 3;
    const count = step(lava, c, TICK * SPEED, bumps);
    if (t < before + shot * every) continue;
    render(bumps, count, c.glow);
    const { rows, colors } = last();
    rows.forEach((row, y) =>
      Array.from(row, (key, x) => {
        const color = colors[DIGITS.indexOf(key)];
        for (let dy = 0; dy < SCALE; dy++)
          for (let dx = 0; dx < SCALE; dx++)
            rgb.set([color >> 16, (color >> 8) & 255, color & 255], ((((H + GAP) * shot + y) * SCALE + dy) * w + x * SCALE + dx) * 3);
      }),
    );
    shot++;
  }
  writeFileSync(file, png({ w, h, rgb }));
}

function time(frames: number): void {
  const all = Array.from({ length: 50 }, randomBumps);
  const start = performance.now();
  for (let f = 0; f < frames; f++) render(all[f % all.length], all[f % all.length].length / 5, 1);
  console.log(`${((performance.now() - start) / frames).toFixed(3)} ms per frame`);
}

const [mode, arg, frames, every, before, bg, fg] = process.argv.slice(2);
setup(bg ?? "#000000", fg ?? "#FF1800");
if (mode === "check") check(Number(arg) || 2000);
else if (mode === "png" && arg) image(arg);
else if (mode === "time") time(Number(arg) || 2000);
else if (mode === "lamp" && arg) lamp(arg, Number(frames) || 12, Number(every) || 0.5, Number(before) || 40);
else console.error("Usage: node tools/field.ts check [frames] | png out.png | time [frames] | lamp out.png [frames] [every] [before] [bg] [fg]");
