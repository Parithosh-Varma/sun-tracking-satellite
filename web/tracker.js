// The wing-tracking code from simulation/sketch.ino, plus the light-sensor model from
// test/test_tracking.cpp. Two things differ here: the eye's colour ignores small corrections, and
// `full` lets the wings turn all the way round, which the real servos and wires can't do. Angles are servo degrees: 90 = facing forward.
const DEADBAND = 0.05, GAIN = 120, MAX_SPEED = 45, DARK = 0.02;
const MIN_ANGLE = 10, MAX_ANGLE = 170, FORWARD = 90;
const SENSOR_Y = 4.2, SENSOR_R = 2.6, WALL_HALF = 1, WALL_H = 9.5;    // mm, from the CAD
const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const smooth = (before, now) => before + 0.06 * (now - before);
const lightLevel = mv => { mv = clamp(mv, 5, 3290); return (3300 - mv) / (10 * mv); };
const imbalance = (up, down) => (up - down) / (up + down);
const settle = (sent, wanted) => Math.abs(wanted - sent) < 2 ? sent : wanted;

// Degrees per second
function wingSpeed(now, up, down, track) {
  if (!track || Math.max(up, down) < DARK) return clamp((FORWARD - now) * 2, -MAX_SPEED, MAX_SPEED);
  const e = imbalance(up, down);
  return Math.abs(e) < DEADBAND ? 0 : clamp(GAIN * e, -MAX_SPEED, MAX_SPEED);
}
const nextAngle = (now, up, down, track, dt) => clamp(now + wingSpeed(now, up, down, track) * dt, MIN_ANGLE, MAX_ANGLE);

function sensorMv(off, shaded, lux) {
  const c = Math.max(0, Math.cos(off * RAD));
  let lit = 1;
  if (shaded && c > 0) {
    const shadow = WALL_HALF + WALL_H * Math.tan(Math.abs(off) * RAD);
    lit = 1 - clamp((shadow - (SENSOR_Y - SENSOR_R)) / (2 * SENSOR_R), 0, 1);
  }
  const seen = lux * (0.08 + 0.92 * c * lit);
  const kohm = 50 * Math.pow(10 / Math.max(seen, 0.01), 0.7);
  return 3300 * kohm / (kohm + 10) + (Math.random() + Math.random() + Math.random() - 1.5) * 8;
}

const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;

export class Tracker {
  full = true;
  angle = FORWARD; sent = FORWARD; tracking = true; upMv = 1650; downMv = 1650; state = 'locked';

  // One 20 ms step. `sun` is where the light is, in servo degrees; `lux` its brightness.
  step(sun, lux) {
    const away = wrap(sun - this.sent);
    this.upMv = smooth(this.upMv, sensorMv(away, away < 0, lux));
    this.downMv = smooth(this.downMv, sensorMv(away, away > 0, lux));
    const up = lightLevel(this.upMv), down = lightLevel(this.downMv);
    const lost = Math.abs(away) > 80 && Math.max(up, down) >= DARK;      // the light is beside or behind the wing
    if (!this.full) this.angle = nextAngle(this.angle, up, down, this.tracking, 0.02);
    else if (this.tracking && lost) this.angle += Math.sign(away) * MAX_SPEED * 0.02;       // as if a third sensor sat on the back
    else {
      const turns = this.angle - (FORWARD + wrap(this.angle - FORWARD));                    // whole turns made so far
      this.angle += wingSpeed(this.angle - turns, up, down, this.tracking) * 0.02;
    }
    this.sent = settle(this.sent, this.angle);
    // Eye colour. Once locked it stays locked through small corrections, so it can't flicker.
    const off = Math.abs(imbalance(up, down)), limit = this.state === 'locked' ? 0.2 : DEADBAND;
    this.state = !this.tracking ? 'off' : Math.max(up, down) < DARK ? 'dark' : off < limit && !(this.full && lost) ? 'locked' : 'turning';
  }
}
