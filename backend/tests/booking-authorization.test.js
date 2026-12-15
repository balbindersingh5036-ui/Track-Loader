import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Booking from "../src/models/Booking.js";
import Driver from "../src/models/Driver.js";
import Agency from "../src/models/Agency.js";
import { getBookingById, getDriverRequests } from "../src/controllers/bookingController.js";
import { encryptCustomerStartOtp, hashStartOtp } from "../src/utils/tripStartOtp.js";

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

test("getBookingById enforces customer, driver, unassigned-driver, agency, admin, and unsupported-role access + OTP isolation", async () => {
  const origBookingFindById = Booking.findById;
  const origDriverFindOne = Driver.findOne;
  const origAgencyFindOne = Agency.findOne;

  const bookingId = new mongoose.Types.ObjectId();
  const customerA = new mongoose.Types.ObjectId();
  const customerB = new mongoose.Types.ObjectId();
  const driverAUser = new mongoose.Types.ObjectId();
  const driverAProfile = new mongoose.Types.ObjectId();
  const driverBUser = new mongoose.Types.ObjectId();
  const driverBProfile = new mongoose.Types.ObjectId();
  const agencyAOwner = new mongoose.Types.ObjectId();
  const agencyAId = new mongoose.Types.ObjectId();
  const agencyBOwner = new mongoose.Types.ObjectId();
  const agencyBId = new mongoose.Types.ObjectId();
  const adminUser = new mongoose.Types.ObjectId();

  const otp = "739104";
  const futureDate = new Date(Date.now() + 8 * 60 * 1000);

  const assignedBooking = {
    _id: bookingId,
    bookingId: "BOOKING-AUTH-1",
    customer: { _id: customerA },
    driver: { _id: driverAProfile },
    agency: agencyAId,
    serviceCategory: "EV_PASSENGER",
    vehicleType: "electric-rickshaw",
    bookingStatus: "accepted",
    startOtpHash: hashStartOtp(otp, bookingId),
    startOtpEncrypted: encryptCustomerStartOtp(otp, bookingId),
    startOtpExpiresAt: futureDate,
    startOtpUsedAt: null
  };

  const unassignedBooking = {
    _id: bookingId,
    bookingId: "BOOKING-AUTH-UNASSIGNED",
    customer: { _id: customerA },
    driver: null,
    agency: agencyAId,
    serviceCategory: "TAXI",
    vehicleType: "sedan",
    bookingStatus: "pending"
  };

  try {
    Driver.findOne = async ({ user }) => {
      if (String(user) === String(driverAUser)) return { _id: driverAProfile, user: driverAUser };
      if (String(user) === String(driverBUser)) return { _id: driverBProfile, user: driverBUser };
      return null;
    };
    Agency.findOne = async ({ owner }) => {
      if (String(owner) === String(agencyAOwner)) return { _id: agencyAId, owner: agencyAOwner };
      if (String(owner) === String(agencyBOwner)) return { _id: agencyBId, owner: agencyBOwner };
      return null;
    };

    // 1. Customer B cannot access Customer A's booking
    Booking.findById = () => makePopulateChain(assignedBooking);
    let res = mockRes();
    await getBookingById({ params: { id: String(bookingId) }, user: { _id: customerB, role: "customer" } }, res);
    assert.equal(res.statusCode, 403);

    // 2. Driver B cannot access Driver A's booking
    res = mockRes();
    await getBookingById({ params: { id: String(bookingId) }, user: { _id: driverBUser, role: "driver" } }, res);
    assert.equal(res.statusCode, 403);

    // 3. Any driver cannot access an unassigned booking
    Booking.findById = () => makePopulateChain(unassignedBooking);
    res = mockRes();
    await getBookingById({ params: { id: String(bookingId) }, user: { _id: driverAUser, role: "driver" } }, res);
    assert.equal(res.statusCode, 403);

    // 4. Agency B cannot access Agency A's booking
    Booking.findById = () => makePopulateChain(assignedBooking);
    res = mockRes();
    await getBookingById({ params: { id: String(bookingId) }, user: { _id: agencyBOwner, role: "agency" } }, res);
    assert.equal(res.statusCode, 403);

    // 5. Unsupported role rejected with 403
    res = mockRes();
    await getBookingById({ params: { id: String(bookingId) }, user: { _id: adminUser, role: "guest" } }, res);
    assert.equal(res.statusCode, 403);

    // 6. Owning Customer A gets 200 + plaintext startOtp, without hash/encrypted fields
    res = mockRes();
    await getBookingById({ params: { id: String(bookingId) }, user: { _id: customerA, role: "customer" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.booking.startOtp, otp);
    assert.equal(res.body.data.booking.startOtpHash, undefined);
    assert.equal(res.body.data.booking.startOtpEncrypted, undefined);

    // 7. Assigned Driver A gets 200 WITHOUT any OTP fields
    res = mockRes();
    await getBookingById({ params: { id: String(bookingId) }, user: { _id: driverAUser, role: "driver" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.booking.startOtp, undefined);
    assert.equal(res.body.data.booking.startOtpHash, undefined);
    assert.equal(res.body.data.booking.startOtpEncrypted, undefined);

    // 8. Owning Agency A gets 200 WITHOUT any OTP fields
    res = mockRes();
    await getBookingById({ params: { id: String(bookingId) }, user: { _id: agencyAOwner, role: "agency" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.booking.startOtp, undefined);
    assert.equal(res.body.data.booking.startOtpHash, undefined);
    assert.equal(res.body.data.booking.startOtpEncrypted, undefined);

    // 9. Admin gets 200 WITHOUT any OTP fields
    res = mockRes();
    await getBookingById({ params: { id: String(bookingId) }, user: { _id: adminUser, role: "admin" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.booking.startOtp, undefined);
    assert.equal(res.body.data.booking.startOtpHash, undefined);
    assert.equal(res.body.data.booking.startOtpEncrypted, undefined);
  } finally {
    Booking.findById = origBookingFindById;
    Driver.findOne = origDriverFindOne;
    Agency.findOne = origAgencyFindOne;
  }
});

test("getDriverRequests resolves driver strictly via Driver.findOne({ user: req.user._id }) without findById fallback", async () => {
  const origDriverFindOne = Driver.findOne;
  const origDriverFindById = Driver.findById;
  let findByIdCalled = false;

  try {
    Driver.findOne = async () => null;
    Driver.findById = async () => {
      findByIdCalled = true;
      return { _id: new mongoose.Types.ObjectId(), approvalStatus: "approved", isActive: true };
    };

    const res = mockRes();
    await getDriverRequests(
      { query: {}, user: { _id: new mongoose.Types.ObjectId(), role: "driver" } },
      res
    );
    assert.equal(findByIdCalled, false);
    assert.equal(res.statusCode, 404);
  } finally {
    Driver.findOne = origDriverFindOne;
    Driver.findById = origDriverFindById;
  }
});
