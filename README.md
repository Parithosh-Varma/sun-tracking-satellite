# Sun-Tracking Satellite

A 3D-printable sci-fi satellite for the desk. Its two solar wings are designed to turn and follow the brightest light, around a glowing eye with a camera in the middle.

<p align="center">
  <img src="render/satellite-space.png" width="640" alt="Design render of the satellite above the Earth">
  <br><em>Design render (Blender) of the real CAD parts, not a photo of a finished build</em>
</p>

**Status:** CAD finished and checked for overlaps. Nothing is printed, wired or programmed yet. It is a ground model, not a satellite for launch.

## Design

<p align="center"><img src="render/satellite-desk.png" width="560" alt="The satellite on its stand"></p>

- **Hexagonal body.** For the same floor area, a hexagon needs about 7% less side wall than a square.
- **Wings that track.** One small servo per side turns each wing through 180 degrees. Two light sensors with a wall between them are meant to find the brightest direction.
- **Wings that fold.** The outer panel folds flat over the inner one, cells facing each other. The forked tip clears the light sensors and hub.
- **Glowing eye.** A 12-LED ring sits behind a translucent print, around the camera hole.
- **Four fins.** Two or more can carry antennas. The orange one holds a vented pod for a weather sensor.

Modelled in Onshape as one parametric feature. The source is [`cad/satellite.fs`](cad/satellite.fs), with settings for wing fold and tracking angle:
[open the CAD](https://cad.onshape.com/documents/92c59ee6a6c7530c1481df13).

## Checks so far

| Check | Result |
|---|---|
| All printed parts are closed solids | Yes |
| Overlaps with wings open, every 15 degrees of tracking | None |
| Overlaps while folding (0, 45, 90, 135, 180 degrees) | None |
| Overlaps when folded, every 30 degrees of tracking | None |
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
| `wing-inner.stl`, `wing-outer.stl` | 2 each | Hinge pin: 1.75 mm filament |
| `fin.stl` | 4 | One in an accent colour |
| `sensor-pod.stl` | 1 | |
| `stand-arm.stl`, `stand-base.stl` | 1 each | |

Print one wing hub and the body's side first: the servo, bearing and hinge fits are unproven.
The model assumes SG90 servos, 68 x 37 mm solar cells and a 37 mm LED ring. Measure yours before printing; sizes vary by maker.

## Roadmap

- [x] Concept renders
- [x] CAD, overlap checks and STL export
- [ ] Firmware and circuit simulation
- [ ] Wiring guide
- [ ] Test prints and fit check
- [ ] Assemble, then measure power with tracking on and off
- [ ] Camera, radio and weather sensor

## Repository

| Folder | Contents |
|---|---|
| `cad/` | Onshape FeatureScript source, and the script that lays parts flat for printing |
| `stl/` | Printable parts |
| `render/` | Blender scripts, renders and the three early concepts |
| `media/` | CAD screenshots |
