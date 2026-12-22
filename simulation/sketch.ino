// Sun-tracking satellite: turns both solar wings toward the brightest light.
// Board: Seeed XIAO ESP32S3 Sense.  Libraries: ESP32Servo, Adafruit NeoPixel.
// Serial (115200): send "t" to switch tracking on or off, for comparing the power.
#include <ESP32Servo.h>
#include <Adafruit_NeoPixel.h>

// ----- Pins -----
const int LIGHT_UP = D0, LIGHT_DOWN = D1;   // the two sensors either side of the wall on the right wing
const int SOLAR = D2;                       // one solar cell, through a voltage divider
const int EYE = D8;                         // LED ring
const int SERVO_R = D9, SERVO_L = D10;

// ----- Settings to tune on the real satellite -----
const float DIRECTION = 1;        // set to -1 if the wings turn away from the light
const float DEADBAND = 0.05;      // ignore smaller differences, so the servos rest
const float GAIN = 120;           // degrees per second for a full difference
const float MAX_SPEED = 45;       // degrees per second
const float DARK = 0.02;          // below this light level (1/kilohm), stop looking and face forward
const float MIN_ANGLE = 10, MAX_ANGLE = 170, FORWARD = 90;

// ----- Solar measurement -----
const float DIVIDER = (100.0 + 68.0) / 68.0;   // 100k on top, 68k below
const float LOAD_OHMS = 100;                   // resistor the cell feeds

Servo wingR, wingL;
Adafruit_NeoPixel eye(12, EYE, NEO_GRB + NEO_KHZ800);

float angle = FORWARD;             // where the wing should be
float sent = FORWARD;              // what the servos were last told
bool tracking = true;
float upMv = 1650, downMv = 1650;  // smoothed sensor readings
unsigned long lastMove = 0, lastPrint = 0;

// Blends each new reading into the last ones, over about a third of a second
float smooth(float before, float now) {
  return before + 0.06f * (now - before);
}

// Light level from a sensor wired from the pin to GND, with 10k from the pin to 3V3
float lightLevel(float millivolts) {
  float mv = constrain(millivolts, 5.0f, 3290.0f);
  return (3300 - mv) / (10 * mv);               // 1 / kilohm: more light, bigger number
}

// -1 to 1: which side of the wall is brighter, whatever the overall brightness
float imbalance(float up, float down) {
  return (up - down) / (up + down);
}

// Where the wing should be after dt seconds
float nextAngle(float now, float up, float down, bool track, float dt) {
  float speed;
  if (!track || max(up, down) < DARK) {
    speed = constrain((FORWARD - now) * 2, -MAX_SPEED, MAX_SPEED);
  } else {
    float e = imbalance(up, down);
    speed = fabs(e) < DEADBAND ? 0 : constrain(DIRECTION * GAIN * e, -MAX_SPEED, MAX_SPEED);
  }
  return constrain(now + speed * dt, MIN_ANGLE, MAX_ANGLE);
}

// Leaves the servos where they are for changes under 2 degrees, so sensor noise can't make them twitch
float settle(float sent, float wanted) {
  return fabs(wanted - sent) < 2 ? sent : wanted;
}

float solarMilliwatts(float pinMillivolts) {
  float volts = pinMillivolts / 1000 * DIVIDER;
  return volts * volts / LOAD_OHMS * 1000;
}

// Averages 8 readings to quiet the ESP32's noisy analog input
float readMillivolts(int pin) {
  long sum = 0;
  for (int i = 0; i < 8; i++) sum += analogReadMilliVolts(pin);
  return sum / 8.0f;
}

// The left wing is the same part turned half round, so its servo runs mirrored
void moveWings() {
  wingR.writeMicroseconds(500 + sent * 2000 / 180);
  wingL.writeMicroseconds(500 + (180 - sent) * 2000 / 180);
}

// Cyan when locked on, amber while turning, slow dim blue in the dark
void showEye(float up, float down) {
  float breath = 0.6 + 0.4 * sin(millis() / 700.0);
  uint32_t c;
  if (!tracking) c = eye.Color(60, 60, 60);
  else if (max(up, down) < DARK) c = eye.Color(0, 0, 40 * breath);
  else if (fabs(imbalance(up, down)) < DEADBAND) c = eye.Color(0, 110 * breath, 130 * breath);
  else c = eye.Color(130, 60, 0);
  eye.fill(c);
  eye.show();
}

void setup() {
  Serial.begin(115200);
  wingR.setPeriodHertz(50);
  wingL.setPeriodHertz(50);
  wingR.attach(SERVO_R, 500, 2500);
  wingL.attach(SERVO_L, 500, 2500);
  moveWings();
  eye.begin();
  eye.setBrightness(160);           // keeps the ring's current low
  Serial.println("ms,tracking,up,down,angle,solar_mW");
  lastMove = millis();
}

void loop() {
  while (Serial.available()) {
    if (Serial.read() == 't') tracking = !tracking;
  }

  if (millis() - lastMove >= 20) {
    float dt = min((millis() - lastMove) / 1000.0f, 0.1f);
    lastMove = millis();
    upMv = smooth(upMv, readMillivolts(LIGHT_UP));
    downMv = smooth(downMv, readMillivolts(LIGHT_DOWN));
    float up = lightLevel(upMv), down = lightLevel(downMv);
    angle = nextAngle(angle, up, down, tracking, dt);
    sent = settle(sent, angle);
    moveWings();
    showEye(up, down);

    if (millis() - lastPrint >= 500) {
      lastPrint = millis();
      Serial.printf("%lu,%d,%.3f,%.3f,%.1f,%.1f\n", millis(), tracking, up, down, angle,
                    solarMilliwatts(readMillivolts(SOLAR)));
    }
  }
}
