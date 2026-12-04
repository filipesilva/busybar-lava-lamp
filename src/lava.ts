export const W = 72;
export const H = 16;
export const POOL_H = 2;
export const BLOBS = 8;

export type Blob = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 0 when it has no wax: it merged into another blob, or melted into the pool. A bud or a split takes it then. */
  r: number;
  temp: number;
  /** 0 to HEATS - 1: how hot the blob is drawn. */
  heat: number;
  /** 0..1, how flat the blob is pressed against the bottom or the top. */
  squash: number;
  /** How much taller than wide the blob is, and how fast that changes: wax wobbles into shape. */
  tall: number;
  vtall: number;
  /** The distance from the centre to the outline across, and up and down, from `r`, `squash` and `tall`. */
  rx: number;
  ry: number;
  /** On the pool, or still joined to it by a neck. */
  attached: boolean;
  /** Where the neck is and where its top is. The top follows the blob, and sinks back into the pool once the neck snaps. */
  neckX: number;
  neckY: number;
  /** The wax that a bud still takes from the pool before it leaves, as a radius squared. */
  more: number;
};

/** The wax that rests on the bottom of the lamp, in POOLS cells side by side. Each list has a number for each cell. */
export type Pool = {
  /** How much wax, as a radius squared: as much as a blob of that radius. */
  wax: number[];
  temp: number[];
  /** 0 to HEATS - 1: how hot the cell is drawn. */
  heat: number[];
  /** The wax as it is drawn: it follows `wax` over a few steps. */
  shown: number[];
};

/** All the wax of the lamp. A blob with no wax is free: the next bud of the pool takes it. */
export type Lava = { blobs: Blob[]; pool: Pool };

/** What the user is doing to the lava. */
export type Controls = {
  /** The heater under the pool is on. */
  heating: boolean;
  /** 0..1, how brightly the lamp is lit; follows `heating` over a few seconds. */
  glow: number;
  /** The big button is held down. */
  pushing: boolean;
  /** 0..1, how hard the button presses on the lava; follows `pushing` with some lag. */
  push: number;
  /** -1..1, how hard the dial drags the top of the lava; positive drags it right. */
  shear: number;
  /** Seconds since the forces last acted on the lava. */
  waited: number;
};

/** The top of the pool, for a blob: one that reaches down to here is on it. */
const FLOOR = H - POOL_H;

const HEAT = 0.9;
const HEAT_SIDES = 0.6;
const COOL = 0.35;
/** With the heater off the whole lamp cools, much faster than a real one. */
const COOL_OFF = 3;
const COOL_TOP = 3;
const LIFT = 22;
const FLOAT_AT = 0.5;
const DRAG_X = 0.8;
const DRAG_Y = 1.5;
const WANDER = 6;
/** Wax colder than this starts to set: it wanders less, and not at all once cold. A cold lamp is still. */
const SET = 0.1;
/** Wax that was drawn one step hotter must cool to this much of the temperature of the step to go back. */
const HEAT_SLACK = 0.9;

/** The big button sits on top of the bar, over the middle of the screen. */
const PUSH_X = W / 2;
const PUSH_SPREAD = 14;
const PUSH_DOWN = 70;
const PUSH_OUT = 10;
const PUSH_TAP = 0.6;
const PUSH_ATTACK = 6;
const PUSH_RELEASE = 4;
/** How flat a full push presses the wax at the bottom. */
const PUSH_SQUASH = 0.75;
/** A full push drives this much of the wax that a cell of the pool has over POOL_MIN to the next cell, a second. */
const PUSH_POOL = 3;
const SQUASH_RELAX = 3;
/** Cold wax on the pool slumps flat: by SLUMP times how far it is below RIPE, up to SLUMP_MAX. */
const SLUMP = 1.5;
const SLUMP_MAX = 0.6;
const SLUMP_EASE = 10;

const SHEAR_STEP = 0.25;
const SHEAR_FORCE = 80;
const SHEAR_RELEASE = 1.5;

const FLOW = 3;
/** Wax on the pool rests on the bottom: the flow drags it this much as hard. */
const FLOW_POOL = 0.5;

/** Seconds for the lamp to light up once the heater is on, and to go dark once it is off. */
const GLOW_ON = 1;
const GLOW_OFF = 1.6;

/**
 * The forces act on the lava once this many seconds have passed, not on every step: wax is slow, and they are most
 * of the work. Blobs still move on every step.
 */
const FORCES_EVERY = 0.06;

/** Moving blobs stretch along their path, up to this much. */
const STRETCH_MAX = 0.4;
const STRETCH_SPEED = 12;
/** Sideways drift slower than this does not stretch. */
const DRIFT = 5;
/** A stretched blob springs back and overshoots: the square of the wobble's rate, and how fast it dies out. */
const WOBBLE = 40;
const WOBBLE_DAMP = 5;
/** A blob that breaks away from its neck stretches upwards for a moment. */
const SNAP_KICK = 2;

/** Gap between a blob and the pool, in pixels, at which its neck snaps. */
const NECK_MAX = 4;
const NECK_PULL = 1.5;
/**
 * A neck is a mound that a blob pulls out of the pool. Its top is this fraction of the blob's radius inside the blob.
 * It is this fraction of the blob wide when low, and when it snaps.
 */
const NECK_IN = 0.3;
const NECK_WIDE = 0.7;
const NECK_THIN = 0.3;
/** A neck lower than this is not drawn. */
const NECK_MIN = 0.4;
/** How fast a snapped neck sinks back into the pool, in pixels a second. */
const NECK_SINK = 14;
/** Blobs closer than this fraction of their summed radii touch: they merge if moving together, and bump apart if not. */
const MERGE_AT = 0.85;
const MERGE_DV = 8;
/** Wax is sticky: blobs within this fraction of their summed radii pull together. */
const REACH = 1.6;
const COHESION = 15;
const SPREAD = 40;
const R_MAX = 5.5;
/**
 * On the pool, cold wax joins into lumps up to this big. A lump that touches another flows into it over a moment, the
 * smaller into the bigger, at DRAIN pixels of radius a second: a lump that joins in one step shows as a jump.
 */
const R_POOL = 6;
const DRAIN = 5;
/** Wax is ripe at this temperature: hot enough to leave the pool. */
const RIPE = 0.7;
/**
 * A blob this big pinches in two against the top, and SPLIT_KEEP of it is the new one. R_BIG is under it, and so is
 * what a blob of R_MAX keeps: neither pinches again.
 */
const R_SPLIT = 4.3;
const SPLIT_KEEP = 0.4;
/**
 * Against the top it pinches once it is this flat. The two start this close, as a fraction of their summed radii, and
 * the new one slides away at this speed: side by side they would sink together and merge again.
 */
const SPLIT_FLAT = 0.5;
const SPLIT_APART = 0.6;
const SPLIT_SLIDE = 10;

/**
 * The pool has POOLS cells, POOL_STEP pixels apart, the first and the last POOL_FROM pixels from the glass. A cell
 * keeps POOL_MIN of wax, so the pool always covers the bottom, and starts with about POOL_START. The rest of the wax
 * starts on the pool, as LUMPS lumps of about R_LUMP.
 *
 * POOL_STEP is (W - 2 * POOL_FROM) / (POOLS - 1), as a number: the build does not work out a division, and leaves
 * every constant after one as a variable of the module. `node tools/field.ts check` tells when it is not.
 */
export const POOLS = 6;
export const POOL_FROM = 3;
export const POOL_STEP = 13.2;
const POOL_MIN = 3.5;
const POOL_START = 6.5;
const LUMPS = 2;
const R_LUMP = 6.4;
/** The heater warms a cell this fast, POOL_SIDES less at the glass, up to POOL_TOP. No cell is drawn hotter than POOL_HOT. */
const POOL_HEAT = 0.45;
const POOL_SIDES = 0.3;
const POOL_TOP = 0.9;
const POOL_HOT = 2;
/**
 * A ripe cell with enough wax to spare around it buds: a blob of R_BUD starts on it. Hotter wax is lighter, so less of
 * it breaks away: the wax of a blob of R_BIG from a cell that is only just ripe, down to that of a blob of R_SMALL
 * from one at POOL_TOP. The bud takes the rest of its wax from the pool, GROW of it a second, warms WARM as fast as
 * ripe wax, and then leaves. The cell keeps AFTER of its temperature: it buds again once it is ripe again. Cold wax
 * on the pool melts into it, MELT a second.
 */
const R_BIG = 4.2;
const R_SMALL = 2.8;
const R_BUD = 1.2;
const GROW = 8;
const WARM = 0.5;
const AFTER = 0.5;
const MELT = 4;
/**
 * Each second, LEVEL of the difference between two cells flows to the lower one. The heater's flow drags PULL of the
 * wax that a cell has over POOL_MIN towards the middle, and a full turn of the dial drags SLOSH of it sideways.
 */
const LEVEL = 0.15;
const PULL = 0.1;
const SLOSH = 1.5;

/**
 * Wax is drawn one step hotter from each of these temperatures. They are around FLOAT_AT, so that the colour shows
 * why wax moves. It is at its brightest all the way up and for a second against the top. It then loses a step
 * every 1 to 1.5 s: three while it hangs there, heavier than the liquid but slow to start, and the last two in
 * the first two rows of the way down.
 *
 * These come after all the numbers above: the build leaves every constant that is declared after an array as a
 * variable of the module, and those are slow to read on the bar.
 */
const HEAT_AT = [0.27, 0.35, 0.43, 0.53, 0.76];
/** How many steps of heat wax is drawn in. */
export const HEATS = HEAT_AT.length + 1;

/** Rows of the screen for the wax of a cell: its area over its width. */
const POOL_ROWS = Math.PI / POOL_STEP;

/** Puts `melted` wax at `temp` into the pool at x: into the two cells around it, by how near each is. */
function give(pool: Pool, x: number, melted: number, temp: number): void {
  const wax = pool.wax;
  const temps = pool.temp;
  let u = (x - POOL_FROM) / POOL_STEP;
  if (u < 0) u = 0;
  else if (u > POOLS - 1) u = POOLS - 1;
  const k = u >= POOLS - 1 ? POOLS - 2 : u | 0;
  const t = u - k;
  const a = melted * (1 - t);
  const b = melted * t;
  if (a > 0) (temps[k] = (temps[k] * wax[k] + temp * a) / (wax[k] + a)), (wax[k] += a);
  if (b > 0) (temps[k + 1] = (temps[k + 1] * wax[k + 1] + temp * b) / (wax[k + 1] + b)), (wax[k + 1] += b);
}

/** The wax that a bud on cell k can take: what the cell has over POOL_MIN, and half of that of each neighbour. */
function spare(wax: number[], k: number): number {
  let sum = wax[k] - POOL_MIN;
  if (k > 0) sum += (wax[k - 1] - POOL_MIN) / 2;
  if (k < POOLS - 1) sum += (wax[k + 1] - POOL_MIN) / 2;
  return sum;
}

/** Takes `want` of wax from the pool around cell k, from each cell by what it can give. Returns what it got. */
function take(wax: number[], k: number, want: number): number {
  const all = spare(wax, k);
  if (all <= 0) return 0;
  const share = want < all ? want / all : 1;
  let got = 0;
  for (let j = k - 1; j <= k + 1; j++) {
    if (j < 0 || j >= POOLS) continue;
    let part = (wax[j] - POOL_MIN) * share;
    if (j !== k) part /= 2;
    if (part <= 0) continue;
    wax[j] -= part;
    got += part;
  }
  return got;
}

/**
 * The lamp starts as one that was off for a while: all its wax is cold and on the bottom, most of it in LUMPS lumps
 * on the pool. They are out of reach of each other, so at rest until the heater melts them. Few big lumps melt
 * slowly, and the first blobs come one after another: from more, smaller lumps they come all at once.
 */
export function spawn(n: number): Lava {
  let part = 1;
  // The wax is uneven, but each two shares are 2: every lamp has as much.
  const share = (i: number) => (part = i % 2 ? 2 - part : 0.8 + 0.4 * Math.random());
  const pool: Pool = { wax: [], temp: [], heat: [], shown: [] };
  for (let k = 0; k < POOLS; k++) {
    const wax = POOL_START * share(k);
    pool.wax.push(wax);
    pool.temp.push(0);
    pool.heat.push(0);
    pool.shown.push(wax);
  }
  const blobs: Blob[] = [];
  for (let i = 0; i < n; i++) {
    const lump = i < LUMPS;
    const r = lump ? R_LUMP * Math.sqrt(share(i)) : 0;
    blobs.push({
      x: (((i % LUMPS) + 0.5) * W) / LUMPS + 12 * Math.random() - 6,
      y: FLOOR,
      vx: 0,
      vy: 0,
      r,
      temp: 0,
      heat: 0,
      squash: SLUMP_MAX,
      tall: 0,
      vtall: 0,
      rx: r * (1 + 0.6 * SLUMP_MAX),
      ry: r * (1 - 0.45 * SLUMP_MAX),
      attached: lump,
      neckX: 0,
      neckY: FLOOR,
      more: 0,
    });
  }
  return { blobs, pool };
}

export function controls(): Controls {
  return { heating: true, glow: 0, pushing: false, push: 0, shear: 0, waited: 0 };
}

/** The big button went down: even a quick tap gives a visible shove. */
export function pressPush(c: Controls): void {
  c.pushing = true;
  if (c.push < PUSH_TAP) c.push = PUSH_TAP;
}

export function releasePush(c: Controls): void {
  c.pushing = false;
}

/** One click of the dial; clockwise is positive. */
export function turnDial(c: Controls, delta: number): void {
  c.shear += delta * SHEAR_STEP;
  if (c.shear > 1) c.shear = 1;
  else if (c.shear < -1) c.shear = -1;
}

/**
 * Moves the lava by `dt` seconds. Fills `bumps` with its shape, as render() takes it: the bumps of the blobs and
 * their necks, then the pool. Returns how many bumps.
 *
 * The bar runs this slowly: values are kept in local variables, which are several times faster than properties.
 */
export function step(lava: Lava, c: Controls, dt: number, bumps: number[]): number {
  // It must get to 0 and to 1, not only near them: a lamp that has settled is still.
  const glow = c.glow + (c.heating ? dt / GLOW_ON : -dt / GLOW_OFF);
  c.glow = glow < 0 ? 0 : glow > 1 ? 1 : glow;
  c.waited += dt;
  if (c.waited >= FORCES_EVERY) {
    forces(lava, c, c.waited);
    c.waited = 0;
  }

  const blobs = lava.blobs;
  let n = 0;
  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i];
    const r = b.r;
    if (r === 0) continue;
    let x = b.x + b.vx * dt;
    let y = b.y + b.vy * dt;
    if (x < r) x = r;
    else if (x > W - r) x = W - r;
    // Blobs rest with their bottom just below the screen, or sink until their centre reaches the pool surface.
    let floor = H - r + 1;
    if (floor < FLOOR) floor = FLOOR;
    if (y < r - 1) y = r - 1;
    else if (y > floor) y = floor;
    b.x = x;
    b.y = y;

    const ry = b.ry;
    // A squashed blob keeps its edge on the floor or the top it is pressed against.
    bumps[n] = x;
    bumps[n + 1] = b.squash > 0.05 ? (y < H / 2 ? y - r + ry : y + r - ry) : y;
    bumps[n + 2] = b.rx;
    bumps[n + 3] = ry;
    bumps[n + 4] = b.heat;
    n += 5;

    // The neck. It is thinner the higher the blob pulls it, and sinks back into the pool once it snaps.
    const gap = FLOOR - y - r;
    let tip = b.neckY;
    if (b.attached && gap > 0) {
      b.neckX = x;
      b.neckY = tip = y + r - (gap < NECK_IN * r ? gap : NECK_IN * r);
    } else if (tip < FLOOR) b.neckY = tip += NECK_SINK * dt;
    const high = FLOOR - tip;
    if (high < NECK_MIN) continue;
    const span = NECK_MAX + NECK_IN * r;
    bumps[n] = b.neckX;
    bumps[n + 1] = FLOOR;
    bumps[n + 2] = r * (high < span ? NECK_WIDE - ((NECK_WIDE - NECK_THIN) * high) / span : NECK_THIN);
    bumps[n + 3] = high;
    // Not hot: a thin bump would be all core.
    bumps[n + 4] = 0;
    n += 5;
  }
  const count = n / 5;

  // The pool: the rows of wax and the heat of each cell. The forces move its wax in steps longer than these, so what
  // is drawn follows over a few of them, and gets there: a lamp that has settled is still.
  const pool = lava.pool;
  const wax = pool.wax;
  const shown = pool.shown;
  const heats = pool.heat;
  const follow = dt / FORCES_EVERY;
  const toRows = POOL_ROWS;
  for (let k = 0; k < POOLS; k++) {
    const real = wax[k];
    let show = shown[k];
    if (show !== real) {
      show += (real - show) * (follow < 1 ? follow : 1);
      if (show - real < 0.01 && real - show < 0.01) show = real;
      shown[k] = show;
    }
    const heat = heats[k];
    bumps[n] = show * toRows;
    bumps[n + 1] = heat > POOL_HOT ? POOL_HOT : heat;
    n += 2;
  }
  return count;
}

/**
 * The heater warms the pool; everything cools; warm blobs float. Bigger blobs change temperature slower.
 * The big button pushes blobs under it down and aside, and squashes those already at the bottom.
 * The dial drags the top of the lava sideways; in the closed lamp it comes back along the bottom, as one big eddy.
 * A ripe part of the pool buds a blob, which rises on a neck that stretches and snaps. Blobs merge when they meet,
 * and cold wax that lands melts back into the pool.
 */
function forces(lava: Lava, c: Controls, dt: number): void {
  let push = c.push;
  push += ((c.pushing ? 1 : 0) - push) * (c.pushing ? PUSH_ATTACK : PUSH_RELEASE) * dt;
  if (push < 0.01) push = 0;
  c.push = push;
  let shear = c.shear;
  shear -= shear * SHEAR_RELEASE * dt;
  if (shear > -0.01 && shear < 0.01) shear = 0;
  c.shear = shear;
  const heating = c.heating;
  const blobs = lava.blobs;
  const pool = lava.pool;
  const wax = pool.wax;

  meet(blobs, dt);

  const random = Math.random;
  const sin = Math.sin;
  const cos = Math.cos;
  const heatDt = HEAT * dt;
  const warmDt = heatDt * WARM;
  const coolDt = (heating ? COOL : COOL * COOL_OFF) * dt;
  const liftDt = LIFT * dt;
  const wanderDt = WANDER * dt;
  const dragX = 1 - DRAG_X * dt;
  const dragY = 1 - DRAG_Y * dt;
  const relax = 1 - SQUASH_RELAX * dt;
  const ease = SLUMP_EASE * dt;
  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i];
    let r = b.r;
    if (r === 0) continue;
    const x = b.x;
    const y = b.y;
    let vx = b.vx;
    let vy = b.vy;
    let temp = b.temp;
    // The squash relaxes, unless the slump or the push holds it. How flat they hold it must not depend on dt: the
    // lamp looks the same at every speed, and wax that has settled stays still.
    const squashed = b.squash;
    let squash = squashed * relax;
    let attached = b.attached;
    /** 1 / mass. */
    const light = 3 / r;
    const atTop = y <= r - 1;

    let more = b.more;
    if (heating && attached) {
      if (temp < RIPE) {
        // Cold wax melts into the pool. Its last pixel of radius goes at once.
        const area = r * r;
        const melts = area - MELT * dt < 1 ? area : MELT * dt;
        give(pool, x, melts, temp);
        r = Math.sqrt(area - melts);
        if (r === 0) {
          b.r = 0;
          b.attached = false;
          continue;
        }
      } else if (more > 0) {
        // A bud takes its wax from the cell that it is on and from the two beside that one. It is as big as it gets
        // when they have no more to give.
        const want = more < GROW * dt ? more : GROW * dt;
        const got = take(wax, ((x - POOL_FROM) / POOL_STEP + 0.5) | 0, want);
        r = Math.sqrt(r * r + got);
        more = got < want * 0.99 ? 0 : more - got;
        if (more < 0.01) more = 0;
        b.more = more;
        temp += warmDt * light;
      } else {
        // The heater sits under the middle, so at the sides wax that is leaving warms slower.
        const d = x * (2 / W) - 1;
        temp += heatDt * (1 - HEAT_SIDES * d * d) * light;
      }
    }
    // The top of the lamp is its coolest part.
    temp -= (atTop ? coolDt * COOL_TOP : coolDt) * temp * light;
    // A bud that cools is a lump of cold wax: the heater went off.
    if (more > 0 && temp < RIPE) b.more = more = 0;
    // Warm wax floats. On the pool it does once it is ripe.
    const lift = FLOAT_AT - temp;
    if (lift > 0 || temp >= RIPE || !attached) vy += lift * liftDt;
    vx += (random() - 0.5) * (temp < SET ? (temp / SET) * wanderDt : wanderDt);

    let pressed = 0;
    if (push > 0) {
      const d = (x - PUSH_X) / PUSH_SPREAD;
      pressed = push / (1 + d * d);
      const f = pressed * dt * light;
      vy += f * PUSH_DOWN;
      vx += d < 0 ? -f * PUSH_OUT : f * PUSH_OUT;
    }

    if (heating || shear !== 0) {
      const ax = x * (Math.PI / W);
      const ay = y * (Math.PI / H);
      const sx = sin(ax);
      const cx = cos(ax);
      const sy = sin(ay);
      const cy = cos(ay);
      if (shear !== 0) {
        const f = shear * SHEAR_FORCE * dt * light;
        vx += f * sx * cy;
        vy -= f * (H / W) * cx * sy;
      }
      if (heating) {
        // The heater drives a slow circulation: up over the middle, out along the top, down the sides, and back in along
        // the bottom, where it drags the wax on the pool towards the middle too. It turns twice as fast across as the dial's eddy.
        const f = FLOW * dt * light;
        vx -= (attached ? f * FLOW_POOL : f) * 2 * sx * cx * cy;
        if (!attached) vy += f * ((2 * H) / W) * (1 - 2 * sx * sx) * sy;
      }
    }

    const gap = FLOOR - y - r;
    let snapped = false;
    if (!attached) attached = gap <= 0;
    else if (gap > NECK_MAX) {
      attached = false;
      snapped = true;
    } else if (gap > 0) vy += NECK_PULL * gap * dt * light;
    else {
      // Cold wax slumps flat as it sinks onto the pool, fully once its centre reaches FLOOR. It takes a moment: wax
      // that joins other wax there changes temperature at once.
      let slump = SLUMP * (1 - temp / RIPE);
      if (slump > SLUMP_MAX) slump = SLUMP_MAX;
      const depth = -gap / r;
      if (depth < 1) slump *= depth;
      if (slump > squashed) {
        const eased = ease < 1 ? squashed + (slump - squashed) * ease : slump;
        if (eased > squash) squash = eased;
      } else if (slump > squash) squash = slump;
    }

    vx *= dragX;
    vy *= dragY;
    // A bud stays where it is.
    if (more > 0) vx = vy = 0;
    // Wax in the air bounces off the glass. Wax on the pool stops at it: a blob that bounces under a steady push
    // never comes to rest.
    if (x <= r) {
      if (vx < 0) vx = attached ? 0 : -vx;
    } else if (x >= W - r && vx > 0) vx = attached ? 0 : -vx;
    if (atTop) {
      if (vy < 0) vy = 0;
      // Hot wax pressed against the top slumps flat too, and rounds up again as it cools.
      let slump = SLUMP * (temp / FLOAT_AT - 1);
      if (slump > SLUMP_MAX) slump = SLUMP_MAX;
      if (slump > squashed) {
        const eased = ease < 1 ? squashed + (slump - squashed) * ease : slump;
        if (eased > squash) squash = eased;
      }
      if (r >= R_SPLIT && squash >= SPLIT_FLAT) {
        r = split(blobs, x, r, temp, b.heat, squash);
        // What it keeps is smaller, and stays against the top.
        b.y = r - 1;
      }
    }
    if (y >= (r > POOL_H + 1 ? FLOOR : H - r + 1)) {
      if (vy > 0) vy = 0;
      if (pressed * PUSH_SQUASH > squash) squash = pressed * PUSH_SQUASH;
    }

    // The blob stretches along its path, unless it is on a neck: that shapes it.
    let want = 0;
    if (!attached || gap <= 0) {
      want = (vy < 0 ? -vy : vy) / STRETCH_SPEED;
      if (want > STRETCH_MAX) want = STRETCH_MAX;
    }
    const across = ((vx < 0 ? -vx : vx) - DRIFT) / STRETCH_SPEED;
    if (across > 0) want -= across > STRETCH_MAX ? STRETCH_MAX : across;
    const tall = b.tall;
    let vtall = b.vtall;
    vtall += ((want - tall) * WOBBLE - vtall * WOBBLE_DAMP) * dt;
    if (snapped) vtall += SNAP_KICK;

    const heat = b.heat;
    if (heat < HEATS - 1 && temp >= HEAT_AT[heat]) b.heat = heat + 1;
    else if (heat > 0 && temp < HEAT_AT[heat - 1] * HEAT_SLACK) b.heat = heat - 1;

    b.vx = vx;
    b.vy = vy;
    b.r = r;
    b.temp = temp;
    b.squash = squash;
    b.attached = attached;
    const taller = tall + vtall * dt;
    b.tall = taller;
    b.vtall = vtall;
    b.rx = r * (1 - (taller > 0 ? 0.4 * taller : taller)) * (1 + 0.6 * squash);
    b.ry = r * (1 + (taller > 0 ? taller : 0.4 * taller)) * (1 - 0.45 * squash);
  }

  // The pool warms and cools. Of its ripe cells, the one with the most wax to spare over what its bud takes buds.
  const temps = pool.temp;
  const heats = pool.heat;
  const big = R_BIG * R_BIG;
  const less = (big - R_SMALL * R_SMALL) / (POOL_TOP - RIPE);
  let ripest = -1;
  let most = 0;
  let size = 0;
  for (let k = 0; k < POOLS; k++) {
    let temp = temps[k];
    if (heating) {
      // The heater sits under the middle.
      const d = (POOL_FROM + k * POOL_STEP) * (2 / W) - 1;
      temp += POOL_HEAT * dt * (1 - POOL_SIDES * d * d);
    }
    temp -= coolDt * temp;
    if (temp > POOL_TOP) temp = POOL_TOP;
    temps[k] = temp;
    const heat = heats[k];
    if (heat < HEATS - 1 && temp >= HEAT_AT[heat]) heats[k] = heat + 1;
    else if (heat > 0 && temp < HEAT_AT[heat - 1] * HEAT_SLACK) heats[k] = heat - 1;
    if (heating && temp >= RIPE) {
      const takes = big - less * (temp - RIPE);
      const over = spare(wax, k) - takes;
      if (over >= most) (most = over), (ripest = k), (size = takes);
    }
  }
  let bud: Blob | undefined;
  if (ripest >= 0) for (let i = 0; i < blobs.length; i++) if (blobs[i].r === 0) bud = blobs[i];
  if (bud) {
    // It starts small, on the cell or a little to one side, and takes the heat that it leaves with.
    const r = Math.sqrt(take(wax, ripest, R_BUD * R_BUD));
    let x = POOL_FROM + ripest * POOL_STEP + (random() - 0.5) * POOL_STEP * 0.8;
    if (x < R_BIG) x = R_BIG;
    else if (x > W - R_BIG) x = W - R_BIG;
    bud.x = x;
    bud.y = H;
    bud.vx = bud.vy = 0;
    bud.r = bud.rx = bud.ry = r;
    bud.temp = temps[ripest];
    bud.heat = heats[ripest];
    bud.squash = bud.tall = bud.vtall = 0;
    bud.attached = true;
    bud.neckX = x;
    bud.neckY = FLOOR;
    bud.more = size - r * r;
    temps[ripest] *= AFTER;
  }

  // Wax flows between each cell and the next: to the lower one and to the middle while the heater keeps it soft, with
  // the dial, which drags it along the bottom against the top of the lava, and away from the button. It takes its
  // temperature with it.
  if (heating || shear !== 0 || push > 0)
    for (let k = 0; k < POOLS - 1; k++) {
      let flow = 0;
      if (heating) {
        flow = LEVEL * dt * (wax[k] - wax[k + 1]);
        // The two cells in the middle pull at each other as hard, if there are two.
        if (2 * k + 2 < POOLS) flow += PULL * dt * (wax[k] - POOL_MIN);
        else if (2 * k + 2 > POOLS) flow -= PULL * dt * (wax[k + 1] - POOL_MIN);
      }
      if (shear !== 0) flow -= SLOSH * shear * dt * ((shear < 0 ? wax[k] : wax[k + 1]) - POOL_MIN);
      if (push > 0) {
        const d = (POOL_FROM + (k + 0.5) * POOL_STEP - PUSH_X) / PUSH_SPREAD;
        const f = (PUSH_POOL * push * dt) / (1 + d * d);
        if (d < 0) flow -= f * (wax[k + 1] - POOL_MIN);
        else if (d > 0) flow += f * (wax[k] - POOL_MIN);
      }
      const from = flow > 0 ? k : k + 1;
      const to = flow > 0 ? k + 1 : k;
      if (flow < 0) flow = -flow;
      if (flow > wax[from] - POOL_MIN) flow = wax[from] - POOL_MIN;
      if (flow <= 0) continue;
      temps[to] = (temps[to] * wax[to] + temps[from] * flow) / (wax[to] + flow);
      wax[to] += flow;
      wax[from] -= flow;
    }
}

/**
 * A blob pressed against the top, `squash` flat, pinches in two there. Returns the radius it keeps: `r` if no blob
 * is free.
 */
function split(blobs: Blob[], x: number, r: number, temp: number, heat: number, squash: number): number {
  let rest: Blob | undefined;
  for (let i = 0; i < blobs.length; i++) if (blobs[i].r === 0) rest = blobs[i];
  if (!rest) return r;
  const area = r * r;
  const goes = area * (1 - SPLIT_KEEP);
  r = Math.sqrt(goes);
  rest.r = Math.sqrt(area - goes);
  // The two start as one shape, and the new one goes more often to the side with more room: sent at glass that is
  // near, it comes back and they join again.
  const side = Math.random() < x / W ? -1 : 1;
  rest.x = x + side * (r + rest.r) * SPLIT_APART;
  rest.y = rest.r - 1;
  rest.vx = side * SPLIT_SLIDE;
  rest.vy = 0;
  rest.temp = temp;
  rest.heat = heat;
  rest.squash = squash;
  rest.tall = rest.vtall = 0;
  rest.rx = rest.r * (1 + 0.6 * squash);
  rest.ry = rest.r * (1 - 0.45 * squash);
  rest.attached = false;
  rest.neckY = FLOOR;
  rest.more = 0;
  return r;
}

/**
 * Blobs meet in the air, and lumps of cold wax meet on the pool. Wax is sticky: nearby blobs pull together. In the
 * air they merge once they overlap, if they move together. On the pool the smaller lump flows into the bigger one,
 * and so does wax that sinks onto a lump. Blobs too big to join, that meet too fast, or that meet one pressed against
 * the top, push each other away, as surface tension keeps them apart: only sideways on the pool and against the top.
 * Ripe wax on the pool meets nothing: it is a bud, or it is leaving.
 */
function meet(blobs: Blob[], dt: number): void {
  const count = blobs.length;
  const drain = DRAIN * dt;
  for (let i = 0; i < count; i++) {
    const a = blobs[i];
    let ar = a.r;
    if (ar === 0) continue;
    const attached = a.attached;
    if (attached && a.temp >= RIPE) continue;
    const big = attached ? R_POOL * R_POOL : R_MAX * R_MAX;
    let ax = a.x;
    let ay = a.y;
    let avx = a.vx;
    let avy = a.vy;
    let moved = false;
    for (let j = i + 1; j < count; j++) {
      const b = blobs[j];
      const br = b.r;
      const low = b.attached;
      if (br === 0 || (low && b.temp >= RIPE)) continue;
      const reach = (ar + br) * REACH;
      const dx = ax - b.x;
      if (dx > reach || dx < -reach) continue;
      const dy = ay - b.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > reach * reach || d2 === 0) continue;
      const wa = ar * ar;
      const wb = br * br;
      const w = wa + wb;
      const d = Math.sqrt(d2);

      const topA = ay <= ar - 1;
      const topB = b.y <= br - 1;
      const touching = d <= (ar + br) * MERGE_AT;
      const dvx = avx - b.vx;
      const dvy = avy - b.vy;
      moved = true;
      if (low !== attached) {
        // One is on the pool and one is not: they join once the one that sinks touches the other.
        if (!touching || w > R_POOL * R_POOL || (low ? avy : b.vy) <= 0) continue;
      } else if (topA || topB || w > big || (!low && touching && dvx * dvx + dvy * dvy > MERGE_DV * MERGE_DV)) {
        const f = (SPREAD * dt * (1 - d / reach) * 3) / d;
        const fy = attached || (topA && topB) ? 0 : f;
        avx += (dx * f) / ar;
        avy += (dy * fy) / ar;
        b.vx -= (dx * f) / br;
        b.vy -= (dy * fy) / br;
        continue;
      } else if (!touching) {
        const f = (COHESION * dt * 3) / d;
        avx -= (dx * f) / ar;
        avy -= (dy * f) / ar;
        b.vx += (dx * f) / br;
        b.vy += (dy * f) / br;
        continue;
      }
      if (low || attached) {
        // They move as one, and the smaller one gets smaller. Its last pixel of radius goes at once.
        avx = b.vx = (avx * wa + b.vx * wb) / w;
        avy = b.vy = (avy * wa + b.vy * wb) / w;
        const small = wa < wb ? a : b;
        const large = wa < wb ? b : a;
        let left = small.r - drain;
        if (left < 1) left = 0;
        const flows = small.r * small.r - left * left;
        const had = large.r * large.r;
        large.temp = (large.temp * had + small.temp * flows) / (had + flows);
        large.r = Math.sqrt(had + flows);
        small.r = left;
        ar = a.r;
        if (ar === 0) break;
        continue;
      }
      // The merged blob starts as long as the two were together, and wobbles round.
      const long = (dy < 0 ? -dy : dy) + ar + br;
      const wide = (dx < 0 ? -dx : dx) + ar + br;
      ax = (ax * wa + b.x * wb) / w;
      ay = (ay * wa + b.y * wb) / w;
      avx = (avx * wa + b.vx * wb) / w;
      avy = (avy * wa + b.vy * wb) / w;
      ar = Math.sqrt(w);
      a.x = ax;
      a.y = ay;
      a.r = ar;
      a.temp = (a.temp * wa + b.temp * wb) / w;
      if (b.squash > a.squash) a.squash = b.squash;
      a.tall = long > wide ? long / (2 * ar) - 1 : 1 - wide / (2 * ar);
      a.vtall = 0;
      b.r = 0;
    }
    if (moved) {
      a.vx = avx;
      a.vy = avy;
    }
  }
}
