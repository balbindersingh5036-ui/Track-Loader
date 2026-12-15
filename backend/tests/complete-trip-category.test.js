import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Booking from "../src/models/Booking.js";
import Driver from "../src/models/Driver.js";
import Vehicle from "../src/models/Vehicle.js";
import Payment from "../src/models/Payment.js";
import Notification from "../src/models/Notification.js";
import { completeTrip } from "../src/controllers/bookingController.js";
import { recordCashCollection } from "../src/controllers/paymentController.js";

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

test("completeTrip for COD TAXI and EV_PASSENGER finalizes fare, keeps booking in-progress with tripCompletedAt, and keeps COD pending", async () => {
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
        paymentStatus: "pending",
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
        bookingStatus: "in-progress",
        paymentMethod: "COD",
        paymentStatus: "pending",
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
      assert.equal(res.body.data.booking.bookingStatus, "in-progress");
      assert.ok(res.body.data.booking.tripCompletedAt instanceof Date);
      assert.equal(res.body.data.booking.completedAt ?? null, null);
      assert.equal(res.body.data.booking.paymentStatus, "pending");
      assert.equal(res.body.data.booking.settlementStatus, "pending");
      assert.equal(res.body.data.booking.finalFare, 110);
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

test("recordCashCollection finalizes COD booking to completed+paid, rejects duplicates and unassigned drivers", async () => {
  const origModel = mongoose.model;
  const origBookingFindById = Booking.findById;
  const origPaymentFindOne = Payment.findOne;
  const origPaymentCreate = Payment.create;
  const origNotificationCreate = Notification.create;

  const driverId = new mongoose.Types.ObjectId();
  const otherDriverId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const customerId = new mongoose.Types.ObjectId();
  const vehicleId = new mongoose.Types.ObjectId();
  const bookingId = new mongoose.Types.ObjectId();

  let mockDriverResult = { _id: driverId };
  let driverTripsIncremented = 0;
  let vehicleReleased = false;

  try {
    mongoose.model = (name) => {
      if (name === "Driver") {
        return {
          findOne: async () => mockDriverResult,
          findByIdAndUpdate: async () => {
            driverTripsIncremented += 1;
            return {};
          }
        };
      }
      if (name === "Vehicle") {
        return {
          findByIdAndUpdate: async () => {
            vehicleReleased = true;
            return {};
          }
        };
      }
      return origModel.call(mongoose, name);
    };
    Payment.findOne = async () => null;
    Payment.create = async (doc) => doc;
    Notification.create = async () => ({});

    // 1. Unassigned driver -> 403, does not complete
    mockDriverResult = { _id: otherDriverId };
    Booking.findById = async () => ({
      _id: bookingId,
      bookingId: "BOOKING-0035",
      driver: driverId,
      customer: customerId,
      vehicle: vehicleId,
      bookingStatus: "in-progress",
      tripCompletedAt: new Date(),
      paymentMethod: "COD",
      paymentStatus: "pending",
      finalFare: 110,
      finalPricingSnapshot: { finalFare: 110 }
    });
    let res = mockRes();
    await recordCashCollection(
      { params: { bookingId: String(bookingId) }, user: { _id: driverUserId, role: "driver" }, body: {} },
      res
    );
    assert.equal(res.statusCode, 403);

    // 2. Assigned driver collects COD -> finalizes bookingStatus="completed", paymentStatus="paid", settlementStatus="settled"
    mockDriverResult = { _id: driverId };
    const bookingDoc = {
      _id: bookingId,
      bookingId: "BOOKING-0035",
      driver: driverId,
      customer: customerId,
      vehicle: vehicleId,
      bookingStatus: "in-progress",
      tripCompletedAt: new Date(),
      completedAt: null,
      paymentMethod: "COD",
      paymentStatus: "pending",
      settlementStatus: "pending",
      finalFare: 110,
      finalPricingSnapshot: { finalFare: 110 },
      assignmentHistory: [],
      paymentHistory: [],
      async save() {
        return this;
      }
    };
    Booking.findById = async () => bookingDoc;

    res = mockRes();
    await recordCashCollection(
      { params: { bookingId: String(bookingId) }, user: { _id: driverUserId, role: "driver" }, body: { notes: "Cash received" } },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.bookingStatus, "completed");
    assert.equal(res.body.data.paymentStatus, "paid");
    assert.equal(res.body.data.settlementStatus, "settled");
    assert.ok(res.body.data.completedAt instanceof Date);
    assert.equal(driverTripsIncremented, 1);
    assert.equal(vehicleReleased, true);

    // 3. Duplicate cash collection -> 409
    res = mockRes();
    await recordCashCollection(
      { params: { bookingId: String(bookingId) }, user: { _id: driverUserId, role: "driver" }, body: {} },
      res
    );
    assert.equal(res.statusCode, 409);
  } finally {
    mongoose.model = origModel;
    Booking.findById = origBookingFindById;
    Payment.findOne = origPaymentFindOne;
    Payment.create = origPaymentCreate;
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

    // 2. With unloadedAt -> 200 (tripCompletedAt set, awaiting COD cash collection)
    Booking.findOne = async () => ({
      _id: bookingId,
      driver: driverId,
      customer: customerId,
      vehicle: vehicleId,
      serviceCategory: "GOODS_TRANSPORT",
      vehicleType: "mini-truck",
      bookingStatus: "in-progress",
      paymentMethod: "COD",
      paymentStatus: "pending",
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
      bookingStatus: "in-progress",
      paymentMethod: "COD",
      paymentStatus: "pending",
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
    assert.ok(res.body.data.booking.tripCompletedAt instanceof Date);
    assert.equal(res.body.data.booking.bookingStatus, "in-progress");
    assert.equal(res.body.data.booking.paymentStatus, "pending");
  } finally {
    Driver.findOne = origDriverFindOne;
    Driver.findByIdAndUpdate = origDriverUpdate;
    Vehicle.findByIdAndUpdate = origVehicleUpdate;
    Booking.findOne = origBookingFindOne;
    Booking.findOneAndUpdate = origBookingUpdate;
    Notification.create = origNotificationCreate;
  }
});

test("completeTrip rejects missing, negative, and non-numeric actualDistanceKm with 400", async () => {
  const origDriverFindOne = Driver.findOne;
  const origBookingFindOne = Booking.findOne;

  const driverId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const bookingId = new mongoose.Types.ObjectId();

  try {
    Driver.findOne = async () => ({ _id: driverId, user: driverUserId });
    Booking.findOne = async () => ({
      _id: bookingId,
      driver: driverId,
      serviceCategory: "TAXI",
      vehicleType: "sedan",
      bookingStatus: "in-progress",
      paymentMethod: "COD"
    });

    for (const badBody of [{}, { actualDistanceKm: "" }, { actualDistanceKm: -3 }, { actualDistanceKm: "abc" }, { actualDistanceKm: null }]) {
      const res = mockRes();
      await completeTrip(
        {
          params: { id: String(bookingId) },
          user: { _id: driverUserId, role: "driver" },
          body: badBody
        },
        res
      );
      assert.equal(res.statusCode, 400);
      assert.match(res.body.message, /Actual trip distance is required/i);
    }
  } finally {
    Driver.findOne = origDriverFindOne;
    Booking.findOne = origBookingFindOne;
  }
});
