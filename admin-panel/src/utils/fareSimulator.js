import { isPassengerCategory } from './vehicleCategories.js';

export const SIMULATOR_TABS = [
  { key: 'EV_PASSENGER', label: 'EV Passenger' },
  { key: 'TAXI', label: 'Taxi' },
  { key: 'GOODS_TRANSPORT', label: 'Goods Transport' }
];

export function calculateSimulatorBreakdown(categoryTab, fareConfig, inputs) {
  const distanceKm = Math.max(0, Number(inputs?.distanceKm) || 0);
  const waitingMinutes = Math.max(0, Number(inputs?.waitingMinutes) || 0);
  const isPassenger = categoryTab === 'EV_PASSENGER' || categoryTab === 'TAXI' || isPassengerCategory(categoryTab);

  if (!fareConfig || fareConfig.perKmRate == null) {
    return {
      isConfigured: false,
      isActive: false,
      isPassenger,
      distanceKm,
      finalFare: 0
    };
  }

  const ratePerKm = Number(fareConfig.perKmRate || 0);
  const minimumFare = Number(fareConfig.minimumFare || 0);
  const waitingChargeRate = Number(fareConfig.waitingCharge || 0);
  const waitingCharge = Number(((waitingMinutes / 60) * waitingChargeRate).toFixed(2));

  if (isPassenger) {
    const baseFare = Number(fareConfig.baseFare || 0);
    const includedDistanceKm = Number(fareConfig.includedDistanceKm || 0);
    const billableDistanceKm = Number(Math.max(0, distanceKm - includedDistanceKm).toFixed(2));
    const distanceCharge = Number((billableDistanceKm * ratePerKm).toFixed(2));
    const nightChargePercent = Number(fareConfig.nightChargePercent || 0);
    const applyNightCharge = Boolean(inputs?.applyNightCharge) && nightChargePercent > 0;
    const subtotalBeforeNight = Number((baseFare + distanceCharge + waitingCharge).toFixed(2));
    const nightChargeAmount = applyNightCharge
      ? Number(((subtotalBeforeNight * nightChargePercent) / 100).toFixed(2))
      : 0;
    const formulaTotal = Number((subtotalBeforeNight + nightChargeAmount).toFixed(2));
    const finalFare = Number(Math.max(formulaTotal, minimumFare).toFixed(2));

    return {
      isConfigured: true,
      isActive: Boolean(fareConfig.isActive),
      isPassenger: true,
      distanceKm,
      baseFare,
      includedDistanceKm,
      billableDistanceKm,
      ratePerKm,
      distanceCharge,
      waitingMinutes,
      waitingChargeRate,
      waitingCharge,
      nightChargePercent,
      applyNightCharge,
      nightChargeAmount,
      minimumFare,
      formulaTotal,
      finalFare
    };
  }

  // Goods Transport calculation (unchanged)
  const weightVal = Math.max(0, Number(inputs?.weight) || 0);
  const weightUnit = inputs?.weightUnit === 'ton' ? 'ton' : 'kg';
  const weightInTon = Number((weightUnit === 'ton' ? weightVal : weightVal / 1000).toFixed(4));
  const ratePerTon = Number(fareConfig.perTonRate || 0);
  const distanceCharge = Number((distanceKm * ratePerKm).toFixed(2));
  const weightCharge = Number((weightInTon * ratePerTon).toFixed(2));
  const loadingCharge = inputs?.loadingRequired ? Number(fareConfig.loadingCharge || 0) : 0;
  const unloadingCharge = inputs?.unloadingRequired ? Number(fareConfig.unloadingCharge || 0) : 0;
  const extraDistanceKm = Math.max(0, Number(inputs?.extraDistanceKm) || 0);
  const extraDistanceChargeRate = Number(fareConfig.extraDistanceCharge || 0);
  const extraDistanceCharge = Number((extraDistanceKm * extraDistanceChargeRate).toFixed(2));

  const formulaTotal = Number((
    distanceCharge +
    weightCharge +
    loadingCharge +
    unloadingCharge +
    waitingCharge +
    extraDistanceCharge
  ).toFixed(2));
  const finalFare = Number(Math.max(formulaTotal, minimumFare).toFixed(2));

  return {
    isConfigured: true,
    isActive: Boolean(fareConfig.isActive),
    isPassenger: false,
    distanceKm,
    ratePerKm,
    distanceCharge,
    weightInTon,
    ratePerTon,
    weightCharge,
    loadingCharge,
    unloadingCharge,
    waitingMinutes,
    waitingChargeRate,
    waitingCharge,
    extraDistanceKm,
    extraDistanceChargeRate,
    extraDistanceCharge,
    minimumFare,
    formulaTotal,
    finalFare
  };
}
