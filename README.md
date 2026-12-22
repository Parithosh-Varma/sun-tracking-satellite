# Sun-Tracking Satellite

A 3D-printable sci-fi satellite for the desk. Its two solar wings are designed to turn and follow the brightest light, around a glowing eye with a camera in the middle.

<p align="center">
  <img src="media/concept-space.jpg" width="820" alt="Concept image of the satellite above the Earth">
  <br><em>AI-enhanced concept image based on my CAD model, not a photo. The foil, metal fittings and glass lens are artistic additions.</em>
</p>

**[Fly it yourself](#fly-it-in-your-browser):** steer the satellite, move the sun and look through its camera in 3D.

**Status:** designed, programmed and simulated. Nothing is printed or wired yet. It is a ground model, not a satellite for launch.

## Design

<p align="center">
  <img src="render/satellite-space.png" width="640" alt="Design render of the satellite above the Earth">
  <br><em>Design render (Blender) of the actual CAD parts</em>
</p>

<p align="center"><img src="render/satellite-desk.png" width="560" alt="The satellite on its stand"></p>

- **Hexagonal body.** For the same floor area, a hexagon needs about 7% less side wall than a square.
- **Wings that track.** One small servo per side turns each wing through 180 degrees. Two light sensors with a wall between them are meant to find the brightest direction.
- **Wings held clear of the body.** A 40 mm arm on each side keeps the body's shadow off the cells. With the sun 60 degrees to one side, the CAD shows 5% of the nearer wing shaded, down from 29% without the arms.
- **Wings that fold.** The outer panel folds flat over the inner one, cells facing each other. The forked tip clears the light sensors and arm.
- **Glowing eye.** A 12-LED ring sits behind a translucent print, around the camera hole.
- **Four fins.** Two or more can carry antennas. The orange one holds a vented pod for a weather sensor.

Modelled in Onshape as one parametric feature. The source is [`cad/satellite.fs`](cad/satellite.fs), with settings for wing fold and tracking angle.

<p align="center">
  <img src="media/cad-quarter.png" width="820" alt="CAD model seen from the front right, with the eye, wing arms and stand">
  <br><em>The CAD model in Onshape</em>
</p>

| Front | Back | Top |
|---|---|---|
| <img src="media/cad-front.png" alt="CAD front view: the eye between two solar wings"> | <img src="media/cad-back.png" alt="CAD back view: the stand arm and the ribbed backs of the wings"> | <img src="media/cad-top.png" alt="CAD top view: thin wings held clear of the hexagonal body"> |

## How it tracks

Fifty times a second, the board compares two light sensors with a small wall between them. When the light is off to one side, the wall shades one sensor, and both wings turn toward the brighter one.
They rest once the two match, and face forward in the dark. The eye glows cyan when locked on, amber while turning.

## Simulation

The same code runs in two places:

| Test, against a simulated lamp | Result |
|---|---|
| Points at a still lamp, dim room to full sun | Within 8 degrees |
| One sensor reads 25% brighter than the other | 9 degrees off |
| Servos stay still once pointed | Yes |
| Lamp crossing 140 degrees in a minute | 29% more light on the wings than if they were fixed |

**What I learned:** the first CAD had the sensors 7 mm from the wall. The simulated wings stopped up to 23 degrees short, because the wall's shadow reached the sensors too late. Moving them to 4.2 mm fixed it before anything was printed.

These figures come from a simple light model, so the real gain will differ. Measuring it is on the roadmap.

```bash
c++ -std=c++17 -I test/stubs test/test_tracking.cpp -o /tmp/track && /tmp/track
```

**Try the circuit:** make an ESP32 project on [Wokwi](https://wokwi.com), paste in `simulation/sketch.ino` and `simulation/diagram.json`, and add the libraries in `simulation/libraries.txt`. Press Play, click a light sensor and change its brightness. Send `t` in the serial monitor to switch tracking off.

<p align="center"><img src="media/sim-wokwi.png" width="560" alt="The circuit running in Wokwi"></p>

## Fly it in your browser

<p align="center">
  <img src="media/web-page.png" width="820" alt="The interactive 3D page, with the satellite above a sunlit Earth">
  <br><em>The interactive page, running live in a browser</em>
</p>

**[Open the live page](https://sun-tracking-satellite.pages.dev)**

The page uses the real CAD parts, and its wings run the tracking logic from the firmware, translated to JavaScript and extended to a full circle. Drag to look around, turn the satellite or move the sun, and compare the light on tracking wings with fixed ones.

```bash
python3 -m http.server 8000 --directory web
```

Then open <http://localhost:8000>. It needs an internet connection, because three.js, the font and the Earth pictures load from the web.

| Key | Does |
|---|---|
| W A S D, Q E | Turn the satellite |
| Arrows | Move the sun |
| T, F, G | Sun tracking, fold the wings, free spin |
| M, L | Move each wing, real wing limits |
| C, P | Eye camera, take a photo |
| O | Real time |
| Space, R, H | Pause the orbit, reset, hide the controls |

The orbit normally takes 2 minutes. **Real time** slows it to 92 minutes, as in a typical low orbit, and slows every movement to a small satellite's pace: 2 degrees per second for turning the body and wings, and 30 seconds to fold the wings. (The desk model's own servos are faster, up to 45 degrees per second.)

**The wings turn a full 360 degrees on this page**, so they can follow the sun even while the camera faces Earth. The real wings turn 160 degrees, because of the servos and the wires through the axle. **Real limits**, under Move wings, shows that. **Free spin** just spins them for show.

**Move wings** gives each wing its own axis and angle: twist (along the wing), swing (forward and back) or tilt (up and down). The limits keep the parts from touching, checked against the CAD. Only twist exists on the real satellite.

**On a phone, See in AR puts the desk model on your real desk at its true size**, 66 cm across, with the wings slowly tracking. It opens the AR viewer built into iPhone and Android, so there is nothing to install on most phones. It only works from the live page, because phones need a secure (https) address.

<p align="center">
  <img src="media/ar-preview.jpg" width="320" alt="Phone screen showing the satellite standing on a desk in front of a monitor">
  <br><em>Simulated preview of the AR view, rendered from the same model. Not a phone photo.</em>
</p>

The rivets, wiring, foil and lens are added for looks. Sizes and distances are not to scale, and the percentages are simulated. They include the body's shadow on the wings, treating the body as a plain block.

Earth pictures: [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0, from NASA imagery) and [three-globe](https://github.com/vasturiano/three-globe).

## Electronics

| Part | Qty |
|---|---|
| Seeed XIAO ESP32S3 Sense (has a camera) | 1 |
| SG90 micro servo | 2 |
| 5 mm photoresistor, 10k resistor | 2 each |
| 12-LED WS2812 ring, 330 ohm resistor | 1 each |
| 5 V solar cell, 68 x 37 mm | 8 |
| 100 ohm 1 W, 100k and 68k resistors | 1 each |
| 470 uF capacitor | 1 |
| 5 V supply, 2 A or more | 1 |

Pin connections and first power-on steps are in [WIRING.md](WIRING.md).

## CAD checks

| Check | Result |
|---|---|
| All printed parts are closed solids | Yes |
| Overlaps with wings open, every 15 degrees through a full turn | None |
| Overlaps while folding (0, 45, 90, 135, 180 degrees) | None |
| Overlaps when folded, every 15 degrees through a full turn | None |
| Size on its stand | 658 mm across the wings, 216 mm tall, 172 mm deep |
| Largest part | 166 x 144 mm, for a 180 mm bed or larger |

The first version failed: the fins cut into the back armour and the folded wing tips hit the body's corner posts. Both were reshaped.

## Print

| File in `stl/` | Copies | Notes |
|---|---|---|
| `body.stl` | 1 | Windows are pointed so they need no support; check the bearing rings |
| `front-armour.stl`, `back-armour.stl` | 1 each | |
| `eye.stl` | 1 | Support inside the hollow underside |
| `eye-glow-ring.stl` | 1 | Translucent filament |
| `wing-hub.stl` | 2 | Support under the flange |
| `wing-arm.stl` | 2 | Prints on its edge without support; two M3 screws at each end |
| `wing-inner.stl`, `wing-outer.stl` | 2 each | Hinge pin: 1.75 mm filament |
| `fin.stl` | 4 | One in an accent colour |
| `sensor-pod.stl` | 1 | |
| `stand-arm.stl`, `stand-base.stl` | 1 each | |

Print one wing hub and the body's side first: the servo, bearing and hinge fits are unproven.
The model assumes SG90 servos, 68 x 37 mm solar cells and a 37 mm LED ring. Measure yours before printing; sizes vary by maker.

## Roadmap

- [x] Concept renders
- [x] CAD, overlap checks and STL export
- [x] Sun-tracking code, tests and circuit simulation
- [x] Wiring guide
- [ ] Test prints and fit check
- [ ] Assemble, then measure power with tracking on and off
- [ ] Camera, radio and weather sensor

## Repository

| Folder | Contents |
|---|---|
| `cad/` | Onshape FeatureScript source, and the script that lays parts flat for printing |
| `stl/` | Printable parts |
| `simulation/` | Firmware and Wokwi circuit |
| `test/` | Runs the firmware's tracking code against a simulated lamp |
| `web/` | Interactive 3D page; `build_model.py` repacks the CAD parts for it, `build_ar.py` (Blender) makes the AR models |
| `render/` | Blender scripts, renders and the three early concepts |
| `media/` | Concept image, and CAD, simulation and web page screenshots |
