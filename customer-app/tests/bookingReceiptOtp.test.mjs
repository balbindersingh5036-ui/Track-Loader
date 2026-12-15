import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const receiptPath = path.resolve("src/screens/bookings/BookingReceiptScreen.jsx");
const bookingServicePath = path.resolve("src/services/bookingService.js");

test("BookingReceiptScreen displays TRIP START OTP only for accepted non-expired passenger trips", () => {
  const source = fs.readFileSync(receiptPath, "utf8");
  const serviceSource = fs.readFileSync(bookingServicePath, "utf8");
  assert.match(serviceSource, /async getBooking\(id\)/);
  assert.match(serviceSource, /async generateStartOtp\(id\)/);
  assert.match(source, /TRIP START OTP/);
  assert.match(source, /Generate Start OTP/);
  assert.match(source, /Share this OTP with your driver to start your trip\./);
  assert.match(source, /Copy OTP/);
  assert.match(source, /Valid until/);
  assert.match(source, /const showStartOtp = Boolean\(isAccepted && booking\?\.startOtp && !isOtpExpired\)/);
  assert.match(source, /bookingService\s*\.\s*getBooking\(bookingId\)/);
  assert.match(source, /bookingService\s*\.\s*generateStartOtp\(targetId\)/);
  assert.doesNotMatch(source, /getBookingById/);
  assert.doesNotMatch(source, /AsyncStorage|localStorage/);

  // Verify placement: after Transport Details and before Estimated Total Amount
  const transportIdx = source.indexOf("Transport Details");
  const otpIdx = source.indexOf("TRIP START OTP");
  const fareIdx = source.indexOf("Estimated Total Amount");
  assert.ok(transportIdx > 0 && otpIdx > transportIdx && fareIdx > otpIdx);
});
