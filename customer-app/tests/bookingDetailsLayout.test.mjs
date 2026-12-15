import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const detailsScreenPath = path.resolve("src/screens/bookings/BookingDetailsScreen.jsx");

test("BookingDetailsScreen separates Booking ID and wrapping status badges", () => {
  const source = fs.readFileSync(detailsScreenPath, "utf8");
  assert.match(source, /headerBlock:\s*\{[^}]*minWidth:\s*0[^}]*maxWidth:\s*"100%"/s);
  assert.match(source, /bookingIdSection:\s*\{[^}]*alignItems:\s*"flex-start"/s);
  assert.match(source, /badgesRow:\s*\{[^}]*flexDirection:\s*"row"[^}]*flexWrap:\s*"wrap"[^}]*minWidth:\s*0[^}]*maxWidth:\s*"100%"/s);
  assert.match(source, /statusBadgeWrap:\s*\{[^}]*flexShrink:\s*1[^}]*maxWidth:\s*"100%"/s);
  assert.doesNotMatch(source, /\btopRow\b/);
});

test("BookingDetailsScreen route, vehicle info, and cargo/passenger grids support wrapping", () => {
  const source = fs.readFileSync(detailsScreenPath, "utf8");
  assert.match(source, /fareValue:\s*\{[^}]*textAlign:\s*"right"/s);
  assert.match(source, /vehicleInfoRow:\s*\{[^}]*flexWrap:\s*"wrap"[^}]*minWidth:\s*0/s);
  assert.match(source, /infoValueGroup:\s*\{[^}]*flexWrap:\s*"wrap"[^}]*flexShrink:\s*1[^}]*minWidth:\s*0/s);
  assert.match(source, /cargoGrid:\s*\{[^}]*flexWrap:\s*"wrap"[^}]*minWidth:\s*0/s);
  assert.match(source, /canRateBooking\s*=\s*isCompleted\s*&&\s*\(\(booking\.paymentMethod \|\| "COD"\) !== "COD" \|\| booking\.paymentStatus === "paid"\)/);
  assert.match(source, /isTripCompletedPendingCash\s*=\s*booking\.bookingStatus === "in-progress"\s*&&\s*Boolean\(booking\.tripCompletedAt\)/);
});
