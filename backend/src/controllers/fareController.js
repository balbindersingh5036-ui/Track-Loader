import { successResponse, errorResponse } from "../utils/response.js";
import * as fareService from "../services/fareService.js";
import mongoose from "mongoose";
import {
  canonicalizeServiceCategory,
  getCategoryEnabledSettingKey,
  getServiceCategoryForVehicleType,
  isPassengerCategory,
  VEHICLE_TYPES_BY_CATEGORY
} from "../utils/vehicleCategories.js";
import { isSettingEnabled } from "../services/systemSettingService.js";

const CATEGORY_METADATA = {
  // Goods Transport
  "mini-truck": { label: "Mini Truck", desc: "e.g. Tata Ace, Mahindra Jeeto (Up to 1.5 Tons)" },
  "pickup": { label: "Pickup Truck", desc: "e.g. Bolero Pik-Up, Dost (Up to 2.5 Tons)" },
  "small-truck": { label: "Small Truck", desc: "e.g. Tata 407, Eicher Pro 2049 (Up to 5 Tons)" },
  "medium-truck": { label: "Medium Truck", desc: "e.g. Eicher 17ft/19ft, BharatBenz 1217C (Up to 10 Tons)" },
  "large-truck": { label: "Large Heavy Truck", desc: "e.g. 10/12/14 Wheeler Multi-Axle (10+ Tons)" },
  // EV Passenger
  "electric-rickshaw": { label: "Electric Rickshaw", desc: "Eco-friendly passenger e-rickshaw for city rides" },
  "electric-passenger-three-wheeler": { label: "Electric Passenger 3-Wheeler", desc: "Zero-emission passenger three-wheeler" },
  "other-electric-passenger": { label: "Other Electric Passenger Vehicle", desc: "Electric passenger transportation" },
  // Taxi
  "sedan": { label: "Sedan Taxi", desc: "Comfortable 4-passenger sedan" },
  "hatchback": { label: "Hatchback Taxi", desc: "Compact and economical 4-passenger hatchback" },
  "suv": { label: "SUV Taxi", desc: "Spacious 6-7 passenger SUV" },
  // Backward-compatible legacy aliases
  "electric-cargo-loader": { label: "Electric Rickshaw", desc: "Electric passenger vehicle" },
  "electric-goods-e-rickshaw": { label: "Electric Passenger 3-Wheeler", desc: "Passenger three-wheeler" },
  "electric-mini-cargo-carrier": { label: "Other Electric Passenger Vehicle", desc: "Electric passenger transportation" },
  "other-electric-goods": { label: "Other Electric Passenger Vehicle", desc: "Electric passenger transportation" },
  "mini-pickup": { label: "Hatchback Taxi", desc: "Passenger taxi" },
  "tata-ace": { label: "Sedan Taxi", desc: "Passenger taxi" },
  "cargo-pickup": { label: "SUV Taxi", desc: "Passenger taxi" },
  "goods-loading-taxi": { label: "Taxi", desc: "Passenger taxi" },
  "other-goods-carrier": { label: "Taxi", desc: "Passenger taxi" }
};

export const getFares = async (req, res) => {
  try {
    const enabled = await fareService.isFareEnabled();
    if (!enabled) {
      return errorResponse(res, "Fare system is currently disabled", 403);
    }

    const { vehicleType, vehicleId, vehicle, serviceCategory } = req.query;
    const filter = { isActive: true };
    if (serviceCategory && serviceCategory !== "all" && serviceCategory !== "ALL") {
      const canonicalCat = canonicalizeServiceCategory(serviceCategory, vehicleType);
      const categoryTypes = VEHICLE_TYPES_BY_CATEGORY[canonicalCat] || VEHICLE_TYPES_BY_CATEGORY[serviceCategory];
      if (!categoryTypes) return errorResponse(res, "Invalid service category", 400);
      if (vehicleType && !categoryTypes.includes(vehicleType)) {
        return errorResponse(res, "Vehicle type does not belong to the selected service category", 400);
      }
      const settingKey = getCategoryEnabledSettingKey(canonicalCat);
      if (settingKey && !(await isSettingEnabled(settingKey))) {
        return errorResponse(res, "Service category is currently unavailable", 403);
      }
      filter.vehicleType = vehicleType && categoryTypes.includes(vehicleType)
        ? vehicleType
        : { $in: categoryTypes };
    }
    if (!serviceCategory && vehicleType) {
      const category = getServiceCategoryForVehicleType(vehicleType);
      const settingKey = getCategoryEnabledSettingKey(category);
      if (settingKey && !(await isSettingEnabled(settingKey))) {
        return errorResponse(res, "Service category is currently unavailable", 403);
      }
    }
    const typeOrId = vehicleType || vehicleId || vehicle;
    if (typeOrId) {
      const fare = await fareService.getFareByVehicleType(typeOrId);
      if (fare) {
        const category = getServiceCategoryForVehicleType(fare.vehicleType);
        const settingKey = getCategoryEnabledSettingKey(category);
        if (settingKey && !(await isSettingEnabled(settingKey))) {
          return errorResponse(res, "Service category is currently unavailable", 403);
        }
        if (serviceCategory && !VEHICLE_TYPES_BY_CATEGORY[serviceCategory].includes(fare.vehicleType)) {
          return errorResponse(res, "Vehicle type does not belong to the selected service category", 400);
        }
        filter.vehicleType = fare.vehicleType;
      } else {
        filter.vehicleType = typeOrId;
      }
    } else if (!serviceCategory) {
      const enabledTypes = [];
      for (const [category, categoryTypes] of Object.entries(VEHICLE_TYPES_BY_CATEGORY)) {
        const settingKey = getCategoryEnabledSettingKey(category);
        if (!settingKey || await isSettingEnabled(settingKey)) {
          enabledTypes.push(...categoryTypes);
        }
      }
      filter.vehicleType = { $in: enabledTypes };
    }

    const fares = await fareService.getAllFares(filter);
    
    // Return authoritative 3-tier rates while maintaining legacy compatibility fields
    const publicFares = fares.map(f => ({
      vehicleType: f.vehicleType,
      perKmRate: f.perKmRate,
      perTonRate: f.perTonRate,
      minimumFare: f.minimumFare,
      baseFare: f.baseFare || 0,
      loadingCharge: f.loadingCharge || 0,
      unloadingCharge: f.unloadingCharge || 0,
      waitingCharge: f.waitingCharge || 0,
      extraDistanceCharge: f.extraDistanceCharge || 0
    }));

    return successResponse(res, { fares: publicFares }, "Active fares fetched");
  } catch (error) {
    return errorResponse(res, "Failed to fetch fares", 500);
  }
};

export const getFareByVehicleType = async (req, res) => {
  try {
    const enabled = await fareService.isFareEnabled();
    if (!enabled) {
      return errorResponse(res, "Fare system is currently disabled", 403);
    }

    const { vehicleType } = req.params;

    const category = getServiceCategoryForVehicleType(vehicleType);
    const settingKey = getCategoryEnabledSettingKey(category);
    if (settingKey && !(await isSettingEnabled(settingKey))) {
      return errorResponse(res, "Service category is currently unavailable", 403);
    }
    const fare = await fareService.getFareByVehicleType(vehicleType);
    
    if (!fare) {
      return errorResponse(res, "Active fare not found for this vehicle", 404);
    }

    const publicFare = {
      vehicleType: fare.vehicleType,
      perKmRate: fare.perKmRate,
      perTonRate: fare.perTonRate,
      minimumFare: fare.minimumFare,
      baseFare: fare.baseFare || 0,
      includedDistanceKm: fare.includedDistanceKm || 0,
      loadingCharge: fare.loadingCharge || 0,
      unloadingCharge: fare.unloadingCharge || 0,
      waitingCharge: fare.waitingCharge || 0,
      extraDistanceCharge: fare.extraDistanceCharge || 0,
      nightChargePercent: fare.nightChargePercent || 0
    };

    return successResponse(res, { fare: publicFare }, "Fare fetched");
  } catch (error) {
    return errorResponse(res, "Failed to fetch fare", 500);
  }
};

export const getFareQuotes = async (req, res) => {
  try {
    const enabled = await fareService.isFareEnabled();
    if (!enabled) {
      return errorResponse(res, "Fare system is currently disabled", 403);
    }

    const distanceKm = req.body?.distanceKm ?? req.query?.distanceKm;
    const weightValue = req.body?.weight?.value ?? req.body?.weightValue ?? req.query?.weightValue ?? req.query?.["weight[value]"];
    const weightUnit = req.body?.weight?.unit ?? req.body?.weightUnit ?? req.query?.weightUnit ?? req.query?.["weight[unit]"] ?? "kg";
    const vehicleType = req.body?.vehicleType ?? req.query?.vehicleType;
    const serviceCategory = req.body?.serviceCategory ?? req.query?.serviceCategory;
    const loadingRequired = req.body?.loadingRequired === true;
    const unloadingRequired = req.body?.unloadingRequired === true;

    if (distanceKm === undefined || distanceKm === null || distanceKm === "") {
      return errorResponse(res, "Distance in KM is required for fare quotation", 400);
    }

    let effectiveWeightValue = weightValue;
    let effectiveLoadingRequired = loadingRequired;
    let effectiveUnloadingRequired = unloadingRequired;

    if (isPassengerCategory(serviceCategory)) {
      if (effectiveWeightValue === undefined || effectiveWeightValue === null || effectiveWeightValue === "") {
        effectiveWeightValue = 0;
      }
      effectiveLoadingRequired = false;
      effectiveUnloadingRequired = false;
    } else {
      if (effectiveWeightValue === undefined || effectiveWeightValue === null || effectiveWeightValue === "") {
        return errorResponse(res, "Cargo weight value is required for fare quotation", 400);
      }
    }

    const quotes = await fareService.calculateMultiVehicleFareQuotes({
      distanceKm,
      weightValue: effectiveWeightValue,
      weightUnit,
      vehicleType,
      serviceCategory,
      loadingRequired: effectiveLoadingRequired,
      unloadingRequired: effectiveUnloadingRequired
    });

    return successResponse(res, {
      distanceKm: Number(distanceKm),
      quotes
    }, "Fare quotations generated successfully");
  } catch (error) {
    const statusCode = error.status || 500;
    return errorResponse(res, error.message || "Failed to calculate fare quotations", statusCode);
  }
};

// Admin Controllers

const validateNumeric = (val, min = 0) => {
  if (
    (typeof val !== "number" && typeof val !== "string") ||
    (typeof val === "string" && !val.trim())
  ) {
    return false;
  }

  const num = Number(val);
  return Number.isFinite(num) && num >= min;
};

const parseOptionalNonNegativeNumber = (val, defaultVal = 0) => {
  if (val === undefined || val === null || (typeof val === "string" && !val.trim())) {
    return { valid: true, value: defaultVal };
  }
  if (!validateNumeric(val, 0)) {
    return { valid: false, value: defaultVal };
  }
  return { valid: true, value: Number(val) };
};

export const getFareVehicleCategories = async (req, res) => {
  try {
    const availableCategories = await fareService.getAvailableVehicleCategories();
    const existingFares = await fareService.getAllFares();

    const fareMap = new Map(existingFares.map(f => [f.vehicleType, f]));

    const categories = availableCategories.map(cat => {
      const existing = fareMap.get(cat);
      const meta = CATEGORY_METADATA[cat] || {
        label: cat.replace(/-/g, " ").replace(/\b\w/g, l => l.toUpperCase()),
        desc: `Vehicle category: ${cat}`
      };

      return {
        type: cat,
        label: meta.label,
        desc: meta.desc,
        hasFare: Boolean(existing),
        fareId: existing?._id || null,
        perKmRate: existing?.perKmRate ?? null,
        perTonRate: existing?.perTonRate ?? null,
        minimumFare: existing?.minimumFare ?? null,
        loadingCharge: existing?.loadingCharge ?? 0,
        unloadingCharge: existing?.unloadingCharge ?? 0,
        waitingCharge: existing?.waitingCharge ?? 0,
        extraDistanceCharge: existing?.extraDistanceCharge ?? 0,
        isActive: existing?.isActive ?? false,
        updatedAt: existing?.updatedAt || null,
        updatedBy: existing?.updatedBy || null
      };
    });

    return successResponse(res, { categories }, "Vehicle categories fetched");
  } catch (error) {
    return errorResponse(res, "Failed to fetch vehicle categories", 500);
  }
};

export const adminGetFares = async (req, res) => {
  try {
    const fares = await fareService.getAllFares();
    return successResponse(res, { fares }, "Fares fetched");
  } catch (error) {
    return errorResponse(res, "Failed to fetch fares", 500);
  }
};

export const adminGetFareById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid ID", 400);

    const fare = await fareService.getFareById(id);
    if (!fare) return errorResponse(res, "Fare not found", 404);

    return successResponse(res, { fare }, "Fare fetched");
  } catch (error) {
    return errorResponse(res, "Failed to fetch fare", 500);
  }
};

export const adminCreateFare = async (req, res) => {
  try {
    const {
      vehicleType,
      perKmRate,
      perTonRate,
      minimumFare,
      baseFare = 0,
      includedDistanceKm = 0,
      loadingCharge = 0,
      unloadingCharge = 0,
      waitingCharge = 0,
      extraDistanceCharge = 0,
      nightChargePercent = 0
    } = req.body;

    const availableCategories = await fareService.getAvailableVehicleCategories();
    if (!availableCategories.includes(vehicleType)) {
      return errorResponse(res, "Invalid vehicle type", 400);
    }

    const isPassenger = isPassengerCategory(vehicleType);

    if (!validateNumeric(perKmRate) || (!isPassenger && !validateNumeric(perTonRate)) || !validateNumeric(minimumFare)) {
      return errorResponse(res, "Invalid numeric values. Must be >= 0 and finite.", 400);
    }

    const parsedBaseFare = parseOptionalNonNegativeNumber(baseFare, 0);
    if (!parsedBaseFare.valid) {
      return errorResponse(res, "Invalid numeric values. Must be >= 0 and finite.", 400);
    }

    if (
      !validateNumeric(includedDistanceKm) ||
      (!isPassenger && (!validateNumeric(loadingCharge) || !validateNumeric(unloadingCharge))) ||
      !validateNumeric(waitingCharge) ||
      !validateNumeric(extraDistanceCharge) ||
      !validateNumeric(nightChargePercent) ||
      Number(nightChargePercent) > 500
    ) {
      return errorResponse(res, "Invalid numeric values. Must be >= 0 and finite.", 400);
    }

    const existingFares = await fareService.getAllFares({ vehicleType });
    if (existingFares.length > 0) {
      return errorResponse(res, "Fare already exists for this vehicle type", 409);
    }

    const fare = await fareService.createFare(
      {
        vehicleType,
        baseFare: parsedBaseFare.value,
        includedDistanceKm: isPassenger ? Number(includedDistanceKm || 0) : 0,
        perKmRate: Number(perKmRate),
        perTonRate: isPassenger ? 0 : Number(perTonRate || 0),
        minimumFare: Number(minimumFare),
        loadingCharge: isPassenger ? 0 : Number(loadingCharge || 0),
        unloadingCharge: isPassenger ? 0 : Number(unloadingCharge || 0),
        waitingCharge: Number(waitingCharge),
        extraDistanceCharge: isPassenger ? 0 : Number(extraDistanceCharge),
        nightChargePercent: Number(nightChargePercent || 0)
      },
      req.user?._id || null
    );

    return successResponse(res, { fare }, "Fare created", 201);
  } catch (error) {
    if (error.code === 11000) {
      return errorResponse(res, "Fare already exists for this vehicle type", 409);
    }
    return errorResponse(res, "Failed to create fare", 500);
  }
};

export const adminUpdateFare = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid ID", 400);

    const {
      baseFare,
      includedDistanceKm,
      perKmRate,
      perTonRate,
      minimumFare,
      loadingCharge,
      unloadingCharge,
      waitingCharge,
      extraDistanceCharge,
      nightChargePercent,
      isActive
    } = req.body;
    
    const updateData = {};
    
    if (baseFare !== undefined) {
      const parsedBaseFare = parseOptionalNonNegativeNumber(baseFare, 0);
      if (!parsedBaseFare.valid) return errorResponse(res, "Invalid baseFare", 400);
      updateData.baseFare = parsedBaseFare.value;
    }
    if (includedDistanceKm !== undefined) {
      if (!validateNumeric(includedDistanceKm)) return errorResponse(res, "Invalid includedDistanceKm", 400);
      updateData.includedDistanceKm = Number(includedDistanceKm);
    }
    if (perKmRate !== undefined) {
      if (!validateNumeric(perKmRate)) return errorResponse(res, "Invalid perKmRate", 400);
      updateData.perKmRate = Number(perKmRate);
    }
    if (perTonRate !== undefined) {
      if (!validateNumeric(perTonRate)) return errorResponse(res, "Invalid perTonRate", 400);
      updateData.perTonRate = Number(perTonRate);
    }
    if (minimumFare !== undefined) {
      if (!validateNumeric(minimumFare)) return errorResponse(res, "Invalid minimumFare", 400);
      updateData.minimumFare = Number(minimumFare);
    }
    if (loadingCharge !== undefined) {
      if (!validateNumeric(loadingCharge)) return errorResponse(res, "Invalid loadingCharge", 400);
      updateData.loadingCharge = Number(loadingCharge);
    }
    if (unloadingCharge !== undefined) {
      if (!validateNumeric(unloadingCharge)) return errorResponse(res, "Invalid unloadingCharge", 400);
      updateData.unloadingCharge = Number(unloadingCharge);
    }
    if (waitingCharge !== undefined) {
      if (!validateNumeric(waitingCharge)) return errorResponse(res, "Invalid waitingCharge", 400);
      updateData.waitingCharge = Number(waitingCharge);
    }
    if (extraDistanceCharge !== undefined) {
      if (!validateNumeric(extraDistanceCharge)) return errorResponse(res, "Invalid extraDistanceCharge", 400);
      updateData.extraDistanceCharge = Number(extraDistanceCharge);
    }
    if (nightChargePercent !== undefined) {
      if (!validateNumeric(nightChargePercent) || Number(nightChargePercent) > 500) {
        return errorResponse(res, "Invalid nightChargePercent", 400);
      }
      updateData.nightChargePercent = Number(nightChargePercent);
    }
    if (isActive !== undefined) {
      if (typeof isActive !== 'boolean') return errorResponse(res, "isActive must be boolean", 400);
      updateData.isActive = isActive;
    }

    const fare = await fareService.updateFare(id, updateData, req.user?._id || null);
    if (!fare) return errorResponse(res, "Fare not found", 404);

    return successResponse(res, { fare }, "Fare updated");
  } catch (error) {
    return errorResponse(res, "Failed to update fare", 500);
  }
};

export const adminToggleFareStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid ID", 400);

    const { isActive } = req.body;
    if (typeof isActive !== 'boolean') {
      return errorResponse(res, "isActive must be a boolean", 400);
    }

    const fare = await fareService.updateFare(id, { isActive }, req.user?._id || null);
    if (!fare) return errorResponse(res, "Fare not found", 404);

    return successResponse(res, { fare }, "Fare status updated");
  } catch (error) {
    return errorResponse(res, "Failed to update fare status", 500);
  }
};

export const adminDeleteFare = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid ID", 400);

    const fare = await fareService.deleteFare(id);
    if (!fare) return errorResponse(res, "Fare not found", 404);

    return successResponse(res, null, "Fare deleted");
  } catch (error) {
    if (error.status === 409) {
      return errorResponse(res, error.message, 409);
    }
    return errorResponse(res, "Failed to delete fare", 500);
  }
};
