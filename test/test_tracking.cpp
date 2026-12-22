// Runs the real functions from sketch.ino against a simulated lamp and light sensors.
// c++ -std=c++17 -I test/stubs test/test_tracking.cpp -o /tmp/track && /tmp/track
#include "stubs/Arduino.h"
#include "../simulation/sketch.ino"
#include <random>

// Sensor geometry from cad/satellite.fs, in mm
static double SENSOR_Y = 4.2, SENSOR_R = 2.6, WALL_HALF = 1, WALL_H = 9.5;
static std::mt19937 rng(1);
static int failed = 0;

static void check(bool ok, const char *what) { printf("%s  %s\n", ok ? "PASS" : "FAIL", what); failed += !ok; }

// Millivolts a sensor gives when the lamp is off by `off` degrees, on the shaded or lit side.
static double sensorMv(double off, bool shaded, double lux, double mismatch) {
  double c = std::max(0.0, cos(off * PI / 180)), lit = 1;
  if (shaded && c > 0) {
    double shadow = WALL_HALF + WALL_H * tan(fabs(off) * PI / 180);
    lit = 1 - std::clamp((shadow - (SENSOR_Y - SENSOR_R)) / (2 * SENSOR_R), 0.0, 1.0);
  }
  double seen = lux * (0.08 + 0.92 * c * lit) * mismatch;    // 8% light scattered round the room
  double kohm = 50 * pow(10 / std::max(seen, 0.01), 0.7);    // typical photoresistor curve
  double mv = 3300 * kohm / (kohm + 10);
  return mv + std::normal_distribution<>(0, 4)(rng);
}

// One 20 ms step.  Lamp and wing angles are both servo degrees, 90 = forward.
static float step(float wing, double lamp, double lux, bool track = true, double mismatch = 1) {
  double off = lamp - wing;
  upMv = smooth(upMv, sensorMv(off, off < 0, lux, mismatch));
  downMv = smooth(downMv, sensorMv(off, off > 0, lux, 1));
  float up = lightLevel(upMv), down = lightLevel(downMv);
  return nextAngle(wing, up, down, track, 0.02f);
}

int main(int argc, char **argv) {
  if (argc > 1) SENSOR_Y = atof(argv[1]);
  printf("sensors %.1f mm from the middle of the wall\n", SENSOR_Y);
  double worst = 0, slowest = 0; int twitches = 0;
  for (double lux : {60., 500., 20000.})
    for (int lamp = 25; lamp <= 155; lamp += 10)
      for (int start : {10, 90, 170}) {
        if (abs(lamp - start) > 85) continue;               // the lamp must be in front of the wing
        double w = start; int t = 0, last = 0; sent = start;
        for (; t < 500; t++) { double n = step(w, lamp, lux); w = n; float s = settle(sent, w); if (s != sent) { last = t; twitches += t > 400; } sent = s; }
        worst = std::max(worst, fabs(double(sent) - lamp)); slowest = std::max(slowest, last * 0.02);
      }
  printf("      worst pointing error %.1f deg, slowest to settle %.1f s\n", worst, slowest);
  check(worst < 10, "points within 10 degrees of a still lamp");
  check(twitches == 0, "servos stay still once pointed, even in bright light");

  double w = 90, a = 180, b = 0;
  for (int i = 0; i < 1000; i++) { w = step(w, 120, 500); if (i > 500) { a = std::min(a, w); b = std::max(b, w); } }
  check(b - a < 1, "rests without hunting once pointed");

  w = 90; for (int i = 0; i < 600; i++) w = step(w, 120, 500, true, 1.25);
  printf("      error with one sensor reading 25%% brighter: %.1f deg\n", fabs(w - 120));
  check(fabs(w - 120) < 15, "copes with mismatched sensors");

  w = 160; for (int i = 0; i < 600; i++) w = step(w, 30, 0.02);
  check(fabs(w - 90) < 1, "faces forward in the dark");
  w = 160; for (int i = 0; i < 600; i++) w = step(w, 150, 500, false);
  check(fabs(w - 90) < 1, "faces forward with tracking off");
  w = 90; bool inside = true;
  for (int i = 0; i < 1000; i++) { w = step(w, 178, 500); inside &= w >= MIN_ANGLE && w <= MAX_ANGLE; }
  check(inside && w == MAX_ANGLE, "stops at the end of its travel");
  check(fabs(solarMilliwatts(5000 / DIVIDER) - 250) < 1, "5 V across 100 ohm reads as 250 mW");

  // A lamp crossing from 20 to 160 degrees in 60 s
  double moving = 0, still = 0, lag = 0; w = 25;
  for (int i = 0; i < 3000; i++) {
    double lamp = 20 + 140 * i / 3000.0;
    w = step(w, lamp, 500);
    if (i > 100) lag = std::max(lag, fabs(lamp - w));
    moving += std::max(0.0, cos((lamp - w) * PI / 180)); still += std::max(0.0, cos((lamp - 90) * PI / 180));
  }
  printf("      crossing lamp: worst lag %.1f deg, light on the wings %+.0f%% against fixed wings\n", lag, (moving / still - 1) * 100);
  check(moving > still, "collects more light than fixed wings");
  return failed != 0;
}
