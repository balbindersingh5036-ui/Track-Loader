import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const detailsPath = path.resolve("src/screens/bookings/BookingDetailsScreen.jsx");

test("BookingDetailsScreen displays Start OTP only for accepted passenger trips", () => {
  const source = fs.readFileSync(detailsPath, "utf8");
  assert.match(source, /isPassenger && booking\.bookingStatus === "accepted" && booking\.startOtp/);
  assert.match(source, /Share this OTP with your driver to start the trip\./);
  assert.match(source, /Trip Start OTP/);
});
