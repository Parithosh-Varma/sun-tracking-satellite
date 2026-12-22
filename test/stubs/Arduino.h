// Just enough of Arduino to run sketch.ino's functions on a computer.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
using std::max; using std::min;
#define PI 3.14159265358979
#define constrain(x, lo, hi) ((x) < (lo) ? (lo) : (x) > (hi) ? (hi) : (x))
enum { D0, D1, D2, D3, D4, D5, D6, D7, D8, D9, D10 };
inline unsigned long millis() { return 0; }
inline int analogReadMilliVolts(int) { return 0; }
struct { void begin(int) {} int available() { return 0; } int read() { return 0; } void println(const char *) {}
  template <class... A> void printf(const char *, A...) {} } Serial;
