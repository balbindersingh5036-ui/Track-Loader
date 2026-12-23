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

test("GET /api/vehicles returns approved available Tata Sedan for any intercity route", async (t) => {
  t.mock.method(SystemSetting, "findOne", async () => ({ value: true }));
  t.mock.method(Vehicle, "find", () => {
    const tata = makeTataSedan({ serviceAreas: ["Jammu"] });
    tata.driver.agency = tata.agency;
    return mockQuery([tata]);
  });

  const routes = [
    ["Lucknow, Uttar Pradesh", "New Delhi, Delhi"],
    ["Jammu, Jammu and Kashmir", "Prayagraj, Uttar Pradesh"],
    ["Delhi", "Mumbai, Maharashtra"],
    ["Prayagraj, Uttar Pradesh", "Lucknow, Uttar Pradesh"]
  ];

  for (const [pickupAddress, dropAddress] of routes) {
    const res = createResponse();
    await getVehicles({
      query: {
        serviceCategory: "TAXI",
        vehicleType: "sedan",
        pickupAddress,
        dropAddress
      }
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.vehicles.length, 1, `Expected Tata Sedan for ${pickupAddress} -> ${dropAddress}`);
  }
});

test("Instant TAXI booking succeeds for intercity routes (Lucknow -> Delhi, Jammu -> Prayagraj)", async (t) => {
  const customerId = new mongoose.Types.ObjectId();

  clearRouteCache();
  clearFareCache();
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({
      routes: [{ summary: { distance: 500000, duration: 28800 }, geometry: "" }]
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
  t.mock.method(Booking, "findOne", async () => null);
  t.mock.method(Booking, "exists", async () => null);
  t.mock.method(Booking.prototype, "save", async function () {
    return this;
  });
  t.mock.method(Notification.prototype, "save", async function () {
    return this;
  });
  t.mock.method(User, "find", async () => []);

  const intercityRoutes = [
    {
      pickup: { address: "Hazratganj, Lucknow", latitude: 26.8467, longitude: 80.9462 },
      drop: { address: "Connaught Place, New Delhi", latitude: 28.6315, longitude: 77.2167 }
    },
    {
      pickup: { address: "Jammu Railway Station, Jammu", latitude: 32.7066, longitude: 74.8805 },
      drop: { address: "Civil Lines, Prayagraj", latitude: 25.4358, longitude: 81.8463 }
    }
  ];

  for (const route of intercityRoutes) {
    const tata = makeTataSedan({ serviceAreas: ["Jammu"] });
    tata.driver.agency = tata.agency;
    t.mock.method(Vehicle, "findById", () => mockQuery(tata));
    t.mock.method(Vehicle, "findOneAndUpdate", async (filter) => ({
      _id: filter._id,
      isAvailable: false
    }));

    const res = createResponse();
    await createBooking({
      user: { _id: customerId },
      body: {
        pickup: route.pickup,
        drop: route.drop,
        vehicleType: "sedan",
        serviceCategory: SERVICE_CATEGORIES.TAXI,
        vehicle: tata._id.toString(),
        passengerCount: 2,
        weight: { value: 0, unit: "kg" },
        preferredPickupDate: "2026-12-23",
        preferredPickupTime: "23:55",
        bookingMode: "instant",
        paymentMethod: "COD"
      }
    }, res);

    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
  }
});

test("Instant TAXI booking still rejects unapproved, inactive, and unavailable vehicles with 409", async (t) => {
  const customerId = new mongoose.Types.ObjectId();
  t.mock.method(SystemSetting, "findOne", async () => ({ value: true }));

  const cases = [
    {
      name: "unapproved",
      vehicle: makeTataSedan({
        documents: {
          registration: { status: "pending" },
          insurance: { status: "approved" }
        }
      })
    },
    {
      name: "inactive",
      vehicle: makeTataSedan({ isActive: false })
    },
    {
      name: "unavailable",
      vehicle: makeTataSedan({ isAvailable: false })
    }
  ];

  for (const tc of cases) {
    tc.vehicle.driver.agency = tc.vehicle.agency;
    t.mock.method(Vehicle, "findById", () => mockQuery(tc.vehicle));

    const res = createResponse();
    await createBooking({
      user: { _id: customerId },
      body: {
        pickup: { address: "Lucknow, Uttar Pradesh", latitude: 26.8467, longitude: 80.9462 },
        drop: { address: "Connaught Place, New Delhi", latitude: 28.6315, longitude: 77.2167 },
        vehicleType: "sedan",
        serviceCategory: SERVICE_CATEGORIES.TAXI,
        vehicle: tc.vehicle._id.toString(),
        passengerCount: 1,
        weight: { value: 0, unit: "kg" },
        preferredPickupDate: "2026-12-23",
        preferredPickupTime: "23:55",
        bookingMode: "instant",
        paymentMethod: "COD"
      }
    }, res);

    assert.equal(res.statusCode, 409, `${tc.name} should return 409`);
    assert.match(res.body.message, /Selected vehicle is not approved or available/);
  }
});

test("Passenger seating capacity restriction remains enforced during driver dispatch", async (t) => {
  const customerId = new mongoose.Types.ObjectId();
  const tata = makeTataSedan({ seatingCapacity: 4 });
  tata.driver.agency = tata.agency;

  clearRouteCache();
  clearFareCache();
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({
      routes: [{ summary: { distance: 120000, duration: 7200 }, geometry: "" }]
    })
  }));
  t.mock.method(SystemSetting, "findOne", async () => ({ value: true }));
  t.mock.method(Fare, "findOne", () => ({
    lean: async () => ({ baseFare: 100, includedDistanceKm: 5, perKmRate: 20, minimumFare: 100 })
  }));
  t.mock.method(Vehicle, "findById", () => mockQuery(tata));
  t.mock.method(Vehicle, "find", () => mockQuery([]));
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
      pickup: { address: "Prayagraj, Uttar Pradesh", latitude: 25.4358, longitude: 81.8463 },
      drop: { address: "Lucknow, Uttar Pradesh", latitude: 26.8467, longitude: 80.9462 },
      vehicleType: "sedan",
      serviceCategory: SERVICE_CATEGORIES.TAXI,
      vehicle: tata._id.toString(),
      passengerCount: 6,
      weight: { value: 0, unit: "kg" },
      preferredPickupDate: "2026-12-23",
      preferredPickupTime: "23:55",
      bookingMode: "instant",
      paymentMethod: "COD"
    }
  }, res);

  assert.equal(res.statusCode, 409, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
});
