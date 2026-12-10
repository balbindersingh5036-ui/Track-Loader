import test from "node:test";
import assert from "node:assert/strict";
import {
  CANONICAL_SERVICE_CATEGORIES,
  SERVICE_CATEGORIES,
  VEHICLE_TYPES_BY_CATEGORY,
  canonicalizeServiceCategory,
  isPassengerCategory,
  isGoodsCategory
} from "../src/utils/vehicleDisplay.js";

test("VEHICLE_TYPES_BY_CATEGORY exports all canonical categories with correct vehicle types", () => {
  assert.ok(VEHICLE_TYPES_BY_CATEGORY, "VEHICLE_TYPES_BY_CATEGORY should be defined");
  
  // EV_PASSENGER
  const evPass = VEHICLE_TYPES_BY_CATEGORY[SERVICE_CATEGORIES.EV_PASSENGER];
  assert.deepEqual(evPass, [
    "electric-rickshaw",
    "electric-passenger-three-wheeler",
    "other-electric-passenger"
  ]);
  assert.ok(!evPass.includes("electric-cargo-loader"), "electric-cargo-loader must NOT be in EV_PASSENGER");

  // TAXI
  const taxi = VEHICLE_TYPES_BY_CATEGORY[SERVICE_CATEGORIES.TAXI];
  assert.deepEqual(taxi, [
    "sedan",
    "hatchback",
    "suv"
  ]);

  // GOODS_TRANSPORT
  const goods = VEHICLE_TYPES_BY_CATEGORY[SERVICE_CATEGORIES.GOODS_TRANSPORT];
  assert.deepEqual(goods, [
    "pickup",
    "mini-truck",
    "small-truck",
    "medium-truck",
    "large-truck"
  ]);
});

test("VehicleSelectionScreen parameter cleaning: removes mismatched vehicleType", () => {
  // Simulates the exact logic from VehicleSelectionScreen.jsx lines 122-137
  const filterMismatchedVehicleType = (rawVehicleType, serviceCategory) => {
    let vehicleTypeParam = rawVehicleType;
    if (vehicleTypeParam === "all") vehicleTypeParam = undefined;

    const activeCat = serviceCategory && serviceCategory !== "all"
      ? canonicalizeServiceCategory(serviceCategory)
      : null;

    if (vehicleTypeParam && activeCat) {
      const allowed = VEHICLE_TYPES_BY_CATEGORY[activeCat] || [];
      if (!allowed.includes(vehicleTypeParam)) {
        vehicleTypeParam = undefined;
      }
    }
    return { vehicleTypeParam, activeCat };
  };

  // Case 1: electric-cargo-loader passed with EV_PASSENGER -> MUST be cleared
  const res1 = filterMismatchedVehicleType("electric-cargo-loader", "EV_PASSENGER");
  assert.equal(res1.vehicleTypeParam, undefined, "electric-cargo-loader must be removed for EV_PASSENGER");
  assert.equal(res1.activeCat, "EV_PASSENGER");

  // Case 2: electric-rickshaw passed with EV_PASSENGER -> MUST be kept
  const res2 = filterMismatchedVehicleType("electric-rickshaw", "EV_PASSENGER");
  assert.equal(res2.vehicleTypeParam, "electric-rickshaw", "electric-rickshaw must be kept for EV_PASSENGER");

  // Case 3: sedan passed with TAXI -> MUST be kept
  const res3 = filterMismatchedVehicleType("sedan", "TAXI");
  assert.equal(res3.vehicleTypeParam, "sedan", "sedan must be kept for TAXI");

  // Case 4: mini-truck passed with TAXI -> MUST be cleared
  const res4 = filterMismatchedVehicleType("mini-truck", "TAXI");
  assert.equal(res4.vehicleTypeParam, undefined, "mini-truck must be removed for TAXI");

  // Case 5: mini-truck passed with GOODS_TRANSPORT -> MUST be kept
  const res5 = filterMismatchedVehicleType("mini-truck", "GOODS_TRANSPORT");
  assert.equal(res5.vehicleTypeParam, "mini-truck", "mini-truck must be kept for GOODS_TRANSPORT");

  // Case 6: sedan passed with GOODS_TRANSPORT -> MUST be cleared
  const res6 = filterMismatchedVehicleType("sedan", "GOODS_TRANSPORT");
  assert.equal(res6.vehicleTypeParam, undefined, "sedan must be removed for GOODS_TRANSPORT");
});

test("Passenger vs Goods vehicle isolation in VehicleSelectionScreen filter", () => {
  const mockVehicles = [
    {
      _id: "v1",
      vehicleType: "electric-rickshaw",
      serviceCategory: "EV_PASSENGER",
      seatingCapacity: 4,
      agency: { _id: "a1", approvalStatus: "approved", isActive: true }
    },
    {
      _id: "v2",
      vehicleType: "sedan",
      serviceCategory: "TAXI",
      seatingCapacity: 4,
      agency: { _id: "a1", approvalStatus: "approved", isActive: true }
    },
    {
      _id: "v3",
      vehicleType: "mini-truck",
      serviceCategory: "GOODS_TRANSPORT",
      loadCapacity: { value: 1000, unit: "kg" },
      agency: { _id: "a1", approvalStatus: "approved", isActive: true }
    },
    {
      _id: "v4",
      vehicleType: "electric-cargo-loader",
      serviceCategory: "EV_GOODS",
      loadCapacity: { value: 500, unit: "kg" },
      agency: { _id: "a1", approvalStatus: "approved", isActive: true }
    }
  ];

  // Passenger filtering logic from VehicleSelectionScreen
  const filterPassengerVehicles = (vehicles, passengerCount = 1) => {
    return vehicles.filter((vehicle) => {
      if (isGoodsCategory(vehicle)) return false;
      const seats = Number(vehicle.seatingCapacity || 4);
      return seats >= passengerCount;
    });
  };

  // Goods filtering logic from VehicleSelectionScreen
  const filterGoodsVehicles = (vehicles, requestedWeightKg = 100) => {
    return vehicles.filter((vehicle) => {
      if (isPassengerCategory(vehicle)) return false;
      const capacityKg =
        vehicle.loadCapacity?.unit === "ton"
          ? Number(vehicle.loadCapacity.value || 0) * 1000
          : Number(vehicle.loadCapacity?.value || 0);
      return capacityKg >= requestedWeightKg;
    });
  };

  const passengerResult = filterPassengerVehicles(mockVehicles);
  assert.equal(passengerResult.length, 2, "Passenger flow should only return 2 passenger vehicles");
  assert.deepEqual(passengerResult.map(v => v.vehicleType), ["electric-rickshaw", "sedan"]);

  const goodsResult = filterGoodsVehicles(mockVehicles);
  assert.equal(goodsResult.length, 2, "Goods flow should only return 2 goods vehicles");
  assert.deepEqual(goodsResult.map(v => v.vehicleType), ["mini-truck", "electric-cargo-loader"]);
});
