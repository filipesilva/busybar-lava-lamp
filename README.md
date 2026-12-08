# Lava Lamp

An interactive lava lamp for the [BUSY Bar](https://busy.app) fully simulated on-device and interactive, running at 12 fps in a 128 KiB heap.
Warm wax rises from the pool, cools at the top and sinks back. Push it down with the big button, stir it with the scroll wheel, or turn off the heater with OK button and watch it settle.

![The lava lamp running on a BUSY Bar](media/running.gif)

## Install

You need BUSY Bar firmware 1.3.1 or later.

1. Download `io.filipesilva.lava-lamp-<version>.tgz` from the [latest release](https://github.com/filipesilva/busybar-lava-lamp/releases/latest).
   In Safari, right-click the file and choose **Download Linked File** to prevent auto-unpacking the `.tgz` into a `.tar`.
2. Connect the BUSY Bar to your computer by USB and open [http://10.0.4.20](http://10.0.4.20). Over Wi-Fi, use the bar's address on your network instead.
3. Go to the **Apps** tab and click **＋Add app**.
4. Click **Select file**, choose the `.tgz` file, and click **Upload**.
5. Click **Install app**. If an older version is installed, the button says **Update app**.

See [Install apps](https://docs.busy.app/bar/dev/js-apps) and [Manage apps](https://docs.busy.app/bar/apps-and-integrations/manage-apps) in the BUSY docs for more.

## Controls

The recordings below are made with the clock off.

### Push

Hold **Start / Pause**, the big button on top, to push the lava down for as long as you hold it. A tap gives it a shove. Shown held for 5 seconds.

![Pushing the lava down with the big button](media/push.gif)

### Shear

Turn the **scroll wheel** to shear the top of the lava sideways. Clockwise shears it to the right. Shown with eight quick clicks clockwise.

![Shearing the lava with the scroll wheel](media/shear.gif)

### Heater

Press **OK** to turn the heater off or on. With the heater off, the wax cools and settles into the pool. Back on, the pool warms up and the wax rises again. Shown off for 12 seconds, then back on.

![Turning the heater off and on with OK](media/heater.gif)

### Quit

Press **Back**.

## Settings

Change them on the bar or in the web interface. New values apply the next time the app starts.

### Lava

Red (default), orange, yellow, lime, cyan, blue, purple, pink, white, or random: a new one each time the app starts. Shown on the black background.

![The nine lava colours](media/lava-colours.png)

### Background

Black (default), or a dark red, orange, green, cyan, blue, purple, pink or grey, or random: a new one each time the app starts. The bottom of the lamp is lit by the lava colour. Shown with red lava.

![The nine backgrounds](media/backgrounds.png)

### Speed

Very slow, slow, normal (default), fast or very fast.

### Clock

The time in the top right corner: 24-hour (default), 12-hour or off. It uses the time zone set on the bar.

### Clock colour

White (default) or black. The black clock is made of pixels that are off, so on the black background it shows only where lava is behind it. Shown in black, with white lava on the dark red background.

![The black clock with white lava on the dark red background](media/clock-black.png)

## Development

See [DEVELOPMENT.md](./DEVELOPMENT.md) for building, testing on the bar, the tools, and the template reference.

## License

[MIT](./LICENSE)
