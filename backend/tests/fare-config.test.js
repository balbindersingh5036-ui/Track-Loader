import test from "node:test";
import assert from "node:assert/strict";
import Fare from "../src/models/Fare.js";
import * as fareService from "../src/services/fareService.js";
import { adminCreateFare, adminUpdateFare } from "../src/controllers/fareController.js";

const mockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  }
});

test("calculateFareBreakdown includes baseFare and optional nightChargePercent for EV Passenger & Taxi", async () => {
  const originalFindOne = Fare.findOne;
  Fare.findOne = () => ({
    lean: async () => ({
      vehicleType: "electric-rickshaw",
      baseFare: 20,
      perKmRate: 12,
      perTonRate: 0,
      minimumFare: 40,
      loadingCharge: 0,
      unloadingCharge: 0,
      waitingCharge: 60,
      extraDistanceCharge: 0,
      nightChargePercent: 25,
      isActive: true
    })
  });

  try {
    // 5 km * 12 = 60 + 20 baseFare = 80
    const dayBreakdown = await fareService.calculateFareBreakdown({
      vehicleType: "electric-rickshaw",
      distanceKm: 5,
      weightValue: 0,
      weightUnit: "kg"
    });
    assert.equal(dayBreakdown.baseFare, 20);
    assert.equal(dayBreakdown.distanceCharge, 60);
    assert.equal(dayBreakdown.nightChargeAmount, 0);
    assert.equal(dayBreakdown.finalFare, 80);

    // Night charge: 25% of 80 = 20 -> 100
    const nightBreakdown = await fareService.calculateFareBreakdown({
      vehicleType: "electric-rickshaw",
      distanceKm: 5,
      weightValue: 0,
      weightUnit: "kg",
      applyNightCharge: true
    });
    assert.equal(nightBreakdown.nightChargePercent, 25);
    assert.equal(nightBreakdown.nightChargeAmount, 20);
    assert.equal(nightBreakdown.finalFare, 100);

    // Minimum fare floor: 1 km * 12 + 20 = 32 -> floor 40
    const minBreakdown = await fareService.calculateFareBreakdown({
      vehicleType: "electric-rickshaw",
      distanceKm: 1,
      weightValue: 0,
      weightUnit: "kg"
    });
    assert.equal(minBreakdown.finalFare, 40);
  } finally {
    Fare.findOne = originalFindOne;
  }
});

test("adminCreateFare rejects invalid nightChargePercent > 500", async () => {
  const res = mockRes();
  await adminCreateFare(
    {
      body: {
        vehicleType: "sedan",
        baseFare: 30,
        perKmRate: 15,
        minimumFare: 80,
        nightChargePercent: 600
      }
    },
    res
  );
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
});

test("adminUpdateFare rejects negative baseFare", async () => {
  const res = mockRes();
  await adminUpdateFare(
    {
      params: { id: "650000000000000000000001" },
      body: { baseFare: -10 }
    },
    res
  );
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
});
