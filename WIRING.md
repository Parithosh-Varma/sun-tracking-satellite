# Wiring

Planned wiring for the real satellite. It runs in Wokwi, but has not been built or tested.

```mermaid
flowchart LR
  PSU[5 V supply, 2 A or more] --> RAIL[5 V and GND rails]
  RAIL --> ESP[XIAO ESP32S3 Sense]
  RAIL --> SR[Right wing servo]
  RAIL --> SL[Left wing servo]
  RAIL --> EYE[12-LED ring]
  LDR[2 light sensors, right wing] --> ESP
  CELL[1 solar cell, 100 ohm load] --> ESP
  ESP --> SR
  ESP --> SL
  ESP --> EYE
```

## Signals (match `simulation/sketch.ino`)

| From | To XIAO | Extra parts |
|---|---|---|
| Upper light sensor | D0 | Sensor from pin to GND, 10k from pin to 3V3 |
| Lower light sensor | D1 | Sensor from pin to GND, 10k from pin to 3V3 |
| Solar cell + | D2 | See below |
| LED ring data in | D8 | 330 ohm in the data wire |
| Right servo signal | D9 | |
| Left servo signal | D10 | |

D3 to D7 are free for the weather sensor and radio. Leave the microSD slot empty: it shares pins with D8 to D10.

"Upper" is the sensor nearer the orange fin when the satellite is on its stand.

## Solar measurement

Only one of the eight cells is measured, to compare tracking on and off. Leave the others unconnected for now.

1. Cell + to one end of a **100 ohm, 1 W** resistor, cell - to GND, and the resistor's other end to GND.
2. Cell + through 100k to D2, and D2 through 68k to GND.

Measure the cell in full sun with nothing connected first. Above 8 V it would give D2 more than it can take, so use a different cell or divider.

## Power

- Put a 470 uF capacitor across the 5 V and GND rails near the servos. Its striped side goes to GND.
- Run the servos and LED ring from the rails, not through the XIAO.
- Join every ground: supply, XIAO, servos, ring, sensors and solar cell.
- **Never connect the 5 V supply and USB at once.** Unplug the supply from the XIAO's 5V pin before plugging in USB.

## First power-on

1. Take the wings off their servos.
2. Upload the code over USB, then unplug USB and switch on the 5 V supply. Both servos go to the middle.
3. Fit the wings with the cells facing the same way as the eye. Run the wing wires along each arm and tie them through its window.
4. Hold a lamp above the satellite. If the wings turn away from it, set `DIRECTION` to `-1` in the sketch, or swap the two sensor wires.
5. Turn the wings slowly by hand with the power off, and check that no wire is pulled tight at either end.

Keep fingers and hair away from the wings while it is powered.
