import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const confirmPath = path.resolve("src/screens/booking/BookingConfirmScreen.jsx");

test("Confirm & Submit Request button implements clipped shimmer and press-down animation", () => {
  const source = fs.readFileSync(confirmPath, "utf8");
  assert.match(source, /function AnimatedConfirmButton/);
  assert.match(source, /<AnimatedConfirmButton[\s\S]*?title="Confirm & Submit Request"[\s\S]*?loading=\{busy\}[\s\S]*?disabled=\{busy \|\| distanceKm <= 0\}[\s\S]*?onPress=\{submit\}/);
  assert.match(source, /Animated\.loop\(/);
  assert.match(source, /duration:\s*2200/);
  assert.match(source, /Animated\.spring\(scaleAnim/);
  assert.match(source, /AccessibilityInfo\.isReduceMotionEnabled/);
  assert.match(source, /confirmButton:\s*\{[^}]*overflow:\s*"hidden"[^}]*borderRadius:\s*14/s);
  assert.match(source, /confirmShimmer:\s*\{[^}]*zIndex:\s*1/s);
  assert.match(source, /confirmButtonContent:\s*\{[^}]*zIndex:\s*2/s);
});
