import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Fare from "../src/models/Fare.js";
import Vehicle from "../src/models/Vehicle.js";
import { adminCreateFare, adminUpdateFare } from "../src/controllers/fareController.js";
import { calculateFareBreakdown } from "../src/services/fareService.js";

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

test("adminCreateFare treats empty, null, and undefined baseFare as 0 across all categories and rejects invalid values", async () => {
  const origVehicleDistinct = Vehicle.distinct;
  const origFareFind = Fare.find;
  const origFareSave = Fare.prototype.save;

  try {
    Vehicle.distinct = async () => [];
    Fare.find = () => ({ populate: () => ({ lean: async () => [] }) });
    Fare.prototype.save = async function () {
      return this;
    };

    for (const [vehicleType, extra] of [
      ["electric-rickshaw", {}],
      ["sedan", {}],
      ["mini-truck", { perTonRate: 150 }]
    ]) {
      for (const emptyBase of ["", "   ", null, undefined]) {
        const res = mockRes();
        await adminCreateFare(
          {
            body: {
              vehicleType,
              baseFare: emptyBase,
              includedDistanceKm: 0,
              perKmRate: 20,
              minimumFare: 100,
              waitingCharge: 0,
              extraDistanceCharge: 0,
              nightChargePercent: 0,
              ...extra
            },
            user: { _id: new mongoose.Types.ObjectId() }
          },
          res
        );
        assert.equal(res.statusCode, 201);
        assert.equal(res.body.data.fare.baseFare, 0);
      }
    }

    for (const badBase of [-10, "abc", "-1"]) {
      const res = mockRes();
      await adminCreateFare(
        {
          body: {
            vehicleType: "sedan",
            baseFare: badBase,
            perKmRate: 20,
            minimumFare: 100
          },
          user: { _id: new mongoose.Types.ObjectId() }
        },
        res
      );
      assert.equal(res.statusCode, 400);
    }
  } finally {
    Vehicle.distinct = origVehicleDistinct;
    Fare.find = origFareFind;
    Fare.prototype.save = origFareSave;
  }
});

test("adminUpdateFare treats empty or null baseFare as 0 and rejects negative/non-numeric values", async () => {
  const origFareFindById = Fare.findById;
  const origFareFindByIdAndUpdate = Fare.findByIdAndUpdate;
  const fareId = new mongoose.Types.ObjectId();

  try {
    Fare.findById = async () => ({
      _id: fareId,
      vehicleType: "sedan",
      baseFare: 100,
      includedDistanceKm: 5,
      perKmRate: 20,
      perTonRate: 0,
      minimumFare: 100,
      loadingCharge: 0,
      unloadingCharge: 0,
      waitingCharge: 0,
      extraDistanceCharge: 0,
      nightChargePercent: 0
    });
    Fare.findByIdAndUpdate = (_id, update) => ({
      populate: async () => ({
        _id: fareId,
        ...update
      })
    });

    for (const emptyBase of ["", null]) {
      const res = mockRes();
      await adminUpdateFare(
        { params: { id: String(fareId) }, body: { baseFare: emptyBase }, user: { _id: new mongoose.Types.ObjectId() } },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data.fare.baseFare, 0);
    }

    for (const badBase of [-5, "invalid"]) {
      const res = mockRes();
      await adminUpdateFare(
        { params: { id: String(fareId) }, body: { baseFare: badBase }, user: { _id: new mongoose.Types.ObjectId() } },
        res
      );
      assert.equal(res.statusCode, 400);
    }
  } finally {
    Fare.findById = origFareFindById;
    Fare.findByIdAndUpdate = origFareFindByIdAndUpdate;
  }
});

test("calculateFareBreakdown treats empty/0 baseFare as 0 and preserves minimumFare and Goods calculations", async () => {
  const origFareFindOne = Fare.findOne;
  try {
    Fare.findOne = async () => ({
      vehicleType: "sedan",
      baseFare: 0,
      includedDistanceKm: 0,
      perKmRate: 20,
      minimumFare: 100,
      isActive: true
    });
    const passengerZeroBase = await calculateFareBreakdown({
      vehicleType: "sedan",
      serviceCategory: "TAXI",
      distanceKm: 3,
      weightValue: 0
    });
    assert.equal(passengerZeroBase.baseFare, 0);
    assert.equal(passengerZeroBase.distanceCharge, 60);
    assert.equal(passengerZeroBase.finalFare, 100); // minimumFare preserved

    Fare.findOne = async () => ({
      vehicleType: "mini-truck",
      baseFare: null,
      perKmRate: 25,
      perTonRate: 150,
      minimumFare: 200,
      loadingCharge: 50,
      unloadingCharge: 50,
      isActive: true
    });
    const goodsZeroBase = await calculateFareBreakdown({
      vehicleType: "mini-truck",
      serviceCategory: "GOODS_TRANSPORT",
      distanceKm: 10,
      weightValue: 500,
      weightUnit: "kg",
      loadingRequired: true,
      unloadingRequired: true
    });
    assert.equal(goodsZeroBase.baseFare, 0);
    assert.equal(goodsZeroBase.finalFare, 425); // 250 + 75 + 50 + 50
  } finally {
    Fare.findOne = origFareFindOne;
  }
});
