import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const successScreenPath = path.resolve("src/screens/booking/BookingSuccessScreen.jsx");
const uiComponentsPath = path.resolve("src/components/Phase12UI.jsx");

test("BookingSuccessScreen uses responsive wrapping layout for Booking ID and status badges", () => {
  const source = fs.readFileSync(successScreenPath, "utf8");
  assert.match(source, /bookingIdBlock:\s*\{[^}]*alignItems:\s*"flex-start"/s);
  assert.match(source, /badgesRow:\s*\{[^}]*flexDirection:\s*"row"[^}]*flexWrap:\s*"wrap"[^}]*minWidth:\s*0[^}]*maxWidth:\s*"100%"/s);
  assert.match(source, /statusBadgeWrap:\s*\{[^}]*flexShrink:\s*1[^}]*maxWidth:\s*"100%"/s);
  // Ensure old non-wrapping cardTopRow is gone
  assert.doesNotMatch(source, /cardTopRow/);
});

test("Phase12UI Status badge supports multi-line wrapping and bounded width", () => {
  const source = fs.readFileSync(uiComponentsPath, "utf8");
  assert.match(source, /statusBadge:\s*\{[^}]*maxWidth:\s*"100%"[^}]*flexShrink:\s*1/s);
  assert.match(source, /statusText:\s*\{[^}]*flexShrink:\s*1/s);
});
