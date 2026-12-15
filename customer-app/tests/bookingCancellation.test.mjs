import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const detailsPath = path.resolve("src/screens/bookings/BookingDetailsScreen.jsx");
const myBookingsPath = path.resolve("src/screens/bookings/MyBookingsScreen.jsx");

test("BookingDetailsScreen executes cancellation directly without Alert.alert no-op and shows success/error feedback", () => {
  const source = fs.readFileSync(detailsPath, "utf8");
  const cancelMatch = source.match(/const cancel = async \(\) => \{[\s\S]*?\n  \};/);
  assert.ok(cancelMatch);
  assert.doesNotMatch(cancelMatch[0], /Alert\.alert\(/);
  assert.match(source, /bookingService\.cancelBooking\(booking\._id,\s*reason\.trim\(\)\)/);
  assert.match(source, /Booking cancelled successfully\./);
  assert.match(source, /title="Dismiss"/);
  assert.match(source, /title="Confirm Cancel"/);
  assert.match(source, /!booking\.startedAt &&[\s\S]*!booking\.tripCompletedAt &&[\s\S]*!booking\.completedAt/);
});

test("MyBookingsScreen refreshes bookings on screen focus via useFocusEffect", () => {
  const source = fs.readFileSync(myBookingsPath, "utf8");
  assert.match(source, /useFocusEffect/);
});
