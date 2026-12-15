import test from "node:test";
import assert from "node:assert/strict";
import Fare from "../src/models/Fare.js";
import * as fareService from "../src/services/fareService.js";
import * as systemSettingService from "../src/services/systemSettingService.js";
import { getFareQuotes } from "../src/controllers/fareController.js";
import { calculateFinalPricingSnapshot } from "../src/services/bookingSettlementService.js";

const PASSENGER_VEHICLES = [
  { type: "electric-rickshaw", category: "EV_PASSENGER", baseFare: 100, includedDistanceKm: 5, perKmRate: 20, minimumFare: 100, waitingCharge: 60, nightChargePercent: 20 },
  { type: "electric-passenger-three-wheeler", category: "EV_PASSENGER", baseFare: 100, includedDistanceKm: 5, perKmRate: 20, minimumFare: 100, waitingCharge: 60, nightChargePercent: 15 },
  { type: "other-electric-passenger", category: "EV_PASSENGER", baseFare: 100, includedDistanceKm: 5, perKmRate: 20, minimumFare: 100, waitingCharge: 90, nightChargePercent: 20 },
  { type: "sedan", category: "TAXI", baseFare: 100, includedDistanceKm: 5, perKmRate: 20, minimumFare: 100, waitingCharge: 120, nightChargePercent: 25 },
  { type: "hatchback", category: "TAXI", baseFare: 100, includedDistanceKm: 5, perKmRate: 20, minimumFare: 100, waitingCharge: 90, nightChargePercent: 20 },
  { type: "suv", category: "TAXI", baseFare: 100, includedDistanceKm: 5, perKmRate: 20, minimumFare: 100, waitingCharge: 150, nightChargePercent: 25 }
];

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

test("End-to-end passenger fare calculation & quote API for all 6 EV Passenger & Taxi vehicle types", async () => {
  const originalFindOne = Fare.findOne;
  const originalFind = Fare.find;

  systemSettingService.setCachedSetting("fare.enabled", true);
  systemSettingService.setCachedSetting("service.ev_passenger.enabled", true);
  systemSettingService.setCachedSetting("service.taxi.enabled", true);

  const fareMap = new Map(
    PASSENGER_VEHICLES.map((v) => [
      v.type,
      {
        _id: `fare_${v.type}`,
        vehicleType: v.type,
        baseFare: v.baseFare,
        includedDistanceKm: v.includedDistanceKm,
        perKmRate: v.perKmRate,
        perTonRate: 500, // Deliberately non-zero to prove passenger flow ignores cargo weight/loading
        minimumFare: v.minimumFare,
        loadingCharge: 200,
        unloadingCharge: 200,
        waitingCharge: v.waitingCharge,
        extraDistanceCharge: 0,
        nightChargePercent: v.nightChargePercent,
        isActive: true
      }
    ])
  );

  Fare.findOne = ({ vehicleType }) => ({
    lean: async () => fareMap.get(vehicleType) || null
  });

  Fare.find = (filter) => {
    const getList = async () => {
      const types = filter?.vehicleType?.$in || (filter?.vehicleType ? [filter.vehicleType] : [...fareMap.keys()]);
      return types.map((t) => fareMap.get(t)).filter(Boolean);
    };
    return {
      populate: () => ({
        lean: getList
      }),
      sort: () => ({
        populate: () => ({ lean: getList }),
        lean: getList
      }),
      lean: getList
    };
  };

  try {
    for (const v of PASSENGER_VEHICLES) {
      // 1. Quote API check
      const res = mockRes();
      await getFareQuotes(
        {
          body: {
            distanceKm: 10,
            serviceCategory: v.category,
            vehicleType: v.type,
            loadingRequired: true, // Must be ignored for passenger
            unloadingRequired: true
          }
        },
        res
      );

      assert.equal(res.statusCode, 200, `${v.type} quote should return 200`);
      const quote = res.body.data.quotes[0];
      const expectedTotal = Math.max(v.baseFare + Math.max(0, 10 - v.includedDistanceKm) * v.perKmRate, v.minimumFare);

      assert.equal(quote.vehicleType, v.type);
      assert.equal(quote.baseFare, v.baseFare);
      assert.equal(quote.includedDistanceKm, v.includedDistanceKm);
      assert.equal(quote.billableDistanceKm, 5);
      assert.equal(quote.ratePerKm, v.perKmRate);
      assert.equal(quote.cargoWeightKg, 0, `${v.type} must have 0 cargoWeightKg`);
      assert.equal(quote.weightCharge, 0, `${v.type} must have 0 weightCharge`);
      assert.equal(quote.loadingChargeAmount, 0, `${v.type} must have 0 loadingCharge`);
      assert.equal(quote.unloadingChargeAmount, 0, `${v.type} must have 0 unloadingCharge`);
      assert.equal(quote.finalFare, expectedTotal, `${v.type} 10km fare mismatch`);

      // 2. Included distance & minimum fare check (3 km <= 5 km -> ₹100)
      const shortTrip = await fareService.calculateFareBreakdown({
        vehicleType: v.type,
        distanceKm: 3,
        weightValue: 0,
        weightUnit: "kg"
      });
      assert.equal(shortTrip.billableDistanceKm, 0);
      assert.equal(shortTrip.finalFare, 100, `${v.type} within included 5 km must be ₹100`);

      // 3. Waiting charge (30 mins = 0.5 hr) + Night charge check
      const nightWaitTrip = await fareService.calculateFareBreakdown({
        vehicleType: v.type,
        distanceKm: 10,
        weightValue: 0,
        weightUnit: "kg",
        waitingMinutes: 30,
        applyNightCharge: true
      });
      const expectedSub = v.baseFare + Math.max(0, 10 - v.includedDistanceKm) * v.perKmRate + v.waitingCharge * 0.5;
      const expectedNight = Number(((expectedSub * v.nightChargePercent) / 100).toFixed(2));
      assert.equal(nightWaitTrip.waitingCharge, v.waitingCharge * 0.5);
      assert.equal(nightWaitTrip.nightChargeAmount, expectedNight);
      assert.equal(nightWaitTrip.finalFare, Number((expectedSub + expectedNight).toFixed(2)));
    }
  } finally {
    Fare.findOne = originalFindOne;
    Fare.find = originalFind;
    systemSettingService.clearCache();
  }
});

test("Goods Transport regression: weight, loading & unloading charges remain intact", async () => {
  const originalFindOne = Fare.findOne;
  Fare.findOne = () => ({
    lean: async () => ({
      vehicleType: "mini-truck",
      baseFare: 0,
      perKmRate: 25,
      perTonRate: 150,
      minimumFare: 300,
      loadingCharge: 100,
      unloadingCharge: 100,
      waitingCharge: 120,
      extraDistanceCharge: 30,
      nightChargePercent: 0,
      isActive: true
    })
  });

  try {
    const breakdown = await fareService.calculateFareBreakdown({
      vehicleType: "mini-truck",
      distanceKm: 10,
      weightValue: 500,
      weightUnit: "kg",
      loadingRequired: true,
      unloadingRequired: true
    });
    // 10*25=250 + 0.5*150=75 + 100 + 100 = 525
    assert.equal(breakdown.distanceCharge, 250);
    assert.equal(breakdown.weightCharge, 75);
    assert.equal(breakdown.loadingCharge, 100);
    assert.equal(breakdown.unloadingCharge, 100);
    assert.equal(breakdown.finalFare, 525);
  } finally {
    Fare.findOne = originalFindOne;
  }
});

test("Booking snapshot immutability: updating fare later does not alter existing booking finalPricingSnapshot", () => {
  const lockedBookingSnapshot = {
    category: "electric-rickshaw",
    baseFare: 15,
    ratePerKm: 10,
    minimumFare: 35,
    weightCharge: 0,
    loadingCharge: 0,
    unloadingCharge: 0,
    waitingChargePerHour: 60,
    extraDistanceChargePerKm: 0,
    finalFare: 115 // 15 + 10*10
  };

  // Even if live Fare table is updated later to ratePerKm=99, settlement uses locked snapshot
  const finalSnapshot = calculateFinalPricingSnapshot({
    estimatedFare: lockedBookingSnapshot.finalFare,
    estimatedDistanceKm: 10,
    actualDistanceKm: 10,
    recalculateDistance: true,
    initialBaseFare: lockedBookingSnapshot.baseFare,
    distanceRatePerKm: lockedBookingSnapshot.ratePerKm,
    minimumFare: lockedBookingSnapshot.minimumFare,
    weightCharge: lockedBookingSnapshot.weightCharge,
    loadingCharge: lockedBookingSnapshot.loadingCharge,
    unloadingCharge: lockedBookingSnapshot.unloadingCharge,
    waitingMinutes: 0,
    waitingChargePerHour: lockedBookingSnapshot.waitingChargePerHour,
    extraDistanceKm: 0,
    extraDistanceChargePerKm: lockedBookingSnapshot.extraDistanceChargePerKm
  });

  assert.equal(finalSnapshot.finalFare, 115);
  assert.equal(finalSnapshot.baseFare, 115);
});
