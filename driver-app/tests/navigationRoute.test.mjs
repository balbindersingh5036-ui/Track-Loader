import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  canShowNavigateRoute,
  buildGoogleMapsDirectionsUrl,
  openGoogleMapsRoute
} from "../src/utils/navigationHelper.mjs";

const validCoords = {
  pickup: { address: "Civil Lines", latitude: 25.4358, longitude: 81.8463 },
  drop: { address: "Prayagraj Junction", latitude: 25.4448, longitude: 81.8351 }
};

test("1. EV Passenger ride started -> Navigate Route visible", () => {
  const booking = {
    serviceCategory: "EV_PASSENGER",
    vehicleType: "electric-rickshaw",
    bookingStatus: "in-progress",
    ...validCoords
  };
  assert.equal(canShowNavigateRoute(booking), true);
});

test("2. Taxi ride started -> Navigate Route visible", () => {
  const booking = {
    serviceCategory: "TAXI",
    vehicleType: "sedan",
    bookingStatus: "in-progress",
    ...validCoords
  };
  assert.equal(canShowNavigateRoute(booking), true);
});

test("3. Before Start Ride (pending or accepted) -> Navigate Route hidden", () => {
  assert.equal(
    canShowNavigateRoute({
      serviceCategory: "EV_PASSENGER",
      vehicleType: "electric-rickshaw",
      bookingStatus: "pending",
      ...validCoords
    }),
    false
  );
  assert.equal(
    canShowNavigateRoute({
      serviceCategory: "TAXI",
      vehicleType: "sedan",
      bookingStatus: "accepted",
      ...validCoords
    }),
    false
  );
});

test("4. Completed ride -> Navigate Route hidden", () => {
  assert.equal(
    canShowNavigateRoute({
      serviceCategory: "TAXI",
      vehicleType: "sedan",
      bookingStatus: "completed",
      ...validCoords
    }),
    false
  );
  assert.equal(
    canShowNavigateRoute({
      serviceCategory: "EV_PASSENGER",
      vehicleType: "electric-rickshaw",
      bookingStatus: "in-progress",
      tripCompletedAt: "2026-12-23T10:00:00.000Z",
      ...validCoords
    }),
    false
  );
});

test("5. Cancelled ride -> Navigate Route hidden", () => {
  assert.equal(
    canShowNavigateRoute({
      serviceCategory: "TAXI",
      vehicleType: "suv",
      bookingStatus: "cancelled",
      ...validCoords
    }),
    false
  );
});

test("6. Goods Transport booking -> Navigate Route hidden", () => {
  for (const cat of ["GOODS_TRANSPORT", "TRUCK", "EV_GOODS", "GOODS_TAXI"]) {
    assert.equal(
      canShowNavigateRoute({
        serviceCategory: cat,
        vehicleType: "mini-truck",
        bookingStatus: "in-progress",
        ...validCoords
      }),
      false
    );
  }
  assert.equal(
    canShowNavigateRoute({
      vehicleType: "electric-cargo-loader",
      bookingStatus: "in-progress",
      ...validCoords
    }),
    false
  );
});

test("7. Missing or invalid coordinates -> hidden and returns clear error without opening URL", async () => {
  const missingDrop = {
    serviceCategory: "TAXI",
    vehicleType: "sedan",
    bookingStatus: "in-progress",
    pickup: { latitude: 25.4358, longitude: 81.8463 },
    drop: { address: "Drop only" }
  };
  assert.equal(canShowNavigateRoute(missingDrop), false);

  const built = buildGoogleMapsDirectionsUrl(missingDrop);
  assert.equal(built.ok, false);
  assert.equal(built.url, null);
  assert.match(built.error, /coordinates are missing or invalid/i);

  let opened = false;
  const openResult = await openGoogleMapsRoute(missingDrop, {
    linking: {
      openURL: async () => {
        opened = true;
      }
    }
  });
  assert.equal(opened, false);
  assert.equal(openResult.ok, false);
  assert.match(openResult.error, /coordinates are missing or invalid/i);
});

test("8. Google Maps URL format and browser fallback when Maps app is unavailable", async () => {
  const booking = {
    serviceCategory: "EV_PASSENGER",
    vehicleType: "electric-rickshaw",
    bookingStatus: "in-progress",
    ...validCoords
  };
  const built = buildGoogleMapsDirectionsUrl(booking);
  assert.equal(built.ok, true);
  assert.equal(
    built.url,
    "https://www.google.com/maps/dir/?api=1&origin=25.4358,81.8463&destination=25.4448,81.8351&travelmode=driving"
  );

  let fallbackUrl = null;
  const res = await openGoogleMapsRoute(booking, {
    linking: {
      openURL: async () => {
        throw new Error("Google Maps app unavailable");
      }
    },
    openBrowserUrl: async (url) => {
      fallbackUrl = url;
    }
  });

  assert.equal(res.ok, true);
  assert.equal(res.usedBrowserFallback, true);
  assert.equal(fallbackUrl, built.url);
});

test("App.jsx integrates Navigate Route button inside Booking Details modal", () => {
  const appSource = fs.readFileSync(path.resolve("App.jsx"), "utf8");
  assert.match(appSource, /canShowNavigateRoute/);
  assert.match(appSource, /openGoogleMapsRoute/);
  assert.match(appSource, /Navigate Route/);
});
