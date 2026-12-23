import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

import Vehicle from "../src/models/Vehicle.js";
import Booking from "../src/models/Booking.js";
import Fare from "../src/models/Fare.js";
import Notification from "../src/models/Notification.js";
import SystemSetting from "../src/models/SystemSetting.js";
import User from "../src/models/User.js";
import { getVehicles } from "../src/controllers/vehicleController.js";
import { createBooking } from "../src/controllers/bookingController.js";
import { clearRouteCache } from "../src/services/routingService.js";
import { clearFareCache } from "../src/services/fareService.js";
import { SERVICE_CATEGORIES } from "../src/utils/vehicleCategories.js";

const createResponse = () => ({
  statusCode: 200,
  body: undefined,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(data) {
    this.body = data;
    return this;
  }
});

const mockQuery = (value) => ({
  populate() { return this; },
  sort() { return this; },
  lean() { return Promise.resolve(value); },
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); }
});

const makeTataSedan = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  vehicleMake: "Tata",
  vehicleModel: "Tata 2024",
  vehicleType: "sedan",
  serviceCategory: SERVICE_CATEGORIES.TAXI,
  fuelType: "petrol",
  seatingCapacity: 4,
  isAirConditioned: true,
  loadCapacity: { value: 0, unit: "kg" },
  isActive: true,
  isAvailable: true,
  serviceAreas: ["Jammu"],
  documents: {
    registration: { status: "approved" },
    insurance: { status: "approved" }
  },
  agency: {
    _id: new mongoose.Types.ObjectId(),
    owner: new mongoose.Types.ObjectId(),
    agencyName: "eytyety",
    approvalStatus: "approved",
    isActive: true
  },
  driver: {
    _id: new mongoose.Types.ObjectId(),
    user: { _id: new mongoose.Types.ObjectId(), role: "driver" },
    approvalStatus: "approved",
    isActive: true,
    isOnline: true,
    agencyAssociation: { status: "approved" },
    documents: {
      idProof: { status: "approved" },
      drivingLicense: { status: "approved" }
    }
  },
  ...overrides
});

test("GET /api/vehicles includes in-route TAXI and excludes out-of-route TAXI", async (t) => {
  const tata = makeTataSedan();
  tata.driver.agency = tata.agency;

  t.mock.method(SystemSetting, "findOne", async () => ({ value: true }));
  t.mock.method(Vehicle, "find", () => mockQuery([tata]));

  // In-route request (Jammu -> Jammu)
  const inRouteRes = createResponse();
  await getVehicles({
    query: {
      serviceCategory: "TAXI",
      vehicleType: "sedan",
      pickupAddress: "Jammu Railway Station, Jammu",
      dropAddress: "Gandhi Nagar, Jammu"
    }
  }, inRouteRes);

  assert.equal(inRouteRes.statusCode, 200);
  assert.equal(inRouteRes.body.data.vehicles.length, 1);

  // Out-of-route request (Delhi -> Noida)
  const outRouteRes = createResponse();
  await getVehicles({
    query: {
      serviceCategory: "TAXI",
      vehicleType: "sedan",
      pickupAddress: "Connaught Place, New Delhi",
      dropAddress: "Sector 18, Noida"
    }
  }, outRouteRes);

  assert.equal(outRouteRes.statusCode, 200);
  assert.equal(outRouteRes.body.data.vehicles.length, 0);
});

test("Instant TAXI booking succeeds for approved, available, in-route vehicle", async (t) => {
  const customerId = new mongoose.Types.ObjectId();
  const tata = makeTataSedan();
  tata.driver.agency = tata.agency;

  clearRouteCache();
  clearFareCache();
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({
      routes: [{ summary: { distance: 8500, duration: 900 }, geometry: "" }]
    })
  }));
  t.mock.method(SystemSetting, "findOne", async () => ({ value: true }));
  t.mock.method(Fare, "findOne", () => ({
    lean: async () => ({
      baseFare: 100,
      includedDistanceKm: 5,
      perKmRate: 20,
      minimumFare: 100
    })
  }));
  t.mock.method(Vehicle, "findById", () => mockQuery(tata));
  t.mock.method(Vehicle, "findOneAndUpdate", async (filter) => ({
    _id: filter._id,
    isAvailable: false
  }));
  t.mock.method(Booking, "findOne", async () => null);
  t.mock.method(Booking, "exists", async () => null);
  t.mock.method(Booking.prototype, "save", async function () {
    return this;
  });
  t.mock.method(Notification.prototype, "save", async function () {
    return this;
  });
  t.mock.method(User, "find", async () => []);

  const res = createResponse();
  await createBooking({
    user: { _id: customerId },
    body: {
      pickup: { address: "Jammu Railway Station, Jammu", latitude: 32.7066, longitude: 74.8805 },
      drop: { address: "Gandhi Nagar, Jammu", latitude: 32.7001, longitude: 74.8590 },
      vehicleType: "sedan",
      serviceCategory: SERVICE_CATEGORIES.TAXI,
      vehicle: tata._id.toString(),
      passengerCount: 2,
      weight: { value: 0, unit: "kg" },
      preferredPickupDate: "2026-12-23",
      preferredPickupTime: "23:30",
      bookingMode: "instant",
      paymentMethod: "COD"
    }
  }, res);

  assert.equal(res.statusCode, 201, JSON.stringify(res.body));
  assert.equal(res.body.success, true);
});

test("Instant TAXI booking rejects unapproved, unavailable, and out-of-route vehicles with 409", async (t) => {
  const customerId = new mongoose.Types.ObjectId();
  t.mock.method(SystemSetting, "findOne", async () => ({ value: true }));

  const cases = [
    {
      name: "out-of-route",
      vehicle: makeTataSedan({ serviceAreas: ["Jammu"] }),
      pickup: { address: "Connaught Place, New Delhi", latitude: 28.63, longitude: 77.21 },
      drop: { address: "Sector 18, Noida", latitude: 28.57, longitude: 77.32 }
    },
    {
      name: "unapproved",
      vehicle: makeTataSedan({
        documents: {
          registration: { status: "pending" },
          insurance: { status: "approved" }
        }
      }),
      pickup: { address: "Jammu Railway Station, Jammu", latitude: 32.7066, longitude: 74.8805 },
      drop: { address: "Gandhi Nagar, Jammu", latitude: 32.7001, longitude: 74.8590 }
    },
    {
      name: "unavailable",
      vehicle: makeTataSedan({ isAvailable: false }),
      pickup: { address: "Jammu Railway Station, Jammu", latitude: 32.7066, longitude: 74.8805 },
      drop: { address: "Gandhi Nagar, Jammu", latitude: 32.7001, longitude: 74.8590 }
    }
  ];

  for (const tc of cases) {
    tc.vehicle.driver.agency = tc.vehicle.agency;
    t.mock.method(Vehicle, "findById", () => mockQuery(tc.vehicle));

    const res = createResponse();
    await createBooking({
      user: { _id: customerId },
      body: {
        pickup: tc.pickup,
        drop: tc.drop,
        vehicleType: "sedan",
        serviceCategory: SERVICE_CATEGORIES.TAXI,
        vehicle: tc.vehicle._id.toString(),
        passengerCount: 1,
        preferredPickupDate: "2026-12-23",
        preferredPickupTime: "23:30",
        bookingMode: "instant",
        paymentMethod: "COD"
      }
    }, res);

    assert.equal(res.statusCode, 409, `${tc.name} should return 409`);
    assert.match(res.body.message, /Selected vehicle is not approved, available, and serving this route/);
  }
});
