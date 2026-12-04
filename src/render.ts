import { H, HEATS, POOLS, POOL_FROM, POOL_STEP, W } from "./lava.ts";

/**
 * Draws the lava as a field, not as shapes. Every bump adds a Gaussian hill, the sum is cut into levels, and each
 * level is a colour: background, glow, a soft edge, then wax that is brighter where the field is higher. Hills that
 * overlap run together, so blobs merge, stretch into necks and pinch off without drawing code for any of it. The
 * pool is hills too, so a bud swells out of it and a lump of cold wax sinks into it.
 *
 * JerryScript is too slow to visit pixels: an empty loop over the 1152 of them takes 5 ms. BigInt operators run
 * natively, so the frame is kept in BigInts and every step works on all pixels at once:
 * - a pixel is a 15-bit lane; pixel x of a row is in field x % 3, so each field has 24 lanes per row;
 * - multiplying a hill's column profile by its row profile gives the whole hill, in place, and an addition draws it;
 * - masks and shifts cut every lane into a 5-bit level;
 * - the three fields interleave into one number, whose base-32 digits are the pixels of a row.
 *
 * On the bar, a BigInt operation on a whole field costs about 100 µs, only two or three times one on a single row.
 * A multiplication costs about 0.15 µs more for each 32 bits of one number times each 32 bits that are not zero in
 * the other. So the fewer operations the better, however long the numbers. RESOURCES.md has the measurements.
 */

const FIELDS = 3;
const LANE = 15;
const LANES = W / FIELDS;
const ROW = LANES * LANE;

/** Hill sizes: sigma grows by SIGMA_RATIO per size. */
const SIZES = 22;
const SIGMA_MIN = 0.5;
const SIGMA_RATIO = 1.12;
/** Sizes with a row profile: tall hills need long numbers. */
const TALL_SIZES = 20;
/** A profile is cut where it rounds to nothing. */
const REACH = 2.6;
const X_PEAK = 14;
const Y_PEAK = 9;
/** Hills are placed to a quarter of a pixel sideways. */
const X_PHASES = 4;
/**
 * Up and down, a hill is two copies one row apart, weighted by how far it is between them. The weights add up to
 * WEIGHT for cold wax and to one more for each step of heat, up to half as much again: hotter wax gets a higher hill
 * with the same outline, which the colours show as a brighter core.
 */
const WEIGHT = 2 * (HEATS - 1);
/** The highest weight, and so the number of places a hill can have between two rows. */
const PHASES = WEIGHT + HEATS - 1;
/** The field value at the outline of a blob. */
const EDGE = 600;

/** A level is this many bits of field. The field starts at one level, so a row never starts with a zero digit. */
const LEVEL_BITS = 6;
const BIAS = 1 << LEVEL_BITS;
/** Fields at or above CAP are the top level, 31. CAP_ADD lifts those lanes to the guard bit, 1 << 14. */
const CAP = 32 << LEVEL_BITS;
const CAP_ADD = 16384 - CAP;

/**
 * The pool is a hill for each of its cells, POOL_SIGMA wide: side by side they make one layer. A cell's hill has its
 * centre one row under the screen, and its outline POOL_RY over the rows of wax that the cell has, measured from
 * there: the hills of its neighbours lift the outline the rest of the way.
 */
const POOL_SIGMA = 5.4;
const POOL_RY = 0.25;
/** The column profile of the hill of `cell` at pixel x. */
function poolColumn(cell: number, x: number): number {
  const d = x + 0.5 - (POOL_FROM + cell * POOL_STEP);
  return (X_PEAK * Math.exp((-1 / (2 * POOL_SIGMA * POOL_SIGMA)) * d * d) + 0.5) | 0;
}
/** The most that these add up to on a pixel. */
let poolPeak = 0;
for (let x = 0; x < W; x++) {
  let sum = 0;
  for (let cell = 0; cell < POOLS; cell++) sum += poolColumn(cell, x);
  if (sum > poolPeak) poolPeak = sum;
}
/**
 * The weights of the bumps on a pixel add up to this at most, so that their sum still fits in a lane, over the pool
 * at its hottest.
 */
const ROOM = Math.floor((32767 - CAP_ADD - BIAS - poolPeak * Y_PEAK * PHASES) / (X_PEAK * Y_PEAK));

/** A hill reaches the outline at this many sigmas from its centre, so [heat] turns a radius into an index of SIZE_OF. */
const TO_SIZE: number[] = [];
for (let h = 0; h < HEATS; h++) TO_SIZE.push(8 / Math.sqrt(2 * Math.log((X_PEAK * Y_PEAK * (WEIGHT + h)) / EDGE)));

const ROW_BITS = BigInt(ROW);
const LANE_BITS = BigInt(LANE);
/** Small numbers as BigInts: BigInt() itself is slow. */
const N: bigint[] = [];
for (let i = 0; i < 32; i++) N.push(BigInt(i));

function repeat(value: bigint, count: number, stride: bigint): bigint {
  let out = 0n;
  for (let i = 0; i < count; i++) out = (out << stride) | value;
  return out;
}

/** A field with `value(y)` in every lane of row y. The top row is the most significant. */
function rows(value: (y: number) => bigint, lane: bigint): bigint {
  let out = 0n;
  for (let y = 0; y < H; y++) out = (out << ROW_BITS) | (lane * value(y));
  return out;
}

const ROW_LANES = repeat(1n, LANES, LANE_BITS);
const ROW_MASK = (1n << ROW_BITS) - 1n;
const ALL_LANES = rows(() => 1n, ROW_LANES);
const FIELD = (1n << BigInt(H * ROW)) - 1n;
const GUARD = ALL_LANES << 14n;
/**
 * The level of a lane is bits 6 to 10 of its field. Interleaved, a lane holds three levels: field 0's in its top
 * five bits, then field 1's, then field 2's. These masks keep each field's level, once shifted to its place.
 */
const LEVEL_2 = ALL_LANES * 31n;
const LEVEL_1 = LEVEL_2 << 5n;
const LEVEL_0 = LEVEL_2 << 10n;
const SLOT_TOP = (ALL_LANES * 0x421n) << 4n;

/** The most rows a hill has. */
const TALL_ROWS = 2 * Math.ceil(REACH * SIGMA_MIN * Math.pow(SIGMA_RATIO, TALL_SIZES - 1)) + 2;
const SHIFT_ROWS: bigint[] = [];
for (let i = 0; i <= TALL_ROWS; i++) SHIFT_ROWS.push(BigInt(i * ROW));
const SHIFT_LANES: bigint[] = [];
for (let i = 0; i < LANES; i++) SHIFT_LANES.push(BigInt(i * LANE));
const MASK_2 = (1n << SHIFT_ROWS[2]) - 1n;
const MASK_4 = (1n << SHIFT_ROWS[4]) - 1n;
const MASK_8 = (1n << SHIFT_ROWS[8]) - 1n;

/** Pixel x is lane J3[x] of field x - 3 * J3[x]. */
const J3: number[] = [];
for (let x = 0; x < W; x++) J3.push((x / 3) | 0);

/** Per size: the reach of the profiles, in lanes each side and in rows each side. */
const REACH_LANES: number[] = [];
const REACH_ROWS: number[] = [];
/**
 * Column profiles, at [size * 12 + part * 4 + phase]. A hill centred on pixel ix covers pixels ix + part + 3 * t in
 * one field, for t from -lanes to lanes; pixels further right are in lower lanes.
 */
const COLUMNS: bigint[] = [];
/** Row profiles: one value per row, in lane 0, from `rows` above the centre to `rows` below it. */
const TALL: bigint[] = [];
/** The two row weights, at [heat * PHASES + phase]: the upper copy is one row up. */
const WEIGHTS: bigint[] = [];
/** The size for a sigma, at [sigma * 8]. */
const SIZE_OF: number[] = [];
/** The weight that starts at each lane, less the weight that ends before it: all zero between frames. */
const LOAD: number[] = [];
/**
 * The hills of the pool never move, so each has its column profile ready in place, at [cell * 3 + field], and only
 * its rows are made for a frame: the rows over the centre of a row profile, at [size].
 */
const POOL_COLUMNS: bigint[] = [];
const POOL_TALL: bigint[] = [];
/** Per size: its sigma times 8. The wax of a cell stands between two sizes, and is drawn as a mix of the two. */
const SIGMA_8: number[] = [];
const SIZE_OF_LAST = (SIGMA_MIN * Math.pow(SIGMA_RATIO, SIZES - 1) * 8) | 0;

function tables(): void {
  for (let s = 0; s < SIZES; s++) {
    const sigma = SIGMA_MIN * Math.pow(SIGMA_RATIO, s);
    SIGMA_8.push(sigma * 8);
    const k = -1 / (2 * sigma * sigma);
    const reach = Math.ceil(REACH * sigma);
    const lanes = Math.ceil((reach + 2) / 3);
    REACH_LANES.push(lanes);
    REACH_ROWS.push(reach);
    for (let part = 0; part < 3; part++)
      for (let phase = 0; phase < X_PHASES; phase++) {
        let column = 0n;
        for (let t = -lanes; t <= lanes; t++) {
          const d = part + 3 * t - phase / X_PHASES;
          column = (column << LANE_BITS) | N[(X_PEAK * Math.exp(k * d * d) + 0.5) | 0];
        }
        COLUMNS.push(column);
      }
    if (s >= TALL_SIZES) continue;
    let tall = 0n;
    for (let d = -reach; d <= reach; d++) tall = (tall << ROW_BITS) | N[(Y_PEAK * Math.exp(k * d * d) + 0.5) | 0];
    TALL.push(tall);
    POOL_TALL.push(tall >> SHIFT_ROWS[reach + 1]);
  }
  for (let h = 0; h < HEATS; h++)
    for (let phase = 0; phase < PHASES; phase++)
      WEIGHTS.push(phase < WEIGHT + h ? (N[WEIGHT + h - phase] << ROW_BITS) | N[phase] : 0n);
  for (let i = 0; i <= SIZE_OF_LAST; i++) {
    const s = Math.round(Math.log(Math.max(i, 1) / 8 / SIGMA_MIN) / Math.log(SIGMA_RATIO));
    SIZE_OF.push(s < 0 ? 0 : s >= SIZES ? SIZES - 1 : s);
  }
  for (let i = 0; i < LANES; i++) LOAD.push(0);
  for (let cell = 0; cell < POOLS; cell++)
    for (let f = 0; f < FIELDS; f++) {
      let column = 0n;
      for (let j = 0; j < LANES; j++) column = (column << LANE_BITS) | N[poolColumn(cell, 3 * j + f)];
      POOL_COLUMNS.push(column);
    }
}

/** The liquid around wax glows, up to this much of the lava colour at the soft edge. */
const GLOW = 0.26;
/** Wax is darker at its rim. */
const RIM = 0.72;
/** Past WHITE_FROM the colour lifts towards white, by CORE at the top level. */
const WHITE_FROM = 2.2;
const CORE = 0.4;

/** The middle of level `l`, as a fraction of EDGE. */
const middle = (l: number) => (((l + 0.5) * (1 << LEVEL_BITS) - BIAS) / EDGE);
/** The level of a field that is `v` times EDGE. */
const levelOf = (v: number) => Math.floor((v * EDGE + BIAS) / (1 << LEVEL_BITS));

/**
 * Cold wax is dull. A cold hill on its own gets no higher than COLD_LEVEL: wax up to there has at most this much of
 * the lava colour. Higher wax is warm or hot, or has run together, and has all of it.
 */
const COLD = 0.8;
const COLD_LEVEL = levelOf((X_PEAK * Y_PEAK * WEIGHT) / EDGE);
const COLD_TOP = middle(COLD_LEVEL);

/** How much of the lava colour a pixel has, from the field there as a fraction of EDGE. */
function bright(v: number): number {
  if (v < 0.8) return (GLOW * v * v) / 0.64;
  if (v > COLD_TOP) return 1;
  if (v >= 1.2) return RIM + ((COLD - RIM) * (v - 1.2)) / (COLD_TOP - 1.2);
  const t = (v - 0.8) / 0.4;
  return GLOW + (RIM - GLOW) * t * t * (3 - 2 * t);
}

/** The lamp lights up, and goes dark, in this many steps. */
const STEPS = 16;

/** How much of the lava colour each level under the outline has. */
const GLOWS: number[] = [];
for (let l = 0; middle(l) < 1; l++) GLOWS.push(bright(middle(l)));

/**
 * The heater lights the liquid from below. With the lamp fully lit, row y is at least the level nearest to this much
 * of the lava colour: the bottom row gets the brightest level that is not wax.
 */
const LIT = 0.34;
function litLevel(y: number, step: number): number {
  const want = (LIT * step * (y / (H - 1)) ** 2) / STEPS;
  let best = 1;
  while (best + 1 < GLOWS.length && 2 * want > GLOWS[best] + GLOWS[best + 1]) best++;
  return best;
}

/** `a` moved towards `b` by `t`, both as 0xRRGGBB. */
function mix(a: number, b: number, t: number): number {
  let out = 0;
  for (let shift = 16; shift >= 0; shift -= 8) {
    const from = (a >> shift) & 255;
    out = (out << 8) | Math.round(from + (((b >> shift) & 255) - from) * t);
  }
  return out;
}

const DIGITS = "0123456789abcdefghijklmnopqrstuv";

/** The line of the image that gives level `l` its colour. */
const colorLine = (l: number, color: number) => `\\n${DIGITS[l]} c #${(0x1000000 + color).toString(16).slice(1)}`;

/** The colour of each level in a lit lamp, and the lines of the colours up to COLD_LEVEL: those never change. */
const COLORS: number[] = [];
let coldLines = "";

/** Works out the colours from `bg` and `fg`, as #RRGGBB. */
function colors(bg: string, fg: string): void {
  const back = parseInt(bg.slice(1), 16);
  const lava = parseInt(fg.slice(1), 16);
  const top = middle(31);
  for (let l = 0; l < 32; l++) {
    const v = middle(l);
    const lift = v > WHITE_FROM ? (CORE * (v - WHITE_FROM)) / (top - WHITE_FROM) : 0;
    COLORS.push(mix(mix(back, lava, bright(v)), 0xffffff, lift));
    if (l > 0 && l <= COLD_LEVEL) coldLines += colorLine(l, COLORS[l]);
  }
}

/**
 * The start of the XPM2 image with the lamp lit to `step`: its size and a colour for each level. Wax over COLD_LEVEL
 * has the colour of COLD_LEVEL in a dark lamp, and goes to its own as the lamp lights up.
 * The firmware looks through the colours in order for every pixel: the levels of the liquid come first.
 */
function palette(step: number): string {
  const dark = COLORS[COLD_LEVEL];
  let out = `! XPM2\\n${W} ${H} 31 1${coldLines}`;
  for (let l = COLD_LEVEL + 1; l < 32; l++) out += colorLine(l, mix(dark, COLORS[l], step / STEPS));
  return out;
}

/** The field with no hills in it: one level, and what lifts lanes over CAP to the guard bit. */
const EMPTY = ALL_LANES * BigInt(BIAS + CAP_ADD);
/** The rows last drawn. And the parts of the image: what goes before the rows, then the text of each row. */
const lastRows: bigint[] = [];
const text: string[] = [""];
/** The step last drawn. For that step: the start of the image, and the level each row is lit to, in every slot. */
let lastStep = -1;
let stepStart = "";
let stepLight = 0n;
/** The strings last given to go around the image. They are joined to its first and last part: to all of it is slow. */
let lastHead: string | undefined;
let lastTail: string | undefined;

/**
 * Call once, before the first frame, with the colour behind the lava and the colour of the lava, as #RRGGBB.
 * It takes about half a second on the bar.
 */
export function setup(bg: string, fg: string): void {
  tables();
  colors(bg, fg);
  for (let y = 0; y < H; y++) (lastRows.push(0n), text.push(""));
}

/**
 * Whether the bumps, with none drawn hotter than `cap`, are too much for a lane. A lane has all the weight of every
 * bump whose hill reaches it.
 */
function crowded(bumps: number[], count: number, cap: number): boolean {
  const load = LOAD;
  for (let at = 0, end = count * 5; at < end; at += 5) {
    let heat = bumps[at + 4];
    if (heat > cap) heat = cap;
    const s = (bumps[at + 2] * TO_SIZE[heat]) | 0;
    const lanes = REACH_LANES[SIZE_OF[s < SIZE_OF_LAST ? (s > 0 ? s : 0) : SIZE_OF_LAST]];
    let xq = (bumps[at] * X_PHASES - 1.5) | 0;
    if (xq < 0) xq = 0;
    else if (xq > W * X_PHASES - 1) xq = W * X_PHASES - 1;
    // The hill is in the lanes from `lanes` before its own to `lanes` + 1 after it.
    const j = J3[xq >> 2];
    load[j > lanes ? j - lanes : 0] += WEIGHT + heat;
    if (j + lanes + 2 < LANES) load[j + lanes + 2] -= WEIGHT + heat;
  }
  let sum = 0;
  let most = 0;
  for (let i = 0; i < LANES; i++) {
    sum += load[i];
    load[i] = 0;
    if (sum > most) most = sum;
  }
  return most > ROOM;
}

/**
 * Draws a frame, and returns false when it is the same as the last one. `bumps` holds five numbers for each of
 * `count` bumps of wax: x and y of the centre, in pixels from the top left corner of the screen, the distance from
 * the centre to the outline across and then up and down, and the heat: 0 to HEATS - 1. Over the pool, a pixel has
 * room for 8 of the hottest bumps, or for 12 cold ones. Where more can meet, no bump is drawn hotter than fits. When
 * even cold bumps do not fit, those past the room are left out.
 *
 * After the bumps come two numbers for each cell of the pool: the rows of wax that it has, and its heat. A cell with
 * no wax is not drawn, and neither is a pool that is not there.
 *
 * `glow` is how brightly the lamp is lit, from 0 to 1. A lit lamp lights the liquid from below. In a dark one all
 * the wax is dull.
 */
export function render(bumps: number[], count: number, glow: number): boolean {
  // Local names are faster than the module's.
  const columns = COLUMNS;
  const sizeOf = SIZE_OF;
  const shiftRows = SHIFT_ROWS;
  const shiftLanes = SHIFT_LANES;
  const reachLanes = REACH_LANES;
  const j3 = J3;
  const rowMask = ROW_MASK;
  let f0 = EMPTY;
  let f1 = f0;
  let f2 = f0;
  // No bump is drawn hotter than `cap`. The room is for all of them at their hottest: no limit.
  let cap = HEATS - 1;
  let room = count * PHASES;
  if (room > ROOM) {
    let total = count * WEIGHT;
    for (let at = 4, end = count * 5; at < end; at += 5) total += bumps[at];
    // They would not fit on one pixel, but they are seldom all on one: look at each lane.
    if (total > ROOM)
      while (room > ROOM && crowded(bumps, count, cap))
        if (cap > 0) cap--;
        else room = ROOM;
  }
  for (let at = 0, end = count * 5; at < end; at += 5) {
    let heat = bumps[at + 4];
    if (heat > cap) heat = cap;
    const weight = WEIGHT + heat;
    const toSize = TO_SIZE[heat];
    let s = (bumps[at + 3] * toSize) | 0;
    let tall = sizeOf[s < SIZE_OF_LAST ? (s > 0 ? s : 0) : SIZE_OF_LAST];
    if (tall >= TALL_SIZES) tall = TALL_SIZES - 1;
    // Pixel centres are half a pixel in.
    const y = bumps[at + 1] - 0.5;
    let iy = ((y + 64) | 0) - 64;
    let phase = ((y - iy) * weight + 0.5) | 0;
    if (phase === weight) (phase = 0), iy++;
    // The hill's rows, counted from the bottom of the field: from `up`, the bottom of the lower copy, to below `top`.
    const reach = REACH_ROWS[tall];
    const up = H - 2 - iy - reach;
    const top = up + 2 * reach + 2;
    if (up >= H || top <= 0) continue;
    room -= weight;
    if (room < 0) break;
    // Put the hill in place and cut what is off the screen first: its length is the cost of what follows.
    let hill = TALL[tall] * WEIGHTS[heat * PHASES + phase];
    if (up < 0) hill >>= shiftRows[-up];
    else if (up > 0) hill <<= shiftRows[up];
    if (top > H) hill &= FIELD;

    s = (bumps[at + 2] * toSize) | 0;
    const sx = sizeOf[s < SIZE_OF_LAST ? (s > 0 ? s : 0) : SIZE_OF_LAST];
    let xq = (bumps[at] * X_PHASES - 1.5) | 0;
    if (xq < 0) xq = 0;
    else if (xq > W * X_PHASES - 1) xq = W * X_PHASES - 1;
    const ix = xq >> 2;
    const j = j3[ix];
    const m = ix - 3 * j;
    const column = sx * 12 + (xq & 3);
    const lanes = reachLanes[sx];
    // The profile's lowest lane goes to lane `high` in the fields from m up, and one lower in the fields below m.
    // Its top is `over` lanes past the left side, when that is more than zero.
    const high = LANES - 1 - j - lanes;
    const low = high - 1;
    const over = lanes - j;

    // Field f gets the pixels ix + part + 3 * t, with part = (f - m) mod 3. What hangs over a side is cut off.
    let c = columns[column + (m === 0 ? 0 : m === 1 ? 8 : 4)];
    if (m === 0) {
      c = high >= 0 ? c << shiftLanes[high] : c >> shiftLanes[-high];
      if (over > 0) c &= rowMask;
    } else {
      c = low >= 0 ? c << shiftLanes[low] : c >> shiftLanes[-low];
      if (over > 1) c &= rowMask;
    }
    f0 += c * hill;

    c = columns[column + (m === 0 ? 4 : m === 1 ? 0 : 8)];
    if (m === 2) {
      c = low >= 0 ? c << shiftLanes[low] : c >> shiftLanes[-low];
      if (over > 1) c &= rowMask;
    } else {
      c = high >= 0 ? c << shiftLanes[high] : c >> shiftLanes[-high];
      if (over > 0) c &= rowMask;
    }
    f1 += c * hill;

    c = columns[column + (m === 0 ? 8 : m === 1 ? 4 : 0)];
    c = high >= 0 ? c << shiftLanes[high] : c >> shiftLanes[-high];
    if (over > 0) c &= rowMask;
    f2 += c * hill;
  }

  // The pool. Its hills are short numbers: they are added up on their own, and the sum goes to the fields.
  const poolColumns = POOL_COLUMNS;
  const poolTall = POOL_TALL;
  const sigma8 = SIGMA_8;
  let p0 = 0n;
  let p1 = 0n;
  let p2 = 0n;
  for (let c = 0, at = count * 5; c < POOLS * FIELDS; c += FIELDS, at += 2) {
    const rows = bumps[at];
    if (!(rows > 0)) continue;
    const heat = bumps[at + 1];
    const weight = WEIGHT + heat;
    const size = (rows + POOL_RY) * TO_SIZE[heat];
    const s = size | 0;
    // The size under it, and how far it is from there to the next one, in parts of the weight.
    let tall = sizeOf[s < SIZE_OF_LAST ? (s > 0 ? s : 0) : SIZE_OF_LAST];
    if (tall > 0 && sigma8[tall] > size) tall--;
    if (tall >= TALL_SIZES - 1) tall = TALL_SIZES - 2;
    let part = (((size - sigma8[tall]) / (sigma8[tall + 1] - sigma8[tall])) * weight + 0.5) | 0;
    if (part < 0) part = 0;
    else if (part > weight) part = weight;
    let hill = poolTall[tall] * N[weight - part];
    if (part > 0) hill += poolTall[tall + 1] * N[part];
    p0 += poolColumns[c] * hill;
    p1 += poolColumns[c + 1] * hill;
    p2 += poolColumns[c + 2] * hill;
  }
  f0 += p0;
  f1 += p1;
  f2 += p2;

  // Lanes at or over CAP have the guard bit set: fill those, so they come out as the top level.
  const guard = GUARD;
  let g = f0 & guard;
  if (g !== 0n) f0 |= g - (g >> 14n);
  g = f1 & guard;
  if (g !== 0n) f1 |= g - (g >> 14n);
  g = f2 & guard;
  if (g !== 0n) f2 |= g - (g >> 14n);
  let all = ((f0 << 4n) & LEVEL_0) | ((f1 >> 1n) & LEVEL_1) | ((f2 >> 6n) & LEVEL_2);

  const step = (glow * STEPS + 0.5) | 0;
  let changed = step !== lastStep;
  if (changed) {
    lastStep = step;
    stepStart = palette(step);
    lastHead = undefined;
    stepLight = rows((y) => N[litLevel(y, step)], ROW_LANES * 0x421n);
  }
  if (step > 0) {
    // The higher of the level and the light, per slot. Light levels are below 16, so a slot with its top bit set,
    // on its own or after subtracting the light from it with that bit set, is at or over the light.
    const light = stepLight;
    const tops = SLOT_TOP;
    g = (((all | tops) - light) | all) & tops;
    all = light ^ ((all ^ light) & ((g << 1n) - (g >> 4n)));
  }

  // Cut into rows by halves, as a shift costs by the length of its number, and write those that changed.
  const last = lastRows;
  const s1 = shiftRows[1];
  const s2 = shiftRows[2];
  const m2 = MASK_2;
  let half = all & MASK_8;
  for (let y = H - 1; ; y -= 8) {
    // Of eight rows, the lowest four as two pairs, then the other four.
    let part = half & MASK_4;
    let pair = part & m2;
    let row = pair & rowMask;
    if (row !== last[y]) (last[y] = row), (text[y + 1] = row.toString(32)), (changed = true);
    row = pair >> s1;
    if (row !== last[y - 1]) (last[y - 1] = row), (text[y] = row.toString(32)), (changed = true);
    pair = part >> s2;
    row = pair & rowMask;
    if (row !== last[y - 2]) (last[y - 2] = row), (text[y - 1] = row.toString(32)), (changed = true);
    row = pair >> s1;
    if (row !== last[y - 3]) (last[y - 3] = row), (text[y - 2] = row.toString(32)), (changed = true);
    part = half >> shiftRows[4];
    pair = part & m2;
    row = pair & rowMask;
    if (row !== last[y - 4]) (last[y - 4] = row), (text[y - 3] = row.toString(32)), (changed = true);
    row = pair >> s1;
    if (row !== last[y - 5]) (last[y - 5] = row), (text[y - 4] = row.toString(32)), (changed = true);
    pair = part >> s2;
    row = pair & rowMask;
    if (row !== last[y - 6]) (last[y - 6] = row), (text[y - 5] = row.toString(32)), (changed = true);
    row = pair >> s1;
    if (row !== last[y - 7]) (last[y - 7] = row), (text[y - 6] = row.toString(32)), (changed = true);
    if (y < 8) break;
    half = all >> shiftRows[8];
  }
  return changed;
}

/** The last frame as an XPM2 image, after `head` and with `tail` right after it. */
export function imageText(head: string, tail: string): string {
  if (head !== lastHead) (lastHead = head), (text[0] = head + stepStart);
  // render() writes the bottom row with nothing after it.
  const row = text[H];
  if (row.length === W || tail !== lastTail) (lastTail = tail), (text[H] = row.slice(0, W) + tail);
  return text.join("\\n");
}

/** For tools/field.ts, which checks this file against a plain renderer that visits every pixel. */
export const SPEC = {
  SIZES,
  TALL_SIZES,
  SIGMA_MIN,
  SIGMA_RATIO,
  REACH,
  X_PEAK,
  Y_PEAK,
  X_PHASES,
  WEIGHT,
  HEATS,
  BIAS,
  LEVEL: 1 << LEVEL_BITS,
  EDGE,
  ROOM,
  POOL_SIGMA,
  POOL_RY,
  COLD_LEVEL,
  STEPS,
  DIGITS,
  litLevel,
};
