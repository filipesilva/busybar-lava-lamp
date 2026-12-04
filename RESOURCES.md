# Resources

Where to look when building this app, most authoritative first.

The test device runs firmware `1.5.1` (commit `2847aa03`), HTTP API `27.16.0`, at `http://10.0.4.20` over USB.

## 1. The device

The source of truth for the firmware it runs.

- `GET http://10.0.4.20/api/version`: API version (`{"api_semver":"27.16.0"}`).
- `GET http://10.0.4.20/api/status`: firmware version, commit hash, battery and so on.
- `http://10.0.4.20/openapi.yaml`: the full HTTP API spec for this firmware. `http://10.0.4.20/docs/` is the same spec in Swagger UI.
- `GET http://10.0.4.20/api/screen?display=0`: what the front screen shows now. The body is base64 of raw 72×16 BGR (3456 bytes), even though the content type says `image/bmp`. Use it to check what a frame looks like on the device. busy-lib wraps it as `displayScreenFrameGet`.

### Testing on the device

Each step below was tried on the device.

1. `npm run build && npm run app:install && npm run app:run`
2. `POST /api/input?key=<key>` presses a key. The firmware sends a press and then a release, so the app gets `press`, `release` and `short`. `long` and `repeat` cannot be sent this way. In the app:
   - `ok`, `start` and `back` arrive as themselves;
   - `up` arrives as `encoder` with `clockwise` and `delta: 1`;
   - `down` arrives as `encoder` with `counterclockwise` and `delta: -1`.
3. `GET /api/screen?display=0` gets a screenshot. The body is base64 of raw 72×16 BGR (3456 bytes). Convert it to a PNG to view it.
4. Read the logs:
   - `POST /api/log_dump?filename=<name>` writes the in-memory log to `/ext/<name>.txt`;
   - `GET /api/storage/read?path=/ext/<name>.txt` reads it;
   - `DELETE /api/storage/remove?path=...` deletes the file afterwards.

   `console.*` output has the `[JsConsole]` tag, and `[JsRunner]` shows script start and errors. The log is shared with the whole firmware, so filter by tag.
5. `npm run app:stop`, or `POST /api/apps/quit`, quits the app. After a quit with `back` the launcher stays open and shows the name of the app with Start and Setup: check for that on the screen. The log has no line for it, and the quit call still answers 200.

### Tools

`tools/` holds helpers for tuning the app. They run on the computer, not on the bar, and the build does not include them.

- `node tools/sim.ts <check> [runs]` runs the physics in `src/lava.ts` at the bar's frame rate and Normal speed, and prints numbers: `life` (blob count, snaps, the wax in the pool; stalls), `pool` (blobs in the air and on the pool, how many leave it a minute, its wax and temperature, bumps a frame, wax gained or lost), `clump` (overlapping and stacked blobs), `dwell` (time at the top and on the pool), `land` (temperature and squash on landing), `heat` (time at each step of heat in each part of a trip, and how far down wax gets dull), `settle` (heater off), `spin` (after the dial), `paths` (where blobs rise and fall), `still` (frames sent after the heater goes off). The header of the file says what each prints. Add a check when a new behaviour needs measuring.
- `node tools/field.ts <mode>` is for the renderer in `src/render.ts`. The header of the file has the arguments.
  - `check [frames]` compares it with a plain renderer that visits every pixel. Every level must be equal: for random hills, for the worst cases, and for lists of hills that change slowly, with the lamp lit to every step. It also checks the colours of each step. Run it after any change to the renderer.
  - `lamp out.png [frames] [seconds between]` runs the physics and the renderer on the computer and stacks the frames in one PNG. Use it to see a change to the look before trying it on the bar. It takes the background and lava colours too.
  - `png out.png` draws a few fixed scenes with the LED look, and `time` times the renderer on the computer.
- `node tools/sheet.mjs out.png [frames] [interval_ms] [scale]` takes screenshots over time and stacks them in one PNG.
- `node tools/led.mjs out.png` takes one screenshot and draws it as round LEDs, like the web dashboard. The README images use this look.
- `node tools/colours.mjs outdir [candidates]` makes the README colour images: it runs the app with each lava colour and each background, saves a few LED frames of each and a contact sheet, then restores the settings. Pick a frame per colour and copy it into `media/colours/`.
- `node tools/gif.mjs out.gif seconds [hz]` records the screen as an animated GIF with the LED look, at the real speed. Polling at 15 Hz catches about 11 of the app's 12 to 13 frames a second and slows it by about 5%. Polling faster catches fewer. Needs ffmpeg.
- `node tools/grid.mjs out.png columns in.png...` joins LED images into one grid with no gaps. The README colour grids are `media/lava-colours.png` and `media/backgrounds.png`, built from `media/colours/` in the order of `settings.json`.
- `tools/log.sh [pattern] [lines]` prints matching lines from the bar's log.
- `node tools/icons.mjs` draws the app icons into `src/appmeta/`: the 8×8 colour front icon and the 11×11 greyscale back icon. Edit the blobs and colours in the script, not the PNGs.
- `STATS` in `src/main.ts`: set it to `true` to log frames/s and the average time of each part of a frame every 5 s: the physics (`step`), the drawing (`render`), the `fetch` call, and the wait for the bar's answer. Read them with `tools/log.sh frames/s`. The build drops this code while it is `false`.

The device tools use `BUSY_ADDR`, `10.0.4.20` by default.

The loop that worked: reproduce or tune a physics change with `tools/sim.ts` first, as many runs are cheap and the numbers are comparable, and look at it with `tools/field.ts lamp`. Then build, install and run on the bar, check the look with `tools/sheet.mjs` (for example, around a key press sent with `/api/input`), and check `tools/log.sh` for errors.

`console.log` is logged at debug level, which the log buffer does not keep. Use `console.info` or `console.error`. Their lines are tagged with the app id (see `applications/system/js_app_launcher/scenes/js_app_launcher_scene_run.c`).

### README media

The images in `media/` are made on the bar with the tools above, at the default settings (red lava, black background, Normal speed, white 24-hour clock) unless said otherwise. Set them in the web interface, or with `PUT /api/apps/settings?app_id=io.filipesilva.lava-lamp` and a body like `{"version":6,"values":{"foreground":"#FF1800","background":"#000000","speed":"0.4","clock":"24h","clock_color":"white"}}` (the version is the one in `settings.json`). New values apply when the app starts again. The app starts cold: give the lava 30 s after launch to fill the lamp.

- **Colour grids** (`lava-colours.png`, `backgrounds.png`): `node tools/colours.mjs <dir>` sets the colours itself, with the clock off. Pick a frame per colour from `<dir>/sheet.png`, copy it into `media/colours/` without the `-<i>`, and rebuild both grids with `tools/grid.mjs`, 3 columns, in the order of `settings.json`. The black background uses `lava-red.png`.
- **Black clock** (`clock-black.png`): white lava, the dark red background and the black clock (`"foreground":"#FFFFFF"`, `"background":"#500000"`, `"clock_color":"black"`). Take frames with `node tools/led.mjs <file>` and keep one where lava is behind part of the clock and every digit can be read. The one in the repo has the 12-hour clock, for four digits just after midnight.
- **Running** (`running.gif`): `node tools/gif.mjs media/running.gif 15`.
- **Controls** (`push.gif`, `shear.gif`, `heater.gif`): with the clock off, so that only the lava changes. Send the settings above with `"clock":"off"`, start the app again, and put `"24h"` back when done.
- **Push** (`push.gif`): needs a person, because `/api/input` can only tap, and taps are too short to show the push. Record 25 s with `node tools/gif.mjs push-take.gif 25` while someone holds the big button for 5 s, starting about 3 s in. Then trim to the press and the wave after it, re-encoding with the same filters as `tools/gif.mjs`:

  ```sh
  ffmpeg -ss 3 -t 17 -i push-take.gif -vf "split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" -fps_mode passthrough -loop 0 media/push.gif
  ```

- **Shear** (`shear.gif`): record 12 s and click the dial 8 times clockwise 2 s in:

  ```sh
  (sleep 2; for i in 1 2 3 4 5 6 7 8; do curl -s -X POST "http://10.0.4.20/api/input?key=up" >/dev/null; sleep 0.12; done) &
  node tools/gif.mjs media/shear.gif 12; wait
  ```

- **Heater** (`heater.gif`): record 38 s, press OK 2 s in to turn the heater off and again 12 s later to turn it back on. The wax is on the pool 9 s after the first press, and the first blob leaves it 16 s after the second:

  ```sh
  (sleep 2; curl -s -X POST "http://10.0.4.20/api/input?key=ok" >/dev/null; sleep 12; curl -s -X POST "http://10.0.4.20/api/input?key=ok" >/dev/null) &
  node tools/gif.mjs media/heater.gif 38; wait
  ```

Record a few takes and keep the one where most blobs are in the air. Check a GIF quickly by pulling out frames: `ffmpeg -i x.gif -vf "select='eq(n\,10)+eq(n\,60)',tile=1x2" -frames:v 1 x.png`.

The catalog screenshots in `screenshots/` are raw frames, 72×16, not the LED look. `node tools/sheet.mjs screenshots/1.png 1 0 1` saves one. The three with a clock have the 12-hour clock, for the same reason.

### Measured on the device

JerryScript is an interpreter and is slow. These are microbenchmarks on firmware 1.5.1, in a function with local variables, without the cost of the loop around them:

| Operation | Cost |
| --- | --- |
| Empty `for` loop iteration | ~4 µs |
| `+`, `&`, shift or compare of whole numbers | ~1–4 µs |
| `+`, `*` or `/` of numbers that are not whole | ~6–9 µs |
| Plain array: read / write | ~2 µs / ~5 µs |
| Typed array: read / read and write | ~12 µs / ~25 µs |
| Read and write of a property, a module variable or a closure variable | ~15–18 µs |
| Function call | ~14 µs |
| `Math.sqrt`, `Math.sin`, `Math.floor`, `Math.random`, `Date.now` | ~40–50 µs |
| `Math.sqrt` through a local `const sqrt = Math.sqrt` | ~17 µs |
| BigInt `+`, `&`, `\|`, `^`, `<<`, `>>` on 100-bit numbers | ~20 µs, ~40 µs in the running app |
| The same on 5040-bit numbers (14 of the 16 rows of a field of the renderer) | ~40–70 µs, ~70–170 µs in the running app |
| BigInt `*`, 5040 bits by 32 bits | ~120 µs |
| … for each further 32 bits of the shorter number that are not all zero | + ~25 µs |
| `toString(32)` of a 360-bit BigInt (a row of pixels) | ~190 µs |
| `join` of 17 strings into the 1.9 KB request body | ~0.5 ms, ~1.7 ms in the running app |

`Date.now()` counts in steps of about 4 ms: time a few hundred runs of anything short.

And the draws:

| Operation | Cost |
| --- | --- |
| `fetch()` of a draw, the call itself | ~4.5 ms |
| The bar's answer to a full-screen `xpmbitmap` draw with 31 colours | ~32 ms after the call |
| Each colour of an `xpmbitmap` | ~0.12 ms |
| A full screen of pixels in the 32nd colour, not the 1st | + ~9 ms |
| `POST display/draw`, 1 rectangle | ~28 ms (~18 ms on 1.3.1) |
| `POST display/draw`, 12 rectangles (including `JSON.stringify`), on 1.3.1 | ~75 ms |
| A full-screen `xpmbitmap` draw through busy-lib 0.21 `DisplayDraw`, on 1.3.1 | ~72 ms (~39 ms with raw `fetch`) |

Why they cost that:

- A number that is not whole lives on the heap, so every such result is an allocation. Small whole numbers do not.
- A local variable is a slot in a register. Anything else is a lookup by name.
- The build writes most constants into the code that uses them, as plain numbers, but none that is declared after a constant that is not a number. With an array in the middle of the constants of `src/lava.ts`, every constant after it stayed a variable of the module, 49 in place of 15, and `step` took 1 ms longer. So a constant that is not a number goes after the last one that is. A division that does not come out whole is not a number either: the build leaves `66 / 5` as it is written, so that one is written as `13.2`. To check, count the variables at the start of the built file: `tar -xzOf dist/io.filipesilva.lava-lamp.tgz io.filipesilva.lava-lamp/scripts/lava.js | head -c 400`.
- Every BigInt result is an allocation too. The allocator walks its list of free blocks from the lowest address to the first that fits, and frees walk it again. The running app leaves many small free blocks, mostly from the objects each `fetch` makes, so the same operation costs about twice what it does in a fresh heap. Count operations, not bits.
- A multiplication goes through all of the longer number once for each 32 bits of the shorter one that are not zero.
- `toString` divides the whole number once for each digit, so it grows with the square of the length: a field of 14 rows as one number would take about 25 ms. A row is about where the fixed cost and the divisions are equal.
- The firmware reads each colour line of an XPM with `sscanf`, and looks through the colours in order for every pixel (`lib/xpm/xpm.c`), so the common ones go first.

Avoid per-pixel work in JS. An empty loop over the 1152 pixels takes 5 ms, and building a frame's text pixel by pixel took 60 ms at best (`String.fromCharCode.apply` on a typed array, on 1.3.1), before any drawing. `src/render.ts` keeps the whole frame in three BigInts, one 15-bit lane per pixel, so that every operation works on all pixels at once: about 200 BigInt operations a frame, up to 57 of them for the pool.

What did not help, so that nobody tries it again without a new reason:

- Working on the next frame while the bar draws the last one. The draw needs the processor too: the frame rate stayed the same and the code got harder.
- Keeping each blob's hill between frames and only making the ones that changed. About 40% were kept at Normal speed, but the kept numbers break up the heap, every allocation got slower, and the frame time did not change.
- Keeping the sum of the hills of the pool between frames, and changing only the hills of the cells that changed: about 23 BigInt operations a frame in place of 57. The frames were the same, on the bar too, and on the same lamp `render` took 4.0 ms less: half a frame a second. But it is 76 more lines, 3 KiB more of tables and three numbers kept alive, and it failed in an 88 KiB heap, where the plain pool runs.
- Filling the small free blocks of the heap once at the start. Allocations got twice as fast, for a few seconds, until the app made new ones.
- Filling them for the whole run, with 128 numbers kept alive, or holding a block of 24 KiB while `setup()` runs so that the tables come after it. Multiplying a row went from about 55 µs to 25 µs in a test, and the frames did not get faster.

### Frame budget

The app makes one frame at a time: it moves the lava, draws it, sends it, and starts the next frame when the bar answers. So there is one request at a time, and no frame is made that is not shown. The physics steps by the real time that passed, so a slow frame does not slow the lava.

With up to 8 blobs at Normal speed on `1.5.1`, a frame takes about 79 ms, 12 to 13 frames a second:

| Part | Time | What |
| --- | --- | --- |
| `step` | ~11 ms | Moves the blobs, their necks and the pool on every frame. The forces are most of the work, and run once every 60 ms of lava time: every second or third frame at Normal speed. |
| `render` | ~35 ms | ~1.8 ms for the hill of each blob and each neck, about 8 a frame, ~9.5 ms for the 6 hills of the pool, ~3 ms to cut the field into levels and light it, ~5 ms to split it into rows and write the ones that changed as text, ~1.5 ms to join the request body. |
| `fetch` | ~3.5 ms | The call. |
| wait | ~29 ms | Until the bar answers. Nothing in the app changes this. |

These are means of three runs of 2.5 minutes, without their first 30 s. A 5 s window can be 2 frames a second away from them, and a run half a frame: the time goes with how many blobs are in the air. Before the pool a frame took about 67 ms, 14 to 15 frames a second: 7 ms for `step` and 26 ms for `render`. Drawing the pool is most of the difference: the same lamp took 35.7 ms for `render` with it and 26.2 ms with no pool drawn. The rest is its physics, and more wax in the lamp. Before that, with each blob drawn as a rounded rectangle, it was 9–13 frames a second.

To compare two versions, both must draw the same lamp: the time goes with the blobs in the air, and no two runs have the same ones. Build each from a copy of the tree, with `STATS` on and three changes to `src/main.ts`: a seeded `Math.random`, a step of `0.067 * speed` in place of the measured time, and statistics every 75 frames in place of every 5 s. Runs of one build then agree to about 0.2 ms a frame. Two builds do not: a change that should cost nothing can move `render` by 1 to 3 ms, as 11 more local names at its start did. The cost of an allocation goes with what is where in the heap. A smaller difference between two builds means nothing.

The heater does not switch the light: `glow` in the controls goes from 0 to 1 in 1 s of lava time and back in 1.6 s, and the renderer draws it in 16 steps. A step has its own light from below, and its own colours for the wax over the cold level. The colours go with every frame anyway, so a lamp that is lit or dark draws as fast as before. Only a new step costs: 11 colour lines and one field of light.

Wax is drawn in six steps of heat, from the temperatures in `HEAT_AT` in `src/lava.ts`. They are around the temperature at which wax starts to sink, so that the colour shows why wax moves. A blob gets to the top at about twice that temperature and is heavier than the liquid about 2 s later, but it is slow to start: it needs another 2.4 s to move half a row, and 3.3 s to move one. The steps are in that time. Wax is at its brightest to the top and for a second there, then loses a step every 1 to 1.5 s, and is dull two to three rows down. With the steps spread down to the temperature at which wax lands, it got dull only 5 rows down. `node tools/sim.ts heat` prints the times and the row.

A hotter hill is a higher one, so fewer of them fit in a lane of the field. The pool at its hottest and highest has a part of every lane, whatever it holds. Over it there is room for 12 cold bumps on one pixel, or 8 of the hottest. When a frame has more, the renderer adds up the weights for each lane of three pixels, and draws no bump hotter than fits there. In the simulator it looks at the lanes in about 0.1% of the frames, and all the bumps fit. With the dial turned for 4 s and the button held for 3 s in every 30 s, it looks in 0.2 to 0.3%, and in 20,000 minutes it drew no bump colder: the fullest lane held 11.5 cold bumps, and up to 12.5 at the other speeds. Only a relight can fill a lane, as the first blobs leave together then: with a stir at that moment a lane ran over in 5 of 1000 relights or fewer, at any speed. The renderer drew bumps colder for a moment, and left none out. `node tools/field.ts check` draws the fullest pool under the most bumps: a lane that runs over shows as a wrong level.

The heap: the app ran for 2.5 minutes in 88 KiB, with the heater turned off and on, and it failed in 80 KiB (`Cannot allocate memory for a BigInt value`, then it tries again as after any failed frame). Before the pool it ran in 80 KiB. The default 128 KiB is kept. The largest part is what the renderer keeps: about 35 KiB, counted from the lengths. Its tables are 26 KiB, 4 KiB of them for the pool. Its masks and other long numbers are 7 KiB, and the rows and the text of the last frame 2 KiB.

When a frame comes out the same as the last one, nothing is sent, and the app looks again after 50 ms, then 100 ms, up to 400 ms. A look that finds nothing new takes about 25 ms: 6 ms for `step` and 19 ms for `render`, which draws the pool on every look. With the heater off the wax sets in the pool in about 30 s, and after that nothing is sent but the clock. Any input wakes the app at once.

For the lamp to go still, nothing in the physics may depend on the length of a step once the wax has settled, and nothing may bounce. A lump of cold wax at the glass bounced off it for ever, until wax on the pool was made to stop there. What is drawn of the pool follows its wax over a few frames, and must get there, not only near. With the heater off the pool does not flow: cold wax stays where it is. `node tools/sim.ts still` runs the frame loop with these waits and prints the frames sent after the heater goes off: it must reach 0. Do 20 runs or more: only one lamp in four showed it.

The pool is drawn about one pixel high between the lumps, so only what a blob does shows there. What did not help: a flow between the cells that gathers wax where the pool is hot, or where it is ripe and full, and a colour for each cell that follows its heat. Neither changed a number of `node tools/sim.ts pool` or a picture. A lamp keeps the wax that it starts with: 6 cells of `POOL_START` and 2 lumps of `R_LUMP`, 121 in all as radii squared, the same in every lamp. More wax goes into more blobs, until all 8 are in use: now they are for a third of the time. Bigger buds make fewer blobs of the same wax: fewer bumps to draw, and more room in the lanes. But the pool then gives its wax in bigger parts, and the air is at times emptier: at most one blob is off the bottom for 0.1% of the time with `R_BIG` 3.8, 0.4% with 4.2, and 0.7% with 4.4. And a bud takes only what the cells around it can spare: with 4.4 or with 4.6, nine buds in ten are under 4.2. A pool that warms slower where it holds more wax stops budding: the wax gathers in the middle and stays cold.

The app starts as a lamp that was off for a while: cold wax on the bottom, most of it in two lumps. At Normal speed the first blob leaves after 15 s, and from 30 s the lamp is about as full as it stays. At the slowest speed that is 30 s and about a minute. Two lumps melt at about 3 units of wax a second at Normal speed, which is what the running lamp sends up, so the first blobs come one after another. From four lumps of the same wax they left together, and in the next half minute the air was nearly empty for a third of the time. The cells must start low too: with `POOL_START` 10 it was a tenth of the time. A relight is like the start from four lumps: the wax is in 3 to 5 lumps then, and for a quarter of the second half minute the air is nearly empty. With the heater off from the start nothing moves and nothing is sent: `spawn` makes a lamp at rest.

Check the times with `STATS` after any change to the physics, the blob count or the drawing.

## 2. Firmware repo: `../busybar-firmware`

The reference for the JS runtime. The checkout is on `dev`, and release tags are not always on `dev`. To read what the device runs, use `git show 1.5.1:<path>`. To see what changed since then, use `git log 1.5.1..origin/dev -- applications/services/js_runner applications/services/web_server/openapi`.

- `documentation/JavaScript Applications.dox.md`: **the JS app reference.** It covers package layout, the manifest and settings schemas, the HTTP endpoints an app may call, input events and Back behaviour. It is published at https://developer.busy.app/javascript-applications.html.
- `applications_js/AGENTS.md`, `applications_js/README.md`: agent rules and the install, launch and quit HTTP calls. Since `1.5.1`, `AGENTS.md` also has design guidelines: screens, controls, text, fonts, motion and app icons.
- `applications_js/app.busy.js_example/`: a minimal app in plain JS.
- `applications/services/js_runner/`: the runtime itself. This is the ground truth for which globals exist and how they behave:
  - `js_input.c`: `listen`
  - `js_interval.c`: the timers
  - `js_fetch*.c`, `js_request.c`, `js_response.c`, `js_headers.c`, `js_url.c`: fetch
  - `js_local_storage.c`: `localStorage`
  - `js_console.c`: console
  - `js_stubs.c`: `AbortController`, `DOMException` and `FormData`, which are stubs only
- `applications/services/front_display/front_display_driver.c`: the front display raises each colour channel to the power 2.8, or 2.5 at the lowest brightness. So 0.8 of a colour is about half the light, and a PNG on a monitor shows the middle tones brighter than the LEDs do.
- `lib/jerryscript.scons`: the JerryScript feature flags. Enabled: typed arrays, Proxy, BigInt, WeakRef, containers and modules. Disabled: `Reflect`, Annex B, and Unicode case conversion.
- `applications/services/web_server/openapi/*.yaml`: the API spec as source, split by area.
- `documentation/File Formats.dox.md` and `lib/anim_file/anim_file_format.h`: the `.anim` format.
- `scripts/seq2anim.py`: turns a `.zip` of frame images into a `.anim` file. It needs Pillow and the repo's `scripts/flipper` package.

Runtime limits from the source:

| Limit | Value | Where |
| --- | --- | --- |
| Script size | 250 KiB | `js_runner_types.h` |
| App thread stack | 8 KiB (keep recursion shallow) | `js_runner_i.h` |
| Queued input events | 32 | `js_input.c` |
| Queued fetch messages | 32 | `js_runner_i.h` |
| Heap | `heap_size_kib`, 128 KiB by default, 512 KiB at most | manifest |

What changed for apps since `1.3.1`:

- `1.4.0`: apps can call `storage` (`GET`, `POST`, `DELETE`), sandboxed to `/ext/data`.
- `1.4.0`: JerryScript is built with `-Os`, which made the app's JS about 10% slower. The measurements in section 1 are from `1.5.1`, except those marked `1.3.1`.
- `1.5.0`: `DELETE /api/display/draw` answers 409 while a BUSY or CUSTOM timer holds the display.
- `1.5.0`: a docs fix. On the bar, `string` and `time` settings cannot be edited either, not only `color` and `geolocation`.

## 3. `@busy-app/busy-lib` (installed, `node_modules/@busy-app/busy-lib`)

- `dist/index.d.ts`: a function for every endpoint, such as `appsSettingsGet(client, params)`, that takes a client first. `BusyBarAppClient` is the client for apps on the bar: no auth, no version negotiation, no timeouts, and only the functions the app imports go in the bundle. `BusyBar` still has every endpoint as a method (`bar.displayDraw()`), but it puts the whole API in the bundle. It also has the display element schemas and the layout helpers: `row`, `column`, `stack`, `render`, `measure` and `textWidth`. The XPM helpers are `generateXpm2` and `scaleGrid`.
- `dist/fonts.d.ts`: font metrics.
- `README.md`: the client's errors and timeouts, plus `ScreenRenderer`, which draws RGBA frames with an LED look in a browser. That could be useful for a simulator.
- Source: https://github.com/busy-app/busylib-ts (not cloned). The [1.0.0 release notes](https://github.com/busy-app/busylib-ts/releases/tag/1.0.0) list the renames from 0.21.

## 4. busy-tools: `../busy-tools`

The repo this app was made from, along with `busy-cli`.

- `packages/cli/README.md`, `packages/cli/src/`: build, package and install.
- `packages/create/template/`: the template. Compare against it to tell template code from our own code.

## 5. docs.busy.app

User-facing guides. Every page has a markdown version: add `.md` to the URL. The index is at https://docs.busy.app/llms.txt.

- https://docs.busy.app/bar/dev/js-apps/build.md: **the most useful guide.** It builds the Rates app and covers drawing, input, settings, `localStorage`, and how to keep requests from piling up.
- https://docs.busy.app/bar/dev/js-apps.md: an overview of the built-in functions and the limits.
- https://docs.busy.app/bar/tech-specs.md: hardware. The front screen is 72×16 RGB LED with a 60 Hz max refresh. The back screen is a 160×80 OLED with 16 grays. The MCU is an STM32U595 at 160 MHz.
- https://docs.busy.app/bar/dev/http-api.md: an overview of the HTTP API (addresses, auth, Wi-Fi access).
- https://docs.busy.app/bar/dev/widget-with-ai.md: low relevance. It drives the bar from a PC with Python over the HTTP API and is not about JS apps.

## 6. api.busy.app

- https://api.busy.app/busybar/docs: public Swagger UI with a spec for each firmware release. https://api.busy.app/busybar/openapi.yaml?Name=1.5.1 is the spec for this device, the same one the device serves.

## Known mismatches

- The template's `shared/settings.ts` read a global named `Settings`, which the runtime does not provide (checked in `js_runner/` on `1.3.1`, `1.5.1` and `dev`). This repo's version uses `appsSettingsGet(device, { app_id })` (`GET /api/apps/settings`) instead. Apps can read settings but not write them.
- `AGENTS.md` says encoder events have "a direction". In practice that is `action: "clockwise" | "counterclockwise"`, plus `delta: 1 | -1`.
- A long press on `back` force-quits the app in firmware. The app never receives it.
- The manifest `api_version` is `27.12.0`: the first version that sends `short` to apps (before it, only `press` and `release`; see firmware commit `e0866814`). Rectangles came in `24.0.0` and `GET /api/apps/settings` in `27.9.0`. Firmware checks `api_version` only from `27.13.0`.
- The HTTP server handles requests one at a time. Each redraw goes through it, so the safe frame rate has to be measured on the device.
