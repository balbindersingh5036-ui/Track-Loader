import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSimulatorBreakdown, SIMULATOR_TABS } from '../src/utils/fareSimulator.js';

const EV_AND_TAXI_TYPES = [
  'electric-rickshaw',
  'electric-passenger-three-wheeler',
  'other-electric-passenger',
  'sedan',
  'hatchback',
  'suv'
];

test('SIMULATOR_TABS exposes 3 independent categories', () => {
  assert.deepEqual(
    SIMULATOR_TABS.map((t) => t.key),
    ['EV_PASSENGER', 'TAXI', 'GOODS_TRANSPORT']
  );
});

test('EV Passenger and Taxi simulators calculate 100 + max(0, dist - 5) * 20 from saved config', () => {
  for (const type of EV_AND_TAXI_TYPES) {
    const tab = type.includes('electric') ? 'EV_PASSENGER' : 'TAXI';
    const savedConfig = {
      vehicleType: type,
      baseFare: 100,
      includedDistanceKm: 5,
      perKmRate: 20,
      minimumFare: 100,
      waitingCharge: 60,
      nightChargePercent: 25,
      perTonRate: 999, // Must never be used for passenger
      loadingCharge: 500,
      unloadingCharge: 500,
      isActive: true
    };

    // 3 km -> within 5 km included -> 100
    const res3 = calculateSimulatorBreakdown(tab, savedConfig, { distanceKm: 3 });
    assert.equal(res3.isPassenger, true);
    assert.equal(res3.billableDistanceKm, 0);
    assert.equal(res3.finalFare, 100);

    // 10 km -> 100 + (10 - 5) * 20 = 200
    const res10 = calculateSimulatorBreakdown(tab, savedConfig, { distanceKm: 10 });
    assert.equal(res10.billableDistanceKm, 5);
    assert.equal(res10.distanceCharge, 100);
    assert.equal(res10.finalFare, 200);

    // 10 km + 30 min wait (30) + 25% night -> (200 + 30) * 1.25 = 287.5
    const resNight = calculateSimulatorBreakdown(tab, savedConfig, {
      distanceKm: 10,
      waitingMinutes: 30,
      applyNightCharge: true
    });
    assert.equal(resNight.waitingCharge, 30);
    assert.equal(resNight.nightChargeAmount, 57.5);
    assert.equal(resNight.finalFare, 287.5);
  }
});

test('Goods Transport simulator preserves weight, loading, unloading, waiting, and extra distance', () => {
  const goodsConfig = {
    vehicleType: 'mini-truck',
    perKmRate: 25,
    perTonRate: 150,
    minimumFare: 300,
    loadingCharge: 100,
    unloadingCharge: 100,
    waitingCharge: 120,
    extraDistanceCharge: 30,
    isActive: true
  };

  // 10km (250) + 500kg (75) + loading (100) + unloading (100) + 30m wait (60) + 2km extra (60) = 645
  const res = calculateSimulatorBreakdown('GOODS_TRANSPORT', goodsConfig, {
    distanceKm: 10,
    weight: 500,
    weightUnit: 'kg',
    loadingRequired: true,
    unloadingRequired: true,
    waitingMinutes: 30,
    extraDistanceKm: 2
  });

  assert.equal(res.isPassenger, false);
  assert.equal(res.distanceCharge, 250);
  assert.equal(res.weightCharge, 75);
  assert.equal(res.loadingCharge, 100);
  assert.equal(res.unloadingCharge, 100);
  assert.equal(res.waitingCharge, 60);
  assert.equal(res.extraDistanceCharge, 60);
  assert.equal(res.finalFare, 645);
});

import {
  isPassengerCategory,
  isGoodsCategory,
  canonicalizeServiceCategory,
  SERVICE_CATEGORIES
} from '../src/utils/vehicleCategories.js';

test('isPassengerCategory & isGoodsCategory resolve both canonical categories and vehicleType strings', () => {
  // Canonical category strings
  assert.equal(isPassengerCategory('EV_PASSENGER'), true);
  assert.equal(isPassengerCategory('TAXI'), true);
  assert.equal(isPassengerCategory('GOODS_TRANSPORT'), false);
  assert.equal(isGoodsCategory('GOODS_TRANSPORT'), true);

  // Individual passenger vehicleType strings
  for (const vt of EV_AND_TAXI_TYPES) {
    assert.equal(isPassengerCategory(vt), true, `${vt} must be recognized as passenger`);
    assert.equal(isGoodsCategory(vt), false, `${vt} must NOT be recognized as goods`);
    assert.equal(
      isPassengerCategory({ type: vt, category: vt.includes('electric') ? 'EV_PASSENGER' : 'TAXI' }),
      true
    );
  }

  // Individual goods vehicleType strings
  for (const vt of ['mini-truck', 'pickup', 'small-truck', 'medium-truck', 'large-truck', 'electric-cargo-loader']) {
    assert.equal(isPassengerCategory(vt), false, `${vt} must NOT be recognized as passenger`);
    assert.equal(isGoodsCategory(vt), true, `${vt} must be recognized as goods`);
    assert.equal(isPassengerCategory({ type: vt, category: 'GOODS_TRANSPORT' }), false);
  }

  assert.equal(canonicalizeServiceCategory('EV_PASSENGER'), SERVICE_CATEGORIES.EV_PASSENGER);
  assert.equal(canonicalizeServiceCategory('TAXI'), SERVICE_CATEGORIES.TAXI);
  assert.equal(canonicalizeServiceCategory('GOODS_TRANSPORT'), SERVICE_CATEGORIES.GOODS_TRANSPORT);
});
