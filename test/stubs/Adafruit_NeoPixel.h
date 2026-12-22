#pragma once
#define NEO_GRB 0
#define NEO_KHZ800 0
struct Adafruit_NeoPixel { Adafruit_NeoPixel(int, int, int) {} uint32_t Color(int, int, int) { return 0; }
  void fill(uint32_t) {} void show() {} void begin() {} void setBrightness(int) {} };
