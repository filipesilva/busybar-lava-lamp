import manifest from "./appmeta/manifest.json";
import settings from "./appmeta/settings.json";
import { loadValues } from "@shared/settings";
import { BLOBS, W, controls, pressPush, releasePush, spawn, step, turnDial } from "./lava.ts";
import { imageText, render, setup } from "./render.ts";

const APP = manifest.id;
const DRAW_URL = `http://${__BUSY_ADDR__}/api/display/draw`;
/** With nothing new to draw, look again after this long, then after twice as long each time: a cold lamp is still. */
const IDLE_MS = 50;
const IDLE_MAX_MS = 400;
/** Log the frame rate and where the time goes every STATS_MS, for tuning on the device. */
const STATS = false;
const STATS_MS = 5000;
const ERROR_BACKOFF_MS = 1000;
const ERROR_BACKOFF_MAX_MS = 8000;

/** "version" in settings.json. */
const SETTINGS_VERSION = 7;
/** Defaults for the settings, as #RRGGBB. */
const BG = "#000000";
const FG = "#FF1800";
const SPEED = 0.4;
const CLOCK = "24h";

/** A setting colour as #RRGGBB. "random" picks one of the field's colours. */
function color(field: "foreground" | "background", value: unknown, fallback: string): string {
  if (value === "random") {
    const options = settings.fields[field].options.filter((o) => o.value !== "random");
    value = options[Math.floor(Math.random() * options.length)].value;
  }
  return typeof value === "string" && /^#[0-9A-Fa-f]{6}/.test(value) ? value.slice(0, 7) : fallback;
}

/** The colours of the clock, as #RRGGBBAA: white lets some of the lava through, and black is a pixel that is off. */
const CLOCK_WHITE = "#FFFFFFA0";
const CLOCK_BLACK = "#000000FF";

/** The local time at `minute` (minutes since the epoch), top right over the lava. The font pads its glyphs: this leaves 1 px above and 2 px to the right. */
function clock(minute: number, hour12: boolean, rgba: string): string {
  const now = new Date(minute * 60000);
  const h = now.getHours();
  const m = now.getMinutes();
  const text = `${hour12 ? h % 12 || 12 : h}:${m < 10 ? "0" : ""}${m}`;
  return `{"id":"clock","type":"text","text":"${text}","font":"superscript","color":"${rgba}","x":${W - 1},"y":-1,"align":"top_right","z_index":4}`;
}

const BODY = `{"application_name":"${APP}","priority":50,"elements":[`;
/** The firmware looks for each key from the start of the element, so the long one goes last. */
const LAVA = `{"id":"lava","type":"xpmbitmap","x":0,"y":0,"z_index":0,"timeout":0,"display":"front","align":"top_left","opacity":100,"display_until":"0","data":"`;
/** The request up to the image, when it has no clock. And after the image: the end of its element and of the request. */
const HEAD = BODY + LAVA;
const TAIL = `"}]}`;

function main(): void {
  const report = (err: unknown) =>
    console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

  const lava = spawn(BLOBS);
  const ctl = controls();
  const bumps: number[] = [];
  let speed = SPEED;
  /** "24h", "12h" or "off", as in settings.json. */
  let clockMode = CLOCK;
  let clockColor = CLOCK_WHITE;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** How long to wait when there is nothing new to draw, and whether `timer` is that wait. */
  let idle = IDLE_MS;
  let idling = false;
  let last = Date.now();
  /** The request body for the next frame, or "" when it has nothing new to draw. */
  let next = "";
  /** The screen may not show the last frame sent: send everything again. */
  let lost = true;
  let backoff = 0;
  let clockMinute = -1;

  let frames = 0;
  let looks = 0;
  let stepMs = 0;
  let renderMs = 0;
  let sendMs = 0;
  let statsAt = last;

  /** Moves the lava and draws it into `next`. */
  function prepare(): void {
    const start = Date.now();
    const count = step(lava, ctl, Math.min(((start - last) / 1000) * speed, 0.15), bumps);
    last = start;
    const stepped = STATS ? Date.now() : 0;
    const changed = render(bumps, count, ctl.glow);

    const minute = (start / 60000) | 0;
    const time = clockMode !== "off" && minute !== clockMinute;
    if (time) clockMinute = minute;
    if (changed || lost)
      next = imageText(time ? `${BODY}${clock(minute, clockMode === "12h", clockColor)},${LAVA}` : HEAD, TAIL);
    else next = time ? `${BODY}${clock(minute, clockMode === "12h", clockColor)}]}` : "";
    if (STATS) {
      looks++;
      stepMs += stepped - start;
      renderMs += Date.now() - stepped;
    }
  }

  // The handlers are made once: making them, and a promise for each, on every frame costs milliseconds.
  function failed(err: unknown): void {
    // The screen may be held by a higher priority app, e.g. right after launch or during a BUSY session: redraw everything once it is back.
    report(err);
    backoff = backoff ? Math.min(backoff * 2, ERROR_BACKOFF_MAX_MS) : ERROR_BACKOFF_MS;
    lost = true;
    clockMinute = -1;
    if (!stopped) timer = setTimeout(frame, backoff);
  }

  function drawn(res: Response): void {
    if (!res.ok) {
      failed(new Error(`draw HTTP ${res.status}`));
      return;
    }
    backoff = 0;
    frame();
  }

  /** Draws a frame and sends it. It runs again when the bar has answered, so there is one request at a time. */
  function frame(): void {
    timer = undefined;
    idling = false;
    if (stopped) return;
    try {
      prepare();
      if (next === "") {
        timer = setTimeout(frame, idle);
        idling = true;
        if (idle < IDLE_MAX_MS) idle *= 2;
        return;
      }
      idle = IDLE_MS;
      const start = STATS ? Date.now() : 0;
      lost = false;
      void fetch(DRAW_URL, { method: "POST", body: next }).then(drawn, failed);

      if (!STATS) return;
      frames++;
      const now = Date.now();
      sendMs += now - start;
      if (now - statsAt < STATS_MS) return;
      console.info(
        `${APP}: ${((frames * 1000) / (now - statsAt)).toFixed(1)} frames/s, step ${(stepMs / looks).toFixed(1)} ms, ` +
          `render ${(renderMs / looks).toFixed(1)} ms, fetch ${(sendMs / frames).toFixed(1)} ms, ` +
          `wait ${((now - statsAt - stepMs - renderMs - sendMs) / frames).toFixed(1)} ms`,
      );
      frames = looks = stepMs = renderMs = sendMs = 0;
      statsAt = now;
    } catch (err) {
      failed(err);
    }
  }

  void loadValues(APP, SETTINGS_VERSION)
    .catch((err) => {
      report(err);
      return null;
    })
    .then((values) => {
      if (stopped) return;
      speed = Number(values?.speed) || SPEED;
      if (values?.clock === "12h" || values?.clock === "off") clockMode = values.clock;
      if (values?.clock_color === "black") clockColor = CLOCK_BLACK;
      setup(color("background", values?.background, BG), color("foreground", values?.foreground, FG));
      last = Date.now();
      frame();
    })
    .catch(report);

  const unbind = listen("input", (event) => {
    if (stopped) return;
    if (event.key === "back") {
      if (event.action !== "short") return;
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      setTimeout(unbind, 0);
      return;
    }
    if (event.key === "encoder") turnDial(ctl, event.delta);
    else if (event.key === "ok") {
      if (event.action !== "short") return;
      ctl.heating = !ctl.heating;
    } else if (event.key === "start") {
      // The press and release edges matter here: the lava is pushed for as long as the button is held.
      if (event.action === "press") pressPush(ctl);
      else if (event.action === "release") releasePush(ctl);
      else return;
    } else return;
    // A still lamp looks again at once.
    if (!idling) return;
    clearTimeout(timer);
    idle = IDLE_MS;
    frame();
  });
}

main();
