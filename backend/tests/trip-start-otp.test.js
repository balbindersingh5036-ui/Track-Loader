import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Booking from "../src/models/Booking.js";
import Driver from "../src/models/Driver.js";
import Vehicle from "../src/models/Vehicle.js";
import Notification from "../src/models/Notification.js";
import { acceptBooking, generateBookingStartOtp, getBookingById, startTrip } from "../src/controllers/bookingController.js";
import {
  encryptCustomerStartOtp,
  generateStartOtpCode,
  hashStartOtp,
  verifyStartOtpHash
} from "../src/utils/tripStartOtp.js";

const mockRes = () => {
  const res = {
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
  };
  return res;
};

const makeSelectChain = (doc) => ({
  select: async () => doc
});

const makePopulateChain = (doc) => ({
  select() {
    return this;
  },
  populate() {
    return this;
  },
  then(resolve, reject) {
    return Promise.resolve(doc).then(resolve, reject);
  }
});

test("tripStartOtp utility generates 6-digit codes, hashes, verifies, and encrypts/decrypts", () => {
  const id = new mongoose.Types.ObjectId();
  const code = generateStartOtpCode();
  assert.match(code, /^\d{6}$/);
  const hashed = hashStartOtp(code, id);
  assert.equal(verifyStartOtpHash(code, hashed, id), true);
  assert.equal(verifyStartOtpHash("000000", hashed, id), code === "000000");
  assert.equal(verifyStartOtpHash("abc123", hashed, id), false);
  const enc = encryptCustomerStartOtp(code, id);
  assert.ok(enc.includes(":"));
});

test("acceptBooking generates 6-digit OTP for TAXI and strips OTP from driver response", async () => {
  const origDriverFindOne = Driver.findOne;
  const origBookingFindOne = Booking.findOne;
  const origBookingCount = Booking.countDocuments;
  const origVehicleFindOne = Vehicle.findOne;
  const origBookingUpdate = Booking.findOneAndUpdate;
  const origNotificationCreate = Notification.create;

  const driverId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const vehicleId = new mongoose.Types.ObjectId();
  const customerId = new mongoose.Types.ObjectId();
  const bookingId = new mongoose.Types.ObjectId();
  let capturedSet = null;

  try {
    Driver.findOne = async () => ({
      _id: driverId,
      user: driverUserId,
      approvalStatus: "approved",
      isActive: true,
      documents: {
        idProof: { status: "approved" },
        drivingLicense: { status: "approved" }
      }
    });
    Booking.findOne = () =>
      makeSelectChain({
        _id: bookingId,
        driver: driverId,
        vehicle: vehicleId,
        customer: customerId,
        serviceCategory: "TAXI",
        vehicleType: "sedan",
        bookingStatus: "pending",
        assignmentStatus: "pending_acceptance",
        weight: { value: 0, unit: "kg" }
      });
    Booking.countDocuments = async () => 0;
    Vehicle.findOne = async () => ({
      _id: vehicleId,
      driver: driverId,
      vehicleType: "sedan",
      isActive: true,
      documents: {
        registration: { status: "approved" },
        insurance: { status: "approved" }
      }
    });
    Booking.findOneAndUpdate = async (_filter, update) => {
      capturedSet = update.$set;
      return {
        _id: bookingId,
        bookingId: "BOOKING-OTP-1",
        driver: driverId,
        customer: customerId,
        serviceCategory: "TAXI",
        vehicleType: "sedan",
        bookingStatus: "accepted",
        ...update.$set
      };
    };
    Notification.create = async () => ({});

    const req = { params: { id: String(bookingId) }, user: { _id: driverUserId, role: "driver" } };
    const res = mockRes();
    await acceptBooking(req, res);

    assert.equal(res.statusCode, 200);
    assert.ok(capturedSet.startOtpHash);
    assert.ok(capturedSet.startOtpEncrypted);
    assert.ok(capturedSet.startOtpExpiresAt instanceof Date);
    assert.equal(res.body.data.booking.startOtp, undefined);
    assert.equal(res.body.data.booking.startOtpHash, undefined);
    assert.equal(res.body.data.booking.startOtpEncrypted, undefined);
  } finally {
    Driver.findOne = origDriverFindOne;
    Booking.findOne = origBookingFindOne;
    Booking.countDocuments = origBookingCount;
    Vehicle.findOne = origVehicleFindOne;
    Booking.findOneAndUpdate = origBookingUpdate;
    Notification.create = origNotificationCreate;
  }
});

test("getBookingById exposes Start OTP to owning customer only, never to driver", async () => {
  const origBookingFindById = Booking.findById;
  const origDriverFindOne = Driver.findOne;

  const bookingId = new mongoose.Types.ObjectId();
  const customerId = new mongoose.Types.ObjectId();
  const driverId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const otp = "482913";
  const futureDate = new Date(Date.now() + 5 * 60 * 1000);

  const mockBookingDoc = {
    _id: bookingId,
    bookingId: "BOOKING-OTP-2",
    customer: { _id: customerId },
    driver: { _id: driverId },
    serviceCategory: "EV_PASSENGER",
    vehicleType: "electric-rickshaw",
    bookingStatus: "accepted",
    startOtpEncrypted: encryptCustomerStartOtp(otp, bookingId),
    startOtpExpiresAt: futureDate,
    startOtpUsedAt: null
  };

  try {
    Booking.findById = () => makePopulateChain(mockBookingDoc);
    Driver.findOne = async () => ({ _id: driverId, user: driverUserId });

    const custRes = mockRes();
    await getBookingById(
      { params: { id: String(bookingId) }, user: { _id: customerId, role: "customer" } },
      custRes
    );
    assert.equal(custRes.statusCode, 200);
    assert.equal(custRes.body.data.booking.startOtp, otp);
    assert.equal(custRes.body.data.booking.startOtpEncrypted, undefined);

    const drvRes = mockRes();
    await getBookingById(
      { params: { id: String(bookingId) }, user: { _id: driverUserId, role: "driver" } },
      drvRes
    );
    assert.equal(drvRes.statusCode, 200);
    assert.equal(drvRes.body.data.booking.startOtp, undefined);
    assert.equal(drvRes.body.data.booking.startOtpEncrypted, undefined);
  } finally {
    Booking.findById = origBookingFindById;
    Driver.findOne = origDriverFindOne;
  }
});

test("startTrip for TAXI/EV_PASSENGER: verifies OTP, rejects wrong/expired/reused/unassigned, ignores loadedAt", async () => {
  const origDriverFindOne = Driver.findOne;
  const origBookingFindOne = Booking.findOne;
  const origBookingUpdate = Booking.findOneAndUpdate;
  const origNotificationCreate = Notification.create;

  const driverId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const customerId = new mongoose.Types.ObjectId();
  const bookingId = new mongoose.Types.ObjectId();
  const validOtp = "654321";
  const validHash = hashStartOtp(validOtp, bookingId);

  try {
    Driver.findOne = async () => ({ _id: driverId, user: driverUserId });
    Notification.create = async () => ({});

    // 1. Unassigned driver
    Booking.findOne = () => makeSelectChain(null);
    let res = mockRes();
    await startTrip(
      { params: { id: String(bookingId) }, user: { _id: driverUserId, role: "driver" }, body: { otp: validOtp } },
      res
    );
    assert.equal(res.statusCode, 403);

    // 2. Incorrect OTP
    let attemptsRecorded = 0;
    Booking.findOne = () =>
      makeSelectChain({
        _id: bookingId,
        driver: driverId,
        customer: customerId,
        serviceCategory: "TAXI",
        vehicleType: "sedan",
        bookingStatus: "accepted",
        loadedAt: null,
        startOtpHash: validHash,
        startOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
        startOtpUsedAt: null,
        startOtpAttempts: 0
      });
    Booking.findOneAndUpdate = async (_f, update) => {
      attemptsRecorded = update.$set.startOtpAttempts;
      return {};
    };
    res = mockRes();
    await startTrip(
      { params: { id: String(bookingId) }, user: { _id: driverUserId, role: "driver" }, body: { otp: "111111" } },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.equal(attemptsRecorded, 1);

    // 3. Expired OTP
    Booking.findOne = () =>
      makeSelectChain({
        _id: bookingId,
        driver: driverId,
        customer: customerId,
        serviceCategory: "EV_PASSENGER",
        vehicleType: "electric-rickshaw",
        bookingStatus: "accepted",
        loadedAt: null,
        startOtpHash: validHash,
        startOtpExpiresAt: new Date(Date.now() - 1000),
        startOtpUsedAt: null,
        startOtpAttempts: 0
      });
    res = mockRes();
    await startTrip(
      { params: { id: String(bookingId) }, user: { _id: driverUserId, role: "driver" }, body: { otp: validOtp } },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /expired/i);

    // 4. Reused OTP
    Booking.findOne = () =>
      makeSelectChain({
        _id: bookingId,
        driver: driverId,
        customer: customerId,
        serviceCategory: "TAXI",
        vehicleType: "sedan",
        bookingStatus: "accepted",
        loadedAt: null,
        startOtpHash: validHash,
        startOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
        startOtpUsedAt: new Date(),
        startOtpAttempts: 0
      });
    res = mockRes();
    await startTrip(
      { params: { id: String(bookingId) }, user: { _id: driverUserId, role: "driver" }, body: { otp: validOtp } },
      res
    );
    assert.equal(res.statusCode, 409);

    // 5. Correct OTP -> starts without loadedAt
    Booking.findOne = () =>
      makeSelectChain({
        _id: bookingId,
        driver: driverId,
        customer: customerId,
        serviceCategory: "TAXI",
        vehicleType: "sedan",
        bookingStatus: "accepted",
        loadedAt: null,
        startOtpHash: validHash,
        startOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
        startOtpUsedAt: null,
        startOtpAttempts: 0
      });
    Booking.findOneAndUpdate = async (_f, update) => ({
      _id: bookingId,
      driver: driverId,
      customer: customerId,
      serviceCategory: "TAXI",
      vehicleType: "sedan",
      ...update.$set
    });
    res = mockRes();
    await startTrip(
      { params: { id: String(bookingId) }, user: { _id: driverUserId, role: "driver" }, body: { otp: validOtp } },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.booking.bookingStatus, "in-progress");
    assert.ok(res.body.data.booking.startedAt);
    assert.equal(res.body.data.booking.startOtpUsedAt, undefined);
  } finally {
    Driver.findOne = origDriverFindOne;
    Booking.findOne = origBookingFindOne;
    Booking.findOneAndUpdate = origBookingUpdate;
    Notification.create = origNotificationCreate;
  }
});

test("startTrip preserves Goods Transport loadedAt requirement and starts without OTP when loaded", async () => {
  const origDriverFindOne = Driver.findOne;
  const origBookingFindOne = Booking.findOne;
  const origBookingUpdate = Booking.findOneAndUpdate;
  const origNotificationCreate = Notification.create;

  const driverId = new mongoose.Types.ObjectId();
  const driverUserId = new mongoose.Types.ObjectId();
  const customerId = new mongoose.Types.ObjectId();
  const bookingId = new mongoose.Types.ObjectId();

  try {
    Driver.findOne = async () => ({ _id: driverId, user: driverUserId });
    Notification.create = async () => ({});

    // Goods without loadedAt -> 409
    Booking.findOne = () =>
      makeSelectChain({
        _id: bookingId,
        driver: driverId,
        customer: customerId,
        serviceCategory: "GOODS_TRANSPORT",
        vehicleType: "mini-truck",
        bookingStatus: "accepted",
        loadedAt: null
      });
    let res = mockRes();
    await startTrip(
      { params: { id: String(bookingId) }, user: { _id: driverUserId, role: "driver" }, body: {} },
      res
    );
    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /Confirm pickup arrival and loading/i);

    // Goods with loadedAt -> starts without OTP
    Booking.findOne = () =>
      makeSelectChain({
        _id: bookingId,
        driver: driverId,
        customer: customerId,
        serviceCategory: "GOODS_TRANSPORT",
        vehicleType: "mini-truck",
        bookingStatus: "accepted",
        loadedAt: new Date()
      });
    Booking.findOneAndUpdate = async (_f, update) => ({
      _id: bookingId,
      driver: driverId,
      customer: customerId,
      serviceCategory: "GOODS_TRANSPORT",
      vehicleType: "mini-truck",
      ...update.$set
    });
    res = mockRes();
    await startTrip(
      { params: { id: String(bookingId) }, user: { _id: driverUserId, role: "driver" }, body: {} },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.booking.bookingStatus, "in-progress");
  } finally {
    Driver.findOne = origDriverFindOne;
    Booking.findOne = origBookingFindOne;
    Booking.findOneAndUpdate = origBookingUpdate;
    Notification.create = origNotificationCreate;
  }
});

test("generateBookingStartOtp enforces ownership, role, status, rate limits, regeneration, and supports all 3 categories", async () => {
  const origBookingFindById = Booking.findById;
  const origBookingUpdate = Booking.findOneAndUpdate;

  const ownerId = new mongoose.Types.ObjectId();
  const otherCustomerId = new mongoose.Types.ObjectId();
  const bookingId = new mongoose.Types.ObjectId();

  try {
    // 1. Driver / non-customer role rejected
    let res = mockRes();
    await generateBookingStartOtp(
      { params: { id: String(bookingId) }, user: { _id: ownerId, role: "driver" } },
      res
    );
    assert.equal(res.statusCode, 403);

    // 2. Non-owner customer rejected
    Booking.findById = () =>
      makeSelectChain({
        _id: bookingId,
        customer: ownerId,
        bookingStatus: "accepted",
        serviceCategory: "TAXI",
        vehicleType: "sedan"
      });
    res = mockRes();
    await generateBookingStartOtp(
      { params: { id: String(bookingId) }, user: { _id: otherCustomerId, role: "customer" } },
      res
    );
    assert.equal(res.statusCode, 403);

    // 3. Cancelled / started / completed / pending rejected with 409
    for (const badState of [
      { bookingStatus: "pending" },
      { bookingStatus: "in-progress", startedAt: new Date() },
      { bookingStatus: "completed", completedAt: new Date() },
      { bookingStatus: "cancelled", cancelledAt: new Date() }
    ]) {
      Booking.findById = () =>
        makeSelectChain({
          _id: bookingId,
          customer: ownerId,
          serviceCategory: "TAXI",
          vehicleType: "sedan",
          ...badState
        });
      res = mockRes();
      await generateBookingStartOtp(
        { params: { id: String(bookingId) }, user: { _id: ownerId, role: "customer" } },
        res
      );
      assert.equal(res.statusCode, 409);
    }

    // 4. Rate-limit cooldown (within 30s) -> 429
    Booking.findById = () =>
      makeSelectChain({
        _id: bookingId,
        customer: ownerId,
        bookingStatus: "accepted",
        serviceCategory: "TAXI",
        vehicleType: "sedan",
        startOtpLastGeneratedAt: new Date(Date.now() - 5000),
        startOtpGenerateCount: 1
      });
    res = mockRes();
    await generateBookingStartOtp(
      { params: { id: String(bookingId) }, user: { _id: ownerId, role: "customer" } },
      res
    );
    assert.equal(res.statusCode, 429);

    // 5. Legacy accepted BOOKING-0035 style recovery across EV_PASSENGER, TAXI, GOODS_TRANSPORT
    for (const [serviceCategory, vehicleType] of [
      ["EV_PASSENGER", "electric-rickshaw"],
      ["TAXI", "sedan"],
      ["GOODS_TRANSPORT", "mini-truck"]
    ]) {
      let capturedSet = null;
      Booking.findById = () =>
        makeSelectChain({
          _id: bookingId,
          bookingId: "BOOKING-0035",
          customer: ownerId,
          bookingStatus: "accepted",
          serviceCategory,
          vehicleType,
          startedAt: null,
          completedAt: null,
          cancelledAt: null,
          startOtpHash: null,
          startOtpEncrypted: null,
          startOtpExpiresAt: null,
          startOtpGenerateCount: 0
        });
      Booking.findOneAndUpdate = async (_filter, update) => {
        capturedSet = update.$set;
        return {
          _id: bookingId,
          bookingId: "BOOKING-0035",
          customer: ownerId,
          bookingStatus: "accepted",
          serviceCategory,
          vehicleType,
          ...update.$set
        };
      };

      res = mockRes();
      await generateBookingStartOtp(
        { params: { id: String(bookingId) }, user: { _id: ownerId, role: "customer" } },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.match(res.body.data.startOtp, /^\d{6}$/);
      assert.ok(res.body.data.startOtpExpiresAt instanceof Date);
      assert.equal(verifyStartOtpHash(res.body.data.startOtp, capturedSet.startOtpHash, bookingId), true);
      assert.equal(res.body.data.booking.startOtpHash, undefined);
      assert.equal(res.body.data.booking.startOtpEncrypted, undefined);
    }

    // 6. Regeneration invalidates previous OTP
    const oldOtp = "112233";
    let newHash = null;
    Booking.findById = () =>
      makeSelectChain({
        _id: bookingId,
        customer: ownerId,
        bookingStatus: "accepted",
        serviceCategory: "TAXI",
        vehicleType: "sedan",
        startOtpHash: hashStartOtp(oldOtp, bookingId),
        startOtpLastGeneratedAt: new Date(Date.now() - 60 * 1000),
        startOtpGenerateCount: 1
      });
    Booking.findOneAndUpdate = async (_f, update) => {
      newHash = update.$set.startOtpHash;
      return {
        _id: bookingId,
        customer: ownerId,
        bookingStatus: "accepted",
        serviceCategory: "TAXI",
        vehicleType: "sedan",
        ...update.$set
      };
    };
    res = mockRes();
    await generateBookingStartOtp(
      { params: { id: String(bookingId) }, user: { _id: ownerId, role: "customer" } },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(verifyStartOtpHash(res.body.data.startOtp, newHash, bookingId), true);
    if (res.body.data.startOtp !== oldOtp) {
      assert.equal(verifyStartOtpHash(oldOtp, newHash, bookingId), false);
    }
  } finally {
    Booking.findById = origBookingFindById;
    Booking.findOneAndUpdate = origBookingUpdate;
  }
});
