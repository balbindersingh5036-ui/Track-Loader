import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const confirmPath = path.resolve("src/screens/booking/BookingConfirmScreen.jsx");
const detailsPath = path.resolve("src/screens/bookings/BookingDetailsScreen.jsx");
const paymentServicePath = path.resolve("src/services/paymentService.js");

test("BookingConfirmScreen restricts payment selection to COD only", () => {
  const source = fs.readFileSync(confirmPath, "utf8");
  assert.match(source, /const paymentMethod = "COD";/);
  assert.match(source, /paymentMethod:\s*"COD"/);
  assert.match(source, /Cash on Delivery \(COD\)/);
  assert.doesNotMatch(source, /Pay Online \(Razorpay\)/);
  assert.doesNotMatch(source, /setPaymentMethod\s*\(\s*["']ONLINE["']\s*\)/);
});

test("BookingDetailsScreen hides online payment selector option", () => {
  const source = fs.readFileSync(detailsPath, "utf8");
  assert.match(source, /Cash on Delivery \(COD\)/);
  assert.doesNotMatch(source, /handleSwitchPaymentMethod\("ONLINE"\)/);
  assert.doesNotMatch(source, /Pay Online \(Razorpay\)/);
});

test("Customer paymentService remains intact for backend compatibility", () => {
  assert.equal(fs.existsSync(paymentServicePath), true);
});
