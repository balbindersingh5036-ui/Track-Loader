import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const detailsPath = path.resolve("src/screens/bookings/BookingDetailsScreen.jsx");

test("BookingDetailsScreen displays Start OTP and Generate Start OTP recovery for accepted bookings", () => {
  const source = fs.readFileSync(detailsPath, "utf8");
  assert.match(source, /booking\.bookingStatus === "accepted" && booking\.startOtp/);
  assert.match(source, /Share this OTP with your driver to start the trip\./);
  assert.match(source, /Trip Start OTP/);
  assert.match(source, /Generate Start OTP/);
  assert.match(source, /bookingService\.generateStartOtp/);
});
