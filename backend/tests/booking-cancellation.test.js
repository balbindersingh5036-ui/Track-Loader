import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Booking from "../src/models/Booking.js";
import Driver from "../src/models/Driver.js";
import Agency from "../src/models/Agency.js";
import Vehicle from "../src/models/Vehicle.js";
import Notification from "../src/models/Notification.js";
import { setCachedSetting } from "../src/services/systemSettingService.js";
import { cancelBooking } from "../src/controllers/bookingController.js";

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

test("cancelBooking allows owner to cancel pending/accepted bookings across all 3 categories with optional reason", async () => {
  const origBookingFindOne = Booking.findOne;
  const origBookingUpdate = Booking.findOneAndUpdate;
  const origVehicleUpdate = Vehicle.findByIdAndUpdate;
  const origDriverFindById = Driver.findById;
  const origAgencyFindById = Agency.findById;
  const origNotificationCreate = Notification.create;

  const ownerId = new mongoose.Types.ObjectId();
  const driverId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const agencyId = new mongoose.Types.ObjectId();
  const agencyOwnerId = new mongoose.Types.ObjectId();
  const vehicleId = new mongoose.Types.ObjectId();

  try {
    setCachedSetting("booking.customerCancellationEnabled", true);
    Driver.findById = async () => ({ _id: driverId, user: driverUserId });
    Agency.findById = async () => ({ _id: agencyId, owner: agencyOwnerId });
    Vehicle.findByIdAndUpdate = async () => ({});
    Notification.create = async () => ({});

    for (const [serviceCategory, bookingStatus] of [
      ["EV_PASSENGER", "pending"],
      ["TAXI", "accepted"],
      ["GOODS_TRANSPORT", "accepted"]
    ]) {
      const bookingId = new mongoose.Types.ObjectId();
      Booking.findOne = async () => ({
        _id: bookingId,
        bookingId: "BOOKING-CANCEL-1",
        customer: ownerId,
        driver: driverId,
        agency: agencyId,
        vehicle: vehicleId,
        serviceCategory,
        bookingStatus,
        paymentMethod: "COD"
      });
      Booking.findOneAndUpdate = async (_f, update) => ({
        _id: bookingId,
        bookingId: "BOOKING-CANCEL-1",
        customer: ownerId,
        driver: driverId,
        agency: agencyId,
        vehicle: vehicleId,
        serviceCategory,
        ...update.$set
      });

      const res = mockRes();
      await cancelBooking(
        { params: { id: String(bookingId) }, user: { _id: ownerId, role: "customer" }, body: {} },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data.booking.bookingStatus, "cancelled");
      assert.equal(res.body.data.booking.cancellationReason, "");
      assert.equal(res.body.data.booking.startOtpHash, undefined);
    }
  } finally {
    Booking.findOne = origBookingFindOne;
    Booking.findOneAndUpdate = origBookingUpdate;
    Vehicle.findByIdAndUpdate = origVehicleUpdate;
    Driver.findById = origDriverFindById;
    Agency.findById = origAgencyFindById;
    Notification.create = origNotificationCreate;
  }
});

test("cancelBooking rejects non-owner (403), started/completed (400), and duplicate cancel (409)", async () => {
  const origBookingFindOne = Booking.findOne;
  const origBookingFindById = Booking.findById;

  const ownerId = new mongoose.Types.ObjectId();
  const otherCustomerId = new mongoose.Types.ObjectId();
  const bookingId = new mongoose.Types.ObjectId();

  try {
    setCachedSetting("booking.customerCancellationEnabled", true);

    // 1. Non-owner -> 403
    Booking.findOne = async () => null;
    Booking.findById = () => ({ select: async () => ({ _id: bookingId, customer: ownerId }) });
    let res = mockRes();
    await cancelBooking(
      { params: { id: String(bookingId) }, user: { _id: otherCustomerId, role: "customer" }, body: {} },
      res
    );
    assert.equal(res.statusCode, 403);

    // 2. Duplicate cancellation -> 409
    Booking.findOne = async () => ({
      _id: bookingId,
      customer: ownerId,
      bookingStatus: "cancelled",
      cancelledAt: new Date()
    });
    res = mockRes();
    await cancelBooking(
      { params: { id: String(bookingId) }, user: { _id: ownerId, role: "customer" }, body: {} },
      res
    );
    assert.equal(res.statusCode, 409);

    // 3. Started / trip-completed / completed -> 400
    for (const badState of [
      { bookingStatus: "in-progress", startedAt: new Date() },
      { bookingStatus: "in-progress", tripCompletedAt: new Date() },
      { bookingStatus: "completed", completedAt: new Date() }
    ]) {
      Booking.findOne = async () => ({
        _id: bookingId,
        customer: ownerId,
        ...badState
      });
      res = mockRes();
      await cancelBooking(
        { params: { id: String(bookingId) }, user: { _id: ownerId, role: "customer" }, body: {} },
        res
      );
      assert.equal(res.statusCode, 400);
    }
  } finally {
    Booking.findOne = origBookingFindOne;
    Booking.findById = origBookingFindById;
  }
});
