import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Booking from "../src/models/Booking.js";
import Driver from "../src/models/Driver.js";
import Vehicle from "../src/models/Vehicle.js";
import Notification from "../src/models/Notification.js";
import { completeTrip } from "../src/controllers/bookingController.js";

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

test("completeTrip allows TAXI and EV_PASSENGER to complete without Goods unloading stages and preserves COD settlement", async () => {
  const origDriverFindOne = Driver.findOne;
  const origDriverUpdate = Driver.findByIdAndUpdate;
  const origVehicleUpdate = Vehicle.findByIdAndUpdate;
  const origBookingFindOne = Booking.findOne;
  const origBookingUpdate = Booking.findOneAndUpdate;
  const origNotificationCreate = Notification.create;

  const driverId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const customerId = new mongoose.Types.ObjectId();
  const vehicleId = new mongoose.Types.ObjectId();

  try {
    Driver.findOne = async () => ({ _id: driverId, user: driverUserId });
    Driver.findByIdAndUpdate = async () => ({});
    Vehicle.findByIdAndUpdate = async () => ({});
    Notification.create = async () => ({});

    for (const [serviceCategory, vehicleType] of [
      ["TAXI", "sedan"],
      ["EV_PASSENGER", "electric-rickshaw"]
    ]) {
      const bookingId = new mongoose.Types.ObjectId();
      let saved = false;
      Booking.findOne = async () => ({
        _id: bookingId,
        driver: driverId,
        customer: customerId,
        vehicle: vehicleId,
        serviceCategory,
        vehicleType,
        bookingStatus: "in-progress",
        paymentMethod: "COD",
        distanceKm: 5.5,
        estimatedFare: 110,
        loadedAt: null,
        destinationArrivedAt: null,
        unloadedAt: null
      });
      Booking.findOneAndUpdate = async (_filter, update) => ({
        _id: bookingId,
        driver: driverId,
        customer: customerId,
        vehicle: vehicleId,
        serviceCategory,
        vehicleType,
        paymentMethod: "COD",
        distanceKm: 5.5,
        estimatedFare: 110,
        pricingSnapshot: {
          category: vehicleType,
          baseFare: 100,
          includedDistanceKm: 5,
          ratePerKm: 20,
          minimumFare: 100,
          distanceKm: 5.5
        },
        ...update.$set,
        async save() {
          saved = true;
          return this;
        }
      });

      const res = mockRes();
      await completeTrip(
        {
          params: { id: String(bookingId) },
          user: { _id: driverUserId, role: "driver" },
          body: { actualDistanceKm: 5.5, waitingMinutes: 0 }
        },
        res
      );

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data.booking.bookingStatus, "completed");
      assert.ok(res.body.data.booking.completedAt instanceof Date);
      assert.equal(res.body.data.booking.settlementStatus, "pending");
      assert.equal(saved, true);
    }
  } finally {
    Driver.findOne = origDriverFindOne;
    Driver.findByIdAndUpdate = origDriverUpdate;
    Vehicle.findByIdAndUpdate = origVehicleUpdate;
    Booking.findOne = origBookingFindOne;
    Booking.findOneAndUpdate = origBookingUpdate;
    Notification.create = origNotificationCreate;
  }
});

test("completeTrip rejects GOODS_TRANSPORT without unloading confirmation and succeeds once unloaded", async () => {
  const origDriverFindOne = Driver.findOne;
  const origDriverUpdate = Driver.findByIdAndUpdate;
  const origVehicleUpdate = Vehicle.findByIdAndUpdate;
  const origBookingFindOne = Booking.findOne;
  const origBookingUpdate = Booking.findOneAndUpdate;
  const origNotificationCreate = Notification.create;

  const driverId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const customerId = new mongoose.Types.ObjectId();
  const vehicleId = new mongoose.Types.ObjectId();
  const bookingId = new mongoose.Types.ObjectId();

  try {
    Driver.findOne = async () => ({ _id: driverId, user: driverUserId });
    Driver.findByIdAndUpdate = async () => ({});
    Vehicle.findByIdAndUpdate = async () => ({});
    Notification.create = async () => ({});

    // 1. Without unloadedAt -> 409
    Booking.findOne = async () => ({
      _id: bookingId,
      driver: driverId,
      customer: customerId,
      vehicle: vehicleId,
      serviceCategory: "GOODS_TRANSPORT",
      vehicleType: "mini-truck",
      bookingStatus: "in-progress",
      paymentMethod: "COD",
      distanceKm: 10,
      estimatedFare: 425,
      destinationArrivedAt: null,
      unloadedAt: null
    });

    let res = mockRes();
    await completeTrip(
      {
        params: { id: String(bookingId) },
        user: { _id: driverUserId, role: "driver" },
        body: { actualDistanceKm: 10, waitingMinutes: 0 }
      },
      res
    );
    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /Confirm destination arrival and unloading/i);

    // 2. With unloadedAt -> 200
    Booking.findOne = async () => ({
      _id: bookingId,
      driver: driverId,
      customer: customerId,
      vehicle: vehicleId,
      serviceCategory: "GOODS_TRANSPORT",
      vehicleType: "mini-truck",
      bookingStatus: "in-progress",
      paymentMethod: "COD",
      distanceKm: 10,
      estimatedFare: 425,
      destinationArrivedAt: new Date(),
      unloadedAt: new Date()
    });
    Booking.findOneAndUpdate = async (_filter, update) => ({
      _id: bookingId,
      driver: driverId,
      customer: customerId,
      vehicle: vehicleId,
      serviceCategory: "GOODS_TRANSPORT",
      vehicleType: "mini-truck",
      paymentMethod: "COD",
      distanceKm: 10,
      estimatedFare: 425,
      pricingSnapshot: {
        category: "mini-truck",
        ratePerKm: 25,
        minimumFare: 200,
        distanceKm: 10
      },
      ...update.$set,
      async save() {
        return this;
      }
    });

    res = mockRes();
    await completeTrip(
      {
        params: { id: String(bookingId) },
        user: { _id: driverUserId, role: "driver" },
        body: { actualDistanceKm: 10, waitingMinutes: 0 }
      },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.booking.bookingStatus, "completed");
  } finally {
    Driver.findOne = origDriverFindOne;
    Driver.findByIdAndUpdate = origDriverUpdate;
    Vehicle.findByIdAndUpdate = origVehicleUpdate;
    Booking.findOne = origBookingFindOne;
    Booking.findOneAndUpdate = origBookingUpdate;
    Notification.create = origNotificationCreate;
  }
});
