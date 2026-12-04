// Runs the lava physics (src/lava.ts) on the computer at the bar's frame rate and Normal speed, and prints numbers, so
// physics changes can be tuned before trying them on the bar. Times are in real seconds.
//
// Usage: node tools/sim.ts <check> [runs]
//   life    per run: blob count and sizes, neck snaps, and the rows of wax in each cell of the pool, after 10 minutes
//           with the heater off for 25 s. Snaps that stop growing mean the lamp stalled.
//   pool    mean number of blobs in the air, on a neck, growing on the pool as buds, and resting on it; the time with
//           at most one in the air; blobs that leave the pool a minute, their sizes, and how many leave left of the
//           middle: half; the rows of wax and the temperature of the cells; bumps a frame; and how much wax the
//           lamp gained or lost: none.
//   clump   % of time blobs overlap sideways on the pool, against the top, or stack touching in a column.
//   dwell   median seconds per visit against the top and on the pool.
//   land    temperature and squash of blobs as they land on the pool.
//   heat    mean seconds a visit at each step of heat, coldest first: on the pool, on the way up, against the top, and
//           on the way down, and how far down wax gets dull. On the pool wax grows as a bud or melts, so its time
//           there is for each blob that leaves. The way down starts as soon as wax is off the top, and
//           it hangs there for 2 or 3 s before it moves half a row. Wax must stay at its brightest to the top, and
//           get dull early on the way down: it sinks because it is cold.
//   settle  blobs 30 s after the heater goes off.
//   spin    blobs every 10 s after spinning the dial 10 clicks/s for 4 s.
//   paths   % of rising and of falling blobs in the middle half of the lamp (50% = no preference).
//   still   frames sent per second in each 10 s after the heater goes off, with the app's waits between frames that
//           have nothing new. It must reach 0: cold wax is still, whatever the length of a step. Do 20 runs or more:
//           when a lamp does not rest, it can be one in four.
import { BLOBS, H, HEATS, POOL_H, POOL_STEP, W, controls, spawn, step, turnDial, type Blob, type Controls, type Pool } from "../src/lava.ts";
import { render, setup } from "../src/render.ts";

/** Seconds per frame measured on the bar, and the Normal speed setting. */
const TICK = 0.067;
const SPEED = 0.4;

/** As in src/main.ts, in seconds: the waits after a frame with nothing new, the time such a frame takes, and the longest step. */
const IDLE = 0.05;
const IDLE_MAX = 0.4;
const LOOK = 0.018;
const STEP_MAX = 0.15;

const bumps: number[] = [];

function run(seconds: number, each: (t: number, blobs: Blob[], c: Controls, pool: Pool, count: number) => void): void {
  const lava = spawn(BLOBS);
  const c = controls();
  for (let t = 0; t < seconds; t += TICK) {
    const count = step(lava, c, TICK * SPEED, bumps);
    each(t, lava.blobs, c, lava.pool, count);
  }
}

const alive = (blobs: Blob[]) => blobs.filter((b) => b.r > 0);
const atTop = (b: Blob) => b.y <= b.r - 1;
const inPool = (b: Blob) => b.attached && H - POOL_H - b.y - b.r <= 0;
/** Rows of the screen for the wax of a cell of the pool. */
const rows = (wax: number) => (wax * Math.PI) / POOL_STEP;
const pct = (n: number, of: number) => `${((100 * n) / of).toFixed(0)}%`;
const quantile = (xs: number[], q: number) => xs.sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))].toFixed(2);
const blob = (b: Blob) =>
  `${b.attached ? "@" : " "}x${b.x.toFixed(0).padStart(2)} y${b.y.toFixed(0).padStart(2)} r${b.r.toFixed(1)} sq${b.squash.toFixed(1)}`;

const checks: Record<string, (runs: number) => void> = {
  life(runs) {
    for (let i = 0; i < runs; i++) {
      let snaps = 0;
      let blobs: Blob[] = [];
      let wax: number[] = [];
      const was: boolean[] = [];
      run(600, (t, bs, c, pool) => {
        c.heating = t < 100 || t >= 125;
        bs.forEach((b, j) => {
          if (was[j] && !b.attached && b.r > 0) snaps++;
          was[j] = b.attached;
        });
        blobs = bs;
        wax = pool.wax;
      });
      console.log(`n=${alive(blobs).length} r=${blobs.map((b) => b.r.toFixed(1)).join(",")} snaps=${snaps} pool=${wax.map((w) => rows(w).toFixed(1)).join(",")}`);
    }
  },

  pool(runs) {
    let ticks = 0;
    const blobs = { air: 0, neck: 0, bud: 0, rest: 0 };
    let quiet = 0;
    let left = 0;
    let most = 0;
    let all = 0;
    let drift = 0;
    const sizes: number[] = [];
    const wax: number[] = [];
    const temps: number[] = [];
    for (let i = 0; i < runs; i++) {
      const was: boolean[] = [];
      const total = (bs: Blob[], pool: Pool) => bs.reduce((sum, b) => sum + b.r * b.r, 0) + pool.wax.reduce((sum, w) => sum + w, 0);
      let first = 0;
      let last = 0;
      run(600, (t, bs, _, pool, count) => {
        last = total(bs, pool);
        if (t === 0) first = last;
        if (t < 30) return;
        ticks++;
        all += count;
        if (count > most) most = count;
        let air = 0;
        bs.forEach((b, j) => {
          if (was[j] && !b.attached && b.r > 0) (sizes.push(b.r), (left += b.x < W / 2 ? 1 : 0));
          was[j] = b.attached && b.r > 0;
          if (b.r === 0) return;
          if (!b.attached) (air++, blobs.air++);
          else if (!inPool(b)) blobs.neck++;
          else if (b.more > 0) blobs.bud++;
          else blobs.rest++;
        });
        if (air <= 1) quiet++;
        if (ticks % 15 === 0) (wax.push(...pool.wax.map(rows)), temps.push(...pool.temp));
      });
      drift += Math.abs(last - first);
    }
    const mean = (n: number) => (n / ticks).toFixed(2);
    console.log(`blobs: in the air ${mean(blobs.air)}, on a neck ${mean(blobs.neck)}, buds ${mean(blobs.bud)}, resting on the pool ${mean(blobs.rest)}; at most one in the air ${pct(quiet, ticks)} of the time`);
    console.log(`leaving the pool: ${((sizes.length * 60) / (ticks * TICK)).toFixed(1)} a minute, r p10 ${quantile(sizes, 0.1)}, median ${quantile(sizes, 0.5)}, p90 ${quantile(sizes, 0.9)}; left of the middle ${pct(left, sizes.length)}`);
    console.log(`cells of the pool: rows of wax p5 ${quantile(wax, 0.05)}, median ${quantile(wax, 0.5)}, p95 ${quantile(wax, 0.95)}; temperature p10 ${quantile(temps, 0.1)}, median ${quantile(temps, 0.5)}, p90 ${quantile(temps, 0.9)}`);
    console.log(`bumps a frame: mean ${mean(all)}, most ${most}; wax gained or lost a run: ${(drift / runs).toFixed(3)}`);
  },

  clump(runs) {
    let ticks = 0;
    let pool = 0;
    let top = 0;
    let column = 0;
    for (let i = 0; i < runs; i++)
      run(300, (_, bs) => {
        ticks++;
        const a = alive(bs);
        let p = 0;
        let tp = 0;
        let cl = 0;
        for (let j = 0; j < a.length; j++)
          for (let k = j + 1; k < a.length; k++) {
            const A = a[j];
            const B = a[k];
            const dx = Math.abs(A.x - B.x);
            if (dx >= (A.r * (1 + 0.6 * A.squash) + B.r * (1 + 0.6 * B.squash)) * 0.8) continue;
            if (A.attached && B.attached) p = 1;
            else if (atTop(A) && atTop(B)) tp = 1;
            else if (dx < (A.r + B.r) * 0.4 && Math.abs(A.y - B.y) < A.r + B.r) cl = 1;
          }
        pool += p;
        top += tp;
        column += cl;
      });
    console.log(`time with overlap: pool ${pct(pool, ticks)}, top ${pct(top, ticks)}, stacked in a column ${pct(column, ticks)}`);
  },

  dwell(runs) {
    const tops: number[] = [];
    const pools: number[] = [];
    for (let i = 0; i < runs; i++) {
      const top: number[] = [];
      const pool: number[] = [];
      run(600, (_, bs) =>
        bs.forEach((b, j) => {
          if (b.r > 0 && atTop(b)) top[j] = (top[j] ?? 0) + TICK;
          else if (top[j]) (tops.push(top[j]), (top[j] = 0));
          if (b.r > 0 && inPool(b)) pool[j] = (pool[j] ?? 0) + TICK;
          else if (pool[j]) (pools.push(pool[j]), (pool[j] = 0));
        }),
      );
    }
    console.log(`top: median ${quantile(tops, 0.5)} s over ${tops.length} visits | pool: median ${quantile(pools, 0.5)} s over ${pools.length} visits`);
  },

  land(runs) {
    const temps: number[] = [];
    let squash = 0;
    for (let i = 0; i < runs; i++) {
      const was: boolean[] = [];
      run(600, (t, bs) =>
        bs.forEach((b, j) => {
          if (t > 10 && b.r > 0 && b.attached && !was[j] && b.more === 0) temps.push(b.temp);
          if (b.attached && b.squash > squash) squash = b.squash;
          was[j] = b.attached;
        }),
      );
    }
    const q = (p: number) => quantile(temps, p);
    console.log(`${temps.length} landings: temp p10 ${q(0.1)}, median ${q(0.5)}, p90 ${q(0.9)}; max squash in the pool ${squash.toFixed(2)}`);
  },

  heat(runs) {
    const parts = ["pool", "up", "top", "down"];
    const seconds = parts.map(() => new Array<number>(HEATS).fill(0));
    const visits = parts.map(() => 0);
    const dull: number[] = [];
    for (let i = 0; i < runs; i++) {
      const part: number[] = [];
      const was: number[] = [];
      const bright: boolean[] = [];
      run(600, (_, bs) =>
        bs.forEach((b, j) => {
          if (b.r > 0 && b.attached) seconds[0][b.heat] += TICK;
          // A merge or a split is the start of another trip.
          if (b.r === 0 || b.r !== was[j]) return void ((part[j] = -1), (was[j] = b.r));
          const p = part[j];
          const now = b.attached ? 0 : p === 0 ? 1 : p === 1 && atTop(b) ? 2 : p === 2 && !atTop(b) ? 3 : p;
          if (now !== p) (part[j] = now), visits[now]++;
          if (now > 0) seconds[now][b.heat] += TICK;
          if (now === 2) bright[j] = b.heat > 0;
          else if (now === 3 && bright[j] && b.heat === 0) (bright[j] = false), dull.push(b.y - b.r + 1);
        }),
      );
    }
    visits[0] = visits[1];
    parts.forEach((name, p) => console.log(`${name.padEnd(4)} ${seconds[p].map((s) => (s / (visits[p] || 1)).toFixed(1)).join(" ")}`));
    console.log(`dull from ${quantile(dull, 0.5)} rows under the top (median)`);
  },

  settle(runs) {
    for (let i = 0; i < runs; i++) {
      let blobs: Blob[] = [];
      run(70, (t, bs, c) => ((c.heating = t < 40), (blobs = bs)));
      console.log(alive(blobs).sort((a, b) => a.x - b.x).map(blob).join(" | "));
    }
  },

  paths(runs) {
    let up = 0;
    let upMid = 0;
    let down = 0;
    let downMid = 0;
    for (let i = 0; i < runs; i++)
      run(600, (_, bs) => {
        for (const b of bs) {
          if (b.r === 0 || b.attached || atTop(b)) continue;
          const mid = b.x > 18 && b.x < 54 ? 1 : 0;
          if (b.vy < -1) (up++, (upMid += mid));
          else if (b.vy > 1) (down++, (downMid += mid));
        }
      });
    console.log(`rising in the middle half ${pct(upMid, up)}, falling in the middle half ${pct(downMid, down)}`);
  },

  still(runs) {
    setup("#000000", "#FF1800");
    for (let i = 0; i < runs; i++) {
      const lava = spawn(BLOBS);
      const c = controls();
      const sent = new Array<number>(12).fill(0);
      let idle = IDLE;
      let wait = TICK;
      for (let t = 0; t < 150; t += wait) {
        c.heating = t < 30;
        const count = step(lava, c, Math.min(wait * SPEED, STEP_MAX), bumps);
        if (render(bumps, count, c.glow)) {
          if (t >= 30) sent[Math.floor((t - 30) / 10)]++;
          idle = IDLE;
          wait = TICK;
        } else {
          wait = idle + LOOK;
          if (idle < IDLE_MAX) idle *= 2;
        }
      }
      console.log(`frames/s after the heater goes off: ${sent.map((n) => (n / 10).toFixed(1)).join(" ")}`);
    }
  },

  spin(runs) {
    for (let i = 0; i < runs; i++) {
      let clicks = 0;
      let next = 10;
      run(61, (t, bs, c) => {
        if (t >= 10 && t < 14 && t * 10 >= 100 + clicks) (turnDial(c, 1), clicks++);
        if (t < next) return;
        next += 10;
        console.log(`t=${t.toFixed(0).padStart(2)} ${alive(bs).sort((a, b) => a.x - b.x).map(blob).join(" | ")}`);
      });
      console.log();
    }
  },
};

const [name, runs] = process.argv.slice(2);
const check = checks[name];
if (!check) {
  console.error(`Usage: node tools/sim.ts <${Object.keys(checks).join("|")}> [runs]`);
  process.exit(1);
}
check(Number(runs ?? 3));
