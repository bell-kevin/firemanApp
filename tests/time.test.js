import assert from "node:assert/strict";
import test from "node:test";
import { createClock, formatClock, formatElapsed, formatTimer, parseMinutes } from "../src/core/time.js";

test("typed minutes are a whole number or nothing", () => {
  for (const [typed, minutes] of [["12", 12], [" 7 ", 7], ["0", 0], ["007", 7], ["999", 999]]) assert.equal(parseMinutes(typed), minutes);
  for (const typed of ["", " ", "12.5", "-5", "1e3", "ten", "12 min", "1000", null]) assert.equal(parseMinutes(typed), null);
});

test("times of day say AM and PM correctly at every hour", () => {
  const said = Array.from({ length: 24 }, (_, h) => formatClock(new Date(2026, 0, 1, h, 7).getTime()));
  assert.deepEqual(said, [
    "12:07 AM", "1:07 AM", "2:07 AM", "3:07 AM", "4:07 AM", "5:07 AM",
    "6:07 AM", "7:07 AM", "8:07 AM", "9:07 AM", "10:07 AM", "11:07 AM",
    "12:07 PM", "1:07 PM", "2:07 PM", "3:07 PM", "4:07 PM", "5:07 PM",
    "6:07 PM", "7:07 PM", "8:07 PM", "9:07 PM", "10:07 PM", "11:07 PM",
  ]);
});

test("timers read right past an hour and never go below zero", () => {
  assert.equal(formatElapsed(0), "00:00:00");
  assert.equal(formatElapsed(59_999), "00:00:59");
  assert.equal(formatElapsed(25 * 60_000), "00:25:00");
  assert.equal(formatElapsed(3 * 3_600_000 + 61_000), "03:01:01");
  assert.equal(formatTimer(59 * 60_000 + 59_000), "59:59");
  assert.equal(formatTimer(65 * 60_000), "1:05:00");
  assert.equal(formatTimer(-5000), "00:00");
});

function phone(wall = 1_000_000) {
  const p = { wall, steady: 0 };
  p.clock = createClock({ wall: () => p.wall, steady: () => p.steady });
  return p;
}

test("the clock keeps going when the phone's clock is set back", () => {
  const p = phone();
  p.wall += 60_000;
  p.steady += 60_000;
  assert.equal(p.clock.now(), 1_060_000);
  p.wall -= 3_600_000; // set back an hour
  p.steady += 1000;
  assert.equal(p.clock.now(), 1_061_000 + 0);
  assert.equal(p.clock.takeSetBack(), true);
  assert.equal(p.clock.takeSetBack(), false);
  p.wall += 5000;
  p.steady += 5000;
  assert.equal(p.clock.now(), 1_066_000);
});

test("time asleep counts, whether or not the browser's counter ran", () => {
  const stopped = phone();
  stopped.wall += 20 * 60_000;
  assert.equal(stopped.clock.now(), 1_000_000 + 20 * 60_000);
  const ran = phone();
  ran.wall += 20 * 60_000;
  ran.steady += 20 * 60_000;
  assert.equal(ran.clock.now(), 1_000_000 + 20 * 60_000);
});

test("small corrections never make time run backwards", () => {
  const p = phone();
  const first = p.clock.now();
  p.wall -= 400;
  p.steady += 10;
  assert.ok(p.clock.now() >= first);
});

test("after a restart the clock starts no earlier than the last entry", () => {
  const p = phone();
  p.clock.notBefore(1_500_000);
  assert.equal(p.clock.now(), 1_500_000);
  p.wall += 1000;
  p.steady += 1000;
  assert.equal(p.clock.now(), 1_501_000);
});
