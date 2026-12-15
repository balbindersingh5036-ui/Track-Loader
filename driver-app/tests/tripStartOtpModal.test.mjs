import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const appPath = path.resolve("App.jsx");
const bookingServicePath = path.resolve("src/services/bookingService.js");

test("driver-app bookingService.startTrip supports OTP payload", () => {
  const source = fs.readFileSync(bookingServicePath, "utf8");
  assert.match(source, /startTrip:\s*\(id,\s*data\)/);
  assert.match(source, /\/driver\/bookings\/\$\{id\}\/start/);
});

test("driver-app App.jsx gates passenger Start Trip behind 6-digit OTP modal and starts timer only after startedAt", () => {
  const source = fs.readFileSync(appPath, "utf8");
  assert.match(source, /Enter Start Trip OTP/);
  assert.match(source, /Verify OTP/);
  assert.match(source, /isPassengerTripBooking\(booking\)/);
  assert.match(source, /isInProgress && activeTrip\.startedAt/);
  assert.match(source, /handleOtpDigitChange/);
  assert.match(source, /handleVerifyStartOtp/);
  assert.match(source, /width:\s*'90%'/);
  assert.match(source, /maxWidth:\s*360/);
  assert.match(source, /alignSelf:\s*'center'/);
  assert.match(source, /boxSizing:\s*'border-box'/);
  assert.match(source, /minWidth:\s*0,\s*width:\s*0/);
  assert.match(source, /flexDirection:\s*'row',\s*flexWrap:\s*'wrap'/);
  assert.match(source, /trips\.find\(\(t\) => t\.bookingStatus === 'in-progress' && t\.startedAt && !t\.tripCompletedAt\)/);
  assert.match(source, /label=\{actionLoadingId === activeTrip\._id \? 'Completing…' : 'Complete Trip'\}/);
  assert.match(source, /Use Estimated Route Distance/);
  assert.match(source, /actualDistanceKm:\s*parsedDist/);
  assert.match(source, /TRIP COMPLETED · COLLECT CASH/);
  assert.match(source, /PAYMENT PENDING/);
});
