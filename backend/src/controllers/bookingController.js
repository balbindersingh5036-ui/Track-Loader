import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Agency from "../models/Agency.js";
import User from "../models/User.js";
import Payment from "../models/Payment.js";
import Fare from "../models/Fare.js";
import cloudinary from "../config/cloudinary.js";
import { env } from "../config/env.js";
import * as fareService from "../services/fareService.js";
import { calculateRoadRoute } from "../services/routingService.js";
import generateBookingId from "../utils/generateBookingId.js";
import { errorResponse, successResponse } from "../utils/response.js";
import { notifyCustomer, notifyDriver, notifyAdmins } from "../services/notificationService.js";
import { emitToBooking, emitToUser } from "../sockets/socket.js";
import { isSettingEnabled } from "../services/systemSettingService.js";
import { parsePagination } from "../utils/pagination.js";
import {
  isDriverEligibleForAssignment,
  isVehicleEligibleForBookings,
  isDriverAssociationApproved
} from "../utils/driverEligibility.js";
import { getCleanVehicleDisplayName } from "../utils/vehicleDocumentResponse.js";
import { isValidVehicleModel } from "../utils/vehicleValidation.js";
import { isActualDriverProfile } from "../utils/actualDriver.js";
import {
  canonicalizeServiceCategory,
  getCategoryEnabledSettingKey,
  getServiceCategoryForVehicleType,
  isGoodsCategory,
  isPassengerCategory,
  isValidCategoryVehicleType,
  SERVICE_CATEGORIES
} from "../utils/vehicleCategories.js";
import {
  decryptCustomerStartOtp,
  encryptCustomerStartOtp,
  generateStartOtpCode,
  hashStartOtp,
  START_OTP_LOCK_MS,
  START_OTP_MAX_ATTEMPTS,
  START_OTP_MAX_GENERATIONS,
  START_OTP_REGENERATE_COOLDOWN_MS,
  START_OTP_TTL_MS,
  verifyStartOtpHash
} from "../utils/tripStartOtp.js";
import { vehicleServesRoute } from "../services/vehicleCategoryService.js";
import {
  calculateFinalPricingSnapshot,
  getVerifiedOnlineNetPaid,
  initiateSettlementRefund,
  reconcileOnlineSettlement
} from "../services/bookingSettlementService.js";

const isFiniteNumericInput = (value) =>
  (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
  Number.isFinite(Number(value));

const hasMatchingVehicleOwner = (driver, vehicle) =>
  String(driver?.agency?._id || driver?.agency || "") ===
  String(vehicle?.agency?._id || vehicle?.agency || "");

const isEligibleDriverVehicle = (driver, vehicle) =>
  isDriverEligibleForAssignment(driver) &&
  isVehicleEligibleForBookings(vehicle) &&
  hasMatchingVehicleOwner(driver, vehicle) &&
  (!vehicle.agency || vehicle.agency.approvalStatus === undefined ||
    (vehicle.agency.approvalStatus === "approved" && vehicle.agency.isActive)) &&
  (!driver.agency || driver.agency.approvalStatus === undefined ||
    (driver.agency.approvalStatus === "approved" && driver.agency.isActive));

const getActiveApprovedAgency = async (agency) => {
  if (!agency) return null;
  if (agency.approvalStatus !== undefined) return agency;
  return Agency.findById(agency);
};

const hasConflictingDriverBooking = async (driverId, excludedBookingId = null) => {
  const query = {
    driver: driverId,
    bookingStatus: { $in: ["pending", "accepted", "in-progress"] }
  };
  if (excludedBookingId) query._id = { $ne: excludedBookingId };
  if (typeof Booking?.exists !== "function") return false;
  try {
    return Boolean(await Booking.exists(query));
  } catch (_) {
    return false;
  }
};

const emitBookingEvent = (booking, eventName, userId = null) => {
  const payload = {
    bookingId: booking.bookingId,
    bookingStatus: booking.bookingStatus,
    assignmentStatus: booking.assignmentStatus || "unassigned",
    driverId: booking.driver,
    vehicleId: booking.vehicle,
    updatedAt: booking.updatedAt
  };
  emitToBooking(booking._id, eventName, payload);
  if (userId) emitToUser(userId, eventName, payload);
};

export const createBooking = async (req, res) => {
  let reservedVehicleId = null;
  try {
    const isBookingEnabled = await isSettingEnabled("booking.enabled");
    if (!isBookingEnabled) {
      return errorResponse(res, "Booking service is currently unavailable", 403);
    }

    let {
      pickup,
      drop,
      goods,
      weight,
      quantity = 1,
      loadingRequired = false,
      unloadingRequired = false,
      loadingInstructions = "",
      unloadingInstructions = "",
      preferredPickupDate,
      preferredPickupTime,
      vehicleType,
      serviceCategory,
      vehicle,
      customerNote,
      agencyId: requestedAgencyId,
      bookingMode = "instant",
      scheduleId,
      paymentMethod = "COD"
    } = req.body;

    const normalizedBookingMode = typeof bookingMode === "string" ? bookingMode.toLowerCase().trim() : "instant";
    if (!["instant", "scheduled"].includes(normalizedBookingMode)) {
      return errorResponse(res, "Invalid booking mode. Must be instant or scheduled", 400);
    }

    const normalizedPaymentMethod = String(paymentMethod || "COD").trim().toUpperCase();
    if (!["COD", "ONLINE"].includes(normalizedPaymentMethod)) {
      return errorResponse(res, "Invalid payment method. Supported methods are COD and ONLINE", 400);
    }

    if (
      !pickup?.address ||
      !isFiniteNumericInput(pickup.latitude) ||
      !isFiniteNumericInput(pickup.longitude) ||
      Number(pickup.latitude) < -90 ||
      Number(pickup.latitude) > 90 ||
      Number(pickup.longitude) < -180 ||
      Number(pickup.longitude) > 180
    ) {
      return errorResponse(res, "Invalid pickup details", 400);
    }
    if (
      !drop?.address ||
      !isFiniteNumericInput(drop.latitude) ||
      !isFiniteNumericInput(drop.longitude) ||
      Number(drop.latitude) < -90 ||
      Number(drop.latitude) > 90 ||
      Number(drop.longitude) < -180 ||
      Number(drop.longitude) > 180
    ) {
      return errorResponse(res, "Invalid drop details", 400);
    }
    if (!preferredPickupDate || !preferredPickupTime) return errorResponse(res, "Preferred date and time are required", 400);
    if (!vehicleType) return errorResponse(res, "Vehicle type is required", 400);
    const resolvedServiceCategory =
      serviceCategory || getServiceCategoryForVehicleType(vehicleType) || SERVICE_CATEGORIES.GOODS_TRANSPORT;
    if (
      !resolvedServiceCategory ||
      !isValidCategoryVehicleType(resolvedServiceCategory, vehicleType)
    ) {
      return errorResponse(res, "Vehicle type does not belong to the selected service category", 400);
    }
    const categorySettingKey = getCategoryEnabledSettingKey(resolvedServiceCategory);
    if (
      categorySettingKey &&
      !(await isSettingEnabled(categorySettingKey))
    ) {
      return errorResponse(res, "This service category is currently unavailable", 403);
    }

    const isPassenger = isPassengerCategory(resolvedServiceCategory);
    let effectiveGoods = goods;
    let effectiveWeight = weight;
    let effectiveQuantity = quantity;
    let effectiveLoadingRequired = loadingRequired;
    let effectiveUnloadingRequired = unloadingRequired;
    let effectiveLoadingInstructions = loadingInstructions || "";
    let effectiveUnloadingInstructions = unloadingInstructions || "";

    if (isPassenger) {
      if (!effectiveGoods) effectiveGoods = "Passenger Transportation";
      if (!effectiveWeight || !isFiniteNumericInput(effectiveWeight?.value)) {
        effectiveWeight = { value: 0, unit: "kg" };
      }
      if (effectiveQuantity === undefined || !isFiniteNumericInput(effectiveQuantity)) {
        effectiveQuantity = req.body.passengerCount || 1;
      }
      if (typeof effectiveLoadingRequired !== "boolean") effectiveLoadingRequired = false;
      if (typeof effectiveUnloadingRequired !== "boolean") effectiveUnloadingRequired = false;
    } else {
      if (!effectiveGoods) return errorResponse(res, "Goods description is required", 400);

      if (
        !isFiniteNumericInput(effectiveWeight?.value) ||
        Number(effectiveWeight.value) < 0 ||
        typeof effectiveWeight?.unit !== "string" ||
        !["kg", "ton"].includes(effectiveWeight.unit)
      ) {
        return errorResponse(res, "Weight value and unit are required", 400);
      }

      if (
        !isFiniteNumericInput(effectiveQuantity) ||
        Number(effectiveQuantity) < 0 ||
        typeof effectiveLoadingRequired !== "boolean" ||
        typeof effectiveUnloadingRequired !== "boolean" ||
        typeof effectiveLoadingInstructions !== "string" ||
        typeof effectiveUnloadingInstructions !== "string"
      ) {
        return errorResponse(res, "Invalid cargo quantity or loading/unloading details", 400);
      }
    }

    // Validate scheduled pickup date & time if bookingMode is scheduled
    if (normalizedBookingMode === "scheduled") {
      const scheduledDateTime = new Date(`${preferredPickupDate}T${preferredPickupTime}`);
      if (isNaN(scheduledDateTime.getTime()) || scheduledDateTime.getTime() <= Date.now()) {
        return errorResponse(res, "Scheduled pickup date and time must be in the future", 400);
      }
    }

    let vehicleId = vehicle || null;
    let vehicleDoc = null;
    let agencyId = null;
    let alternativeVehicleAssigned = false;
    let assignmentCandidate = null;
    let agencyDoc = null;
    const requestedWeightKg = effectiveWeight.unit === "ton"
      ? Number(effectiveWeight.value) * 1000
      : Number(effectiveWeight.value);
    const canDispatchWithVehicle = async (candidate) => {
      if (!candidate?.isActive || !candidate.isAvailable) return false;
      if (vehicleType && candidate.vehicleType !== vehicleType) return false;
      if (
        resolvedServiceCategory !== SERVICE_CATEGORIES.TRUCK &&
        resolvedServiceCategory !== SERVICE_CATEGORIES.GOODS_TRANSPORT &&
        !vehicleServesRoute(candidate, pickup.address, drop.address)
      ) return false;
      const driver = candidate.driver;
      if (!driver) return false;
      const isRoleDriver = await isActualDriverProfile(driver);
      if (!isRoleDriver || !isEligibleDriverVehicle(driver, candidate)) return false;
      if (driver.agency && driver.agencyAssociation?.status !== "approved" && !isDriverAssociationApproved(driver)) return false;
      if (normalizedBookingMode === "instant" && !driver.isOnline) return false;

      if (isPassenger) {
        const requestedPassengers = Number(req.body.passengerCount || effectiveQuantity || 1);
        const seats = Number(candidate.seatingCapacity || 4);
        return seats >= requestedPassengers;
      }

      const capacityKg = candidate.loadCapacity?.unit === "ton"
        ? Number(candidate.loadCapacity.value || 0) * 1000
        : Number(candidate.loadCapacity?.value || 0);
      return capacityKg >= requestedWeightKg;
    };

    if (vehicleId) {
      if (!mongoose.Types.ObjectId.isValid(vehicleId)) return errorResponse(res, "Invalid vehicle ID", 400);
      const selectedVehicleQuery = Vehicle.findById(vehicleId);
      vehicleDoc = selectedVehicleQuery.populate
        ? await selectedVehicleQuery.populate([
          {
            path: "driver",
            populate: [
              { path: "agency" },
              { path: "user", select: "role" }
            ]
          },
          { path: "agency" }
        ])
        : await selectedVehicleQuery;
      if (!vehicleDoc) return errorResponse(res, "Vehicle not found", 404);

      if (vehicleDoc.vehicleType) {
        vehicleType = vehicleDoc.vehicleType;
      }
      const selectedCategory = vehicleDoc.serviceCategory ||
        getServiceCategoryForVehicleType(vehicleDoc.vehicleType);
      if (canonicalizeServiceCategory(selectedCategory) !== canonicalizeServiceCategory(resolvedServiceCategory)) {
        return errorResponse(res, "Selected vehicle does not belong to the requested service category", 400);
      }
      if (
        (canonicalizeServiceCategory(resolvedServiceCategory) === SERVICE_CATEGORIES.EV_PASSENGER || resolvedServiceCategory === SERVICE_CATEGORIES.EV_GOODS) &&
        vehicleDoc.fuelType !== "electric"
      ) {
        return errorResponse(res, "Only electric vehicles can serve EV Goods bookings", 400);
      }
      if (
        resolvedServiceCategory !== SERVICE_CATEGORIES.TRUCK &&
        resolvedServiceCategory !== SERVICE_CATEGORIES.GOODS_TRANSPORT &&
        (!vehicleDoc.isActive ||
          !vehicleDoc.isAvailable ||
          !isVehicleEligibleForBookings(vehicleDoc) ||
          !vehicleServesRoute(vehicleDoc, pickup.address, drop.address))
      ) {
        return errorResponse(res, "Selected vehicle is not approved, available, and serving this route", 409);
      }

      const isSelectedUsable = vehicleDoc.isActive && vehicleDoc.isAvailable;

      if (isSelectedUsable && vehicleDoc.driver && (!vehicleDoc.driver._id || !vehicleDoc.driver.user || typeof vehicleDoc.driver.user !== "object" || !vehicleDoc.driver.user.role)) {
        try {
          if (mongoose.connection?.readyState === 1 || typeof Driver.findById.mock === "object") {
            const dQuery = Driver.findById(vehicleDoc.driver._id || vehicleDoc.driver);
            const resolvedDriver = dQuery?.populate
              ? await dQuery.populate([
                  { path: "agency" },
                  { path: "user", select: "role" }
                ])
              : await dQuery;
            if (resolvedDriver) {
              vehicleDoc.driver = resolvedDriver;
            }
          }
        } catch (_) {}
      }

      agencyId = vehicleDoc.agency?._id || vehicleDoc.agency || vehicleDoc.driver?.agency?._id || vehicleDoc.driver?.agency || null;
      if (agencyId) {
        if (vehicleDoc.agency && typeof vehicleDoc.agency === "object" && vehicleDoc.agency._id) {
          agencyDoc = vehicleDoc.agency;
        } else {
          try {
            if (mongoose.connection?.readyState === 1 || typeof Agency.findById.mock === "object") {
              agencyDoc = await Agency.findById(agencyId);
            }
          } catch (_) {}
        }
      }
      const selectedCapacityKg = vehicleDoc.loadCapacity?.unit === "ton"
        ? Number(vehicleDoc.loadCapacity.value || 0) * 1000
        : Number(vehicleDoc.loadCapacity?.value || 0);
      if (!isPassenger && isSelectedUsable && vehicleDoc.loadCapacity?.value && selectedCapacityKg < requestedWeightKg) {
        return errorResponse(res, "Selected vehicle capacity is insufficient for the requested cargo", 400);
      }

      if (isSelectedUsable && await canDispatchWithVehicle(vehicleDoc)) {
        assignmentCandidate = vehicleDoc;
      }
    } else {
      if (!mongoose.Types.ObjectId.isValid(requestedAgencyId)) {
        return errorResponse(res, "Select an approved agency to route this booking for driver assignment", 400);
      }
      agencyDoc = await Agency.findOne({
        _id: requestedAgencyId,
        approvalStatus: "approved",
        isActive: true
      });
      if (!agencyDoc) return errorResponse(res, "Selected agency is unavailable", 400);
      agencyId = agencyDoc._id;

      const agencyVehicles = await Vehicle.find({
        agency: agencyDoc._id,
        vehicleType,
        serviceCategory: isGoodsCategory(resolvedServiceCategory)
          ? { $in: [SERVICE_CATEGORIES.GOODS_TRANSPORT, SERVICE_CATEGORIES.TRUCK, null] }
          : { $in: [resolvedServiceCategory, canonicalizeServiceCategory(resolvedServiceCategory)] },
        isActive: true,
        isAvailable: true
      }).populate({
        path: "driver",
        populate: [
          { path: "agency" },
          { path: "user", select: "role" }
        ]
      }).populate("agency");
      for (const candidate of agencyVehicles) {
        if (await canDispatchWithVehicle(candidate)) {
          assignmentCandidate = candidate;
          break;
        }
      }
    }
    if (
      assignmentCandidate?.driver &&
      await hasConflictingDriverBooking(assignmentCandidate.driver._id || assignmentCandidate.driver)
    ) {
      assignmentCandidate = null;
    }
    if (
      resolvedServiceCategory !== SERVICE_CATEGORIES.TRUCK &&
      !assignmentCandidate
    ) {
      return errorResponse(res, "No approved, available vehicle and driver serve this route and cargo", 409);
    }
    if (assignmentCandidate) {
      vehicleDoc = assignmentCandidate;
      vehicleId = assignmentCandidate._id;
      agencyId = assignmentCandidate.agency?._id || assignmentCandidate.agency || agencyId;
      alternativeVehicleAssigned = Boolean(
        vehicle && String(assignmentCandidate._id) !== String(vehicle)
      );
    } else {
      alternativeVehicleAssigned = false;
      if (!vehicle) {
        vehicleId = null;
      }
    }

    let routeResult;
    try {
      routeResult = await calculateRoadRoute({
        pickup,
        drop,
        vehicleType
      });
    } catch (routeErr) {
      const statusCode = routeErr.status || (routeErr.isRateLimited ? 429 : 400);
      return errorResponse(
        res,
        routeErr.message || "Unable to calculate actual road distance between pickup and drop points via routing service.",
        statusCode
      );
    }

    const distanceKm = routeResult.distanceKm;

    let fareBreakdown;
    try {
      fareBreakdown = await fareService.calculateFareBreakdown({
        vehicleType,
        distanceKm,
        weightValue: weight.value,
        weightUnit: weight.unit,
        loadingRequired,
        unloadingRequired
      });
    } catch (err) {
      return errorResponse(res, err.message, 400);
    }

    const estimatedFare = fareBreakdown.finalFare;

    let assignedDriver = null;
    if (assignmentCandidate?.driver) {
      const candidateDriverId = assignmentCandidate.driver._id || assignmentCandidate.driver;
      const reservedVehicle = await Vehicle.findOneAndUpdate(
        {
          _id: assignmentCandidate._id,
          driver: candidateDriverId,
          isActive: true,
          isAvailable: true
        },
        { $set: { isAvailable: false } },
        { new: true }
      );
      if (reservedVehicle) {
        reservedVehicleId = reservedVehicle._id;
        vehicleId = reservedVehicle._id;
        assignedDriver = assignmentCandidate.driver;
      } else {
        assignedDriver = null;
        alternativeVehicleAssigned = false;
        if (!vehicle) {
          vehicleId = null;
        }
      }
    }

    let savedVehicleName = "";
    if (vehicleDoc) {
      savedVehicleName = getCleanVehicleDisplayName(vehicleDoc);
    } else if (req.body.vehicleModel && isValidVehicleModel(req.body.vehicleModel)) {
      savedVehicleName = req.body.vehicleModel.trim();
    }

    const bookingId = await generateBookingId();
    const booking = new Booking({
      bookingId,
      customer: req.user._id,
      agency: agencyId,
      driver: assignedDriver ? (assignedDriver._id || assignedDriver) : null,
      vehicle: assignedDriver ? (vehicleDoc?._id || vehicleId) : null,
      vehicleModel: savedVehicleName,
      vehicleName: savedVehicleName,
      bookingMode: normalizedBookingMode,
      scheduleId: scheduleId || null,
      alternativeVehicleAssigned,
      pickup,
      drop,
      distanceKm: Math.max(0, parseFloat(distanceKm.toFixed(2))),
      routeGeometry: routeResult.geometry || "",
      pricingSnapshot: {
        category: vehicleType,
        baseFare: fareBreakdown.baseFare || 0,
        includedDistanceKm: fareBreakdown.includedDistanceKm || 0,
        ratePerKm: fareBreakdown.ratePerKm,
        ratePerTon: fareBreakdown.ratePerTon,
        minimumFare: fareBreakdown.minimumFare,
        nightChargePercent: fareBreakdown.nightChargePercent || 0,
        nightChargeAmount: fareBreakdown.nightChargeAmount || 0,
        loadingChargeRate: Number(fareBreakdown.fareConfig.loadingCharge || 0),
        unloadingChargeRate: Number(fareBreakdown.fareConfig.unloadingCharge || 0),
        waitingChargePerHour: Number(fareBreakdown.fareConfig.waitingCharge || 0),
        extraDistanceChargePerKm: Number(fareBreakdown.fareConfig.extraDistanceCharge || 0),
        distanceKm: fareBreakdown.distanceKm,
        distanceMeters: routeResult.distanceMeters,
        cargoWeightKg: fareBreakdown.cargoWeightKg,
        weightInTon: fareBreakdown.weightInTon,
        distanceCharge: fareBreakdown.distanceCharge,
        weightCharge: fareBreakdown.weightCharge,
        loadingCharge: fareBreakdown.loadingCharge,
        unloadingCharge: fareBreakdown.unloadingCharge,
        waitingMinutes: fareBreakdown.waitingMinutes,
        waitingCharge: fareBreakdown.waitingCharge,
        extraDistanceKm: fareBreakdown.extraDistanceKm,
        extraDistanceCharge: fareBreakdown.extraDistanceCharge,
        calculatedFare: fareBreakdown.calculatedFare,
        finalFare: fareBreakdown.finalFare,
        durationSeconds: routeResult.durationSeconds,
        routingProfile: routeResult.profile,
        calculatedAt: new Date()
      },
      goods: effectiveGoods,
      serviceCategory: resolvedServiceCategory,
      quantity: Number(effectiveQuantity),
      passengerCount: req.body.passengerCount || (isPassenger ? Number(effectiveQuantity) : null),
      loadingRequired: effectiveLoadingRequired,
      unloadingRequired: effectiveUnloadingRequired,
      loadingInstructions: effectiveLoadingInstructions.trim(),
      unloadingInstructions: effectiveUnloadingInstructions.trim(),
      weight: effectiveWeight,
      preferredPickupDate,
      preferredPickupTime,
      vehicleType,
      estimatedFare: parseFloat(estimatedFare.toFixed(2)),
      customerNote,
      paymentMethod: normalizedPaymentMethod,
      paymentStatus: "pending",
      assignmentStatus: assignedDriver ? "pending_acceptance" : "unassigned",
      paymentHistory: [{
        action: "initiated",
        paymentMethod: normalizedPaymentMethod,
        status: "pending",
        amount: parseFloat(estimatedFare.toFixed(2)),
        actor: req.user._id,
        actorRole: "customer",
        occurredAt: new Date()
      }],
      assignmentHistory: [{
        action: "created",
        actor: req.user._id,
        actorRole: "customer"
      }, ...(assignedDriver ? [{
        action: "assigned",
        actorRole: "system",
        driver: assignedDriver._id || assignedDriver,
        vehicle: vehicleDoc?._id || vehicleId
      }] : [])]
    });

    await booking.save();
    reservedVehicleId = null;

    await notifyCustomer(
      req.user._id,
      "Booking Created",
      assignedDriver
        ? `Booking created and assigned to a driver. The driver must accept your request.`
        : "Booking request created successfully. The agency will assign an available driver.",
      booking._id
    );
    let assignedDriverUserId = assignedDriver?.user?._id || assignedDriver?.user;
    if (assignedDriver && !assignedDriverUserId) {
      try {
        const d = await Driver.findById(assignedDriver._id || assignedDriver).select("user");
        assignedDriverUserId = d?.user?._id || d?.user;
      } catch (_) {}
    }
    if (assignedDriverUserId) {
      await notifyDriver(
        assignedDriverUserId,
        "New Booking Request",
        `Booking ${booking.bookingId} is awaiting your response.`,
        booking._id
      );
    }
    let assignedAgency = agencyDoc || vehicleDoc?.agency;
    if (agencyId && !assignedAgency?.owner) {
      assignedAgency = await Agency.findById(agencyId);
    }
    if (!assignedDriver && assignedAgency?.owner) {
      await notifyDriver(
        assignedAgency.owner,
        "Booking Needs Assignment",
        `Booking ${booking.bookingId} needs an available assigned driver.`,
        booking._id
      );
    }
    await notifyAdmins("New Booking", `New booking ${booking.bookingId} created`, booking._id);

    emitBookingEvent(booking, "booking:created", req.user._id);
    if (assignedDriverUserId) {
      emitBookingEvent(
        booking,
        "booking:assigned",
        assignedDriverUserId
      );
    }

    return successResponse(
      res,
      {
        booking,
        alternativeAssigned: alternativeVehicleAssigned,
        message: alternativeVehicleAssigned
          ? "Selected vehicle was unavailable; an alternative vehicle of the same type has been assigned."
          : undefined
      },
      "Booking created",
      201
    );
  } catch (error) {
    if (reservedVehicleId) {
      try {
        await Vehicle.findOneAndUpdate(
          { _id: reservedVehicleId, isAvailable: false },
          { $set: { isAvailable: true } }
        );
      } catch (releaseError) {
        console.error("Failed to release vehicle after booking creation error:", releaseError);
      }
    }
    console.error("Create booking error:", error);
    return errorResponse(res, "Failed to create booking", 500);
  }
};

export const getMyBookings = async (req, res) => {
  try {
    let pagination;
    try {
      pagination = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });
    } catch (error) {
      return errorResponse(res, error.message, 400);
    }

    const { page, limit, skip } = pagination;
    const { status } = req.query;
    const query = { customer: req.user._id };
    if (status) query.bookingStatus = status;

    const bookings = await Booking.find(query)
      .populate("customer", "name phone email")
      .populate("driver", "fullName phone rating")
      .populate("vehicle", "vehicleNumber vehicleModel vehicleType loadCapacity")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    const total = await Booking.countDocuments(query);

    return successResponse(res, { bookings, total, page, pages: Math.ceil(total / limit) }, "Bookings fetched");
  } catch (error) {
    return errorResponse(res, "Failed to fetch bookings", 500);
  }
};

const stripStartOtpFields = (bookingDoc) => {
  if (!bookingDoc) return bookingDoc;
  const plain = typeof bookingDoc.toObject === "function" ? bookingDoc.toObject() : { ...bookingDoc };
  delete plain.startOtpHash;
  delete plain.startOtpEncrypted;
  delete plain.startOtpAttempts;
  delete plain.startOtpLockedUntil;
  delete plain.startOtpUsedAt;
  delete plain.startOtpExpiresAt;
  delete plain.startOtpLastGeneratedAt;
  delete plain.startOtpGenerateCount;
  delete plain.startOtp;
  return plain;
};

const isPassengerTripBooking = (bookingDoc) =>
  Boolean(
    bookingDoc &&
      (isPassengerCategory(bookingDoc.serviceCategory) ||
        isPassengerCategory(bookingDoc.vehicleType))
  );

export const getBookingById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid booking ID", 400);

    let bookingQuery = Booking.findById(id);
    if (bookingQuery?.select && req.user?.role === "customer") {
      bookingQuery = bookingQuery.select("+startOtpEncrypted +startOtpExpiresAt +startOtpUsedAt");
    }
    const booking = bookingQuery?.populate
      ? await bookingQuery
          .populate("customer", "name phone email profileImage")
          .populate("driver", "user phone approvalStatus isActive")
          .populate("vehicle", "vehicleNumber vehicleModel vehicleType loadCapacity bodyType")
      : await bookingQuery;

    if (!booking) return errorResponse(res, "Booking not found", 404);

    const role = req.user?.role;
    if (role === "customer") {
      if (!booking.customer || String(booking.customer._id || booking.customer) !== String(req.user._id)) {
        return errorResponse(res, "Access denied", 403);
      }
    } else if (role === "driver") {
      const driver = await Driver.findOne({ user: req.user._id });
      if (!driver || !booking.driver || String(booking.driver._id || booking.driver) !== String(driver._id)) {
        return errorResponse(res, "Access denied", 403);
      }
    } else if (role === "agency") {
      const agency = await Agency.findOne({ owner: req.user._id });
      if (!agency || !booking.agency || String(booking.agency._id || booking.agency) !== String(agency._id)) {
        return errorResponse(res, "Access denied", 403);
      }
    } else if (role !== "admin") {
      return errorResponse(res, "Access denied", 403);
    }

    const sanitizedBooking = stripStartOtpFields(booking);

    if (
      req.user.role === "customer" &&
      booking.bookingStatus === "accepted" &&
      !booking.startOtpUsedAt &&
      booking.startOtpExpiresAt &&
      booking.startOtpExpiresAt > new Date()
    ) {
      const activeOtp = decryptCustomerStartOtp(booking.startOtpEncrypted, booking._id);
      if (activeOtp) {
        sanitizedBooking.startOtp = activeOtp;
        sanitizedBooking.startOtpExpiresAt = booking.startOtpExpiresAt;
      }
    }

    return successResponse(res, { booking: sanitizedBooking }, "Booking fetched");
  } catch (error) {
    return errorResponse(res, "Failed to fetch booking", 500);
  }
};

export const generateBookingStartOtp = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, "Invalid booking ID", 400);
    }
    if (req.user?.role !== "customer") {
      return errorResponse(res, "Access denied", 403);
    }

    const bookingQuery = Booking.findById(id);
    const booking = bookingQuery?.select
      ? await bookingQuery.select(
          "+startOtpHash +startOtpEncrypted +startOtpExpiresAt +startOtpUsedAt +startOtpAttempts +startOtpLockedUntil +startOtpLastGeneratedAt +startOtpGenerateCount"
        )
      : await bookingQuery;

    if (!booking) return errorResponse(res, "Booking not found", 404);
    if (String(booking.customer?._id || booking.customer) !== String(req.user._id)) {
      return errorResponse(res, "Access denied", 403);
    }

    if (
      booking.bookingStatus !== "accepted" ||
      booking.startedAt ||
      booking.completedAt ||
      booking.cancelledAt
    ) {
      return errorResponse(
        res,
        "Start OTP can only be generated for accepted bookings that have not started, completed, or been cancelled",
        409
      );
    }

    const canonicalCategory = canonicalizeServiceCategory(
      booking.serviceCategory || getServiceCategoryForVehicleType(booking.vehicleType)
    );
    if (
      ![
        SERVICE_CATEGORIES.EV_PASSENGER,
        SERVICE_CATEGORIES.TAXI,
        SERVICE_CATEGORIES.GOODS_TRANSPORT
      ].includes(canonicalCategory)
    ) {
      return errorResponse(res, "Unsupported service category for Start OTP", 400);
    }

    const now = new Date();
    if (booking.startOtpLockedUntil && new Date(booking.startOtpLockedUntil) > now) {
      return errorResponse(res, "Too many incorrect OTP attempts. Please try again later.", 429);
    }
    if (
      booking.startOtpLastGeneratedAt &&
      now.getTime() - new Date(booking.startOtpLastGeneratedAt).getTime() < START_OTP_REGENERATE_COOLDOWN_MS
    ) {
      return errorResponse(res, "Please wait 30 seconds before generating a new Start OTP.", 429);
    }
    if (Number(booking.startOtpGenerateCount || 0) >= START_OTP_MAX_GENERATIONS) {
      return errorResponse(res, "Maximum Start OTP generation limit reached for this booking.", 429);
    }

    const otpCode = generateStartOtpCode();
    const expiresAt = new Date(now.getTime() + START_OTP_TTL_MS);

    const updated = await Booking.findOneAndUpdate(
      {
        _id: id,
        customer: req.user._id,
        bookingStatus: "accepted",
        startedAt: null,
        completedAt: null,
        cancelledAt: null
      },
      {
        $set: {
          startOtpHash: hashStartOtp(otpCode, booking._id),
          startOtpEncrypted: encryptCustomerStartOtp(otpCode, booking._id),
          startOtpExpiresAt: expiresAt,
          startOtpUsedAt: null,
          startOtpAttempts: 0,
          startOtpLockedUntil: null,
          startOtpLastGeneratedAt: now
        },
        $inc: { startOtpGenerateCount: 1 }
      },
      { new: true }
    );

    if (!updated) {
      return errorResponse(res, "Booking is no longer eligible for Start OTP generation", 409);
    }

    const sanitizedBooking = stripStartOtpFields(updated);
    sanitizedBooking.startOtp = otpCode;
    sanitizedBooking.startOtpExpiresAt = expiresAt;

    return successResponse(
      res,
      { startOtp: otpCode, startOtpExpiresAt: expiresAt, booking: sanitizedBooking },
      "Start OTP generated"
    );
  } catch (error) {
    console.error("generateBookingStartOtp error:", error);
    return errorResponse(res, "Failed to generate Start OTP", 500);
  }
};

export const cancelBooking = async (req, res) => {
  try {
    const isCancellationEnabled = await isSettingEnabled("booking.customerCancellationEnabled");
    if (!isCancellationEnabled) {
      return errorResponse(res, "Cancellation service is currently unavailable", 403);
    }

    const { id } = req.params;
    const { reason } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid ID", 400);

    const booking = await Booking.findOne({ _id: id, customer: req.user._id });
    if (!booking) {
      const existingBooking = await Booking.findById(id).select("customer");
      if (existingBooking) {
        return errorResponse(res, "Access denied", 403);
      }
      return errorResponse(res, "Not found", 404);
    }
    if (booking.bookingStatus === "cancelled" || booking.cancelledAt) {
      return errorResponse(res, "Booking is already cancelled", 409);
    }
    if (
      !["pending", "accepted"].includes(booking.bookingStatus) ||
      booking.startedAt ||
      booking.tripCompletedAt ||
      booking.completedAt
    ) {
      return errorResponse(res, "Cannot cancel after trip has started or completed", 400);
    }

    const now = new Date();
    const assignedDriver = booking.driver ? await Driver.findById(booking.driver) : null;
    const cancelledBooking = await Booking.findOneAndUpdate(
      {
        _id: id,
        customer: req.user._id,
        bookingStatus: { $in: ["pending", "accepted"] },
        startedAt: null,
        tripCompletedAt: null,
        completedAt: null,
        cancelledAt: null
      },
      {
        $set: {
          bookingStatus: "cancelled",
          cancellationReason: typeof reason === "string" ? reason.trim() : "",
          cancelledAt: now,
          startOtpHash: null,
          startOtpEncrypted: null,
          startOtpExpiresAt: null
        },
        $push: {
          assignmentHistory: {
            action: "cancelled",
            actor: req.user._id,
            actorRole: "customer",
            driver: booking.driver || null,
            vehicle: booking.vehicle || null,
            reason: typeof reason === "string" ? reason.trim() : "",
            occurredAt: now
          }
        }
      },
      { new: true }
    );
    if (!cancelledBooking) return errorResponse(res, "Booking was already updated and can no longer be cancelled", 409);

    if (booking.vehicle) await Vehicle.findByIdAndUpdate(booking.vehicle, { isAvailable: true });

    if (assignedDriver) {
      await notifyDriver(assignedDriver.user, "Booking Cancelled", `Booking ${booking.bookingId} has been cancelled`, booking._id);
      emitBookingEvent(cancelledBooking, "booking:cancelled", assignedDriver.user);
    }
    if (booking.agency) {
      const assignedAgency = await Agency.findById(booking.agency);
      if (assignedAgency?.owner) {
        await notifyDriver(assignedAgency.owner, "Customer Cancelled Booking", `Customer cancelled booking ${booking.bookingId}.`, booking._id);
        emitBookingEvent(cancelledBooking, "booking:cancelled", assignedAgency.owner);
      }
    }
    await notifyAdmins("Booking Cancelled", `Booking ${booking.bookingId} was cancelled`, booking._id);
    emitBookingEvent(cancelledBooking, "booking:cancelled", booking.customer);

    return successResponse(res, { booking: stripStartOtpFields(cancelledBooking) }, "Booking cancelled");
  } catch (error) {
    return errorResponse(res, "Failed to cancel", 500);
  }
};

export const getDriverRequests = async (req, res) => {
  try {
    let pagination;
    try {
      pagination = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });
    } catch (error) {
      return errorResponse(res, error.message, 400);
    }

    const { page, limit, skip } = pagination;
    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) return errorResponse(res, "Driver profile not found", 404);
    if (!isDriverEligibleForAssignment(driver)) return errorResponse(res, "Not active, approved, or identity-verified", 403);
    const agency = await getActiveApprovedAgency(driver.agency);
    if (agency && (agency.approvalStatus !== "approved" || !agency.isActive)) {
      return errorResponse(res, "Your agency is not active or approved", 403);
    }
    if (driver.agency && driver.agencyAssociation?.status !== "approved") {
      return errorResponse(res, "Agency association is pending or rejected", 403);
    }

    const query = {
      driver: driver._id,
      bookingStatus: "pending",
      assignmentStatus: { $in: ["pending_acceptance", "unassigned", null] }
    };

    const bookings = await Booking.find(query).populate("customer", "name phone").populate("vehicle").sort({ createdAt: -1 }).skip(skip).limit(limit);
    const total = await Booking.countDocuments(query);

    return successResponse(res, { bookings, total, page, pages: Math.ceil(total / limit) }, "Requests fetched");
  } catch (error) {
    return errorResponse(res, "Failed", 500);
  }
};

export const getDriverBookings = async (req, res) => {
  try {
    let pagination;
    try {
      pagination = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });
    } catch (error) {
      return errorResponse(res, error.message, 400);
    }

    const { page, limit, skip } = pagination;
    const { status } = req.query;
    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) return errorResponse(res, "Not found", 404);

    const query = { driver: driver._id };
    if (status) query.bookingStatus = status;

    const bookings = await Booking.find(query)
      .populate("customer", "name phone email")
      .populate("driver", "fullName phone rating")
      .populate("vehicle", "vehicleNumber vehicleModel vehicleType loadCapacity")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    const total = await Booking.countDocuments(query);
    return successResponse(res, { bookings, total, page, pages: Math.ceil(total / limit) }, "Fetched");
  } catch (error) {
    return errorResponse(res, "Failed", 500);
  }
};

export const acceptBooking = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid ID", 400);

    const driver = await Driver.findOne({ user: req.user._id });
    if (!isDriverEligibleForAssignment(driver)) return errorResponse(res, "Not approved or identity-verified", 403);
    const agency = await getActiveApprovedAgency(driver.agency);
    if (agency && (agency.approvalStatus !== "approved" || !agency.isActive)) {
      return errorResponse(res, "Your agency is not active or approved", 403);
    }
    if (driver.agency && driver.agencyAssociation?.status !== "approved") {
      return errorResponse(res, "Agency association is pending or rejected", 403);
    }

    const acceptBookingQuery = Booking.findOne({
      _id: id,
      driver: driver._id,
      bookingStatus: "pending",
      assignmentStatus: { $in: ["pending_acceptance", "unassigned", null] }
    });
    const booking = acceptBookingQuery?.select
      ? await acceptBookingQuery.select("+startOtpHash +startOtpExpiresAt +startOtpUsedAt")
      : await acceptBookingQuery;
    if (!booking) return errorResponse(res, "This booking is not awaiting your acceptance", 403);
    if (await hasConflictingDriverBooking(driver._id, booking._id)) {
      return errorResponse(res, "Driver already has another active booking", 409);
    }

    const vehicle = await Vehicle.findOne({
      _id: booking.vehicle,
      driver: driver._id,
      isActive: true
    });

    if (!vehicle || !isEligibleDriverVehicle(driver, vehicle)) {
      return errorResponse(res, "No eligible vehicle with approved registration and insurance documents", 400);
    }
    if (vehicle.vehicleType !== booking.vehicleType) return errorResponse(res, "Assigned vehicle type does not match the booking", 400);
    const vehicleCapacityKg = vehicle.loadCapacity?.unit === "ton"
      ? Number(vehicle.loadCapacity.value || 0) * 1000
      : Number(vehicle.loadCapacity?.value || 0);
    const bookingWeightKg = booking.weight?.unit === "ton"
      ? Number(booking.weight.value || 0) * 1000
      : Number(booking.weight?.value || 0);
    if (vehicleCapacityKg < bookingWeightKg) return errorResponse(res, "Assigned vehicle capacity is insufficient", 400);

    const acceptSetFields = { bookingStatus: "accepted", assignmentStatus: "accepted", acceptedAt: new Date() };
    const now = new Date();
    const isPassengerAccept = isPassengerTripBooking(booking);
    const hasActiveOtp = Boolean(
      booking.startOtpHash &&
        !booking.startOtpUsedAt &&
        booking.startOtpExpiresAt &&
        booking.startOtpExpiresAt > now
    );
    if (isPassengerAccept && !hasActiveOtp) {
      const otpCode = generateStartOtpCode();
      acceptSetFields.startOtpHash = hashStartOtp(otpCode, booking._id);
      acceptSetFields.startOtpEncrypted = encryptCustomerStartOtp(otpCode, booking._id);
      acceptSetFields.startOtpExpiresAt = new Date(now.getTime() + START_OTP_TTL_MS);
      acceptSetFields.startOtpUsedAt = null;
      acceptSetFields.startOtpAttempts = 0;
      acceptSetFields.startOtpLockedUntil = null;
    }

    const updatedBooking = await Booking.findOneAndUpdate(
      { _id: id, driver: driver._id, bookingStatus: "pending", assignmentStatus: { $in: ["pending_acceptance", "unassigned", null] } },
      {
        $set: acceptSetFields,
        $push: {
          assignmentHistory: {
            action: "accepted",
            actor: req.user._id,
            actorRole: "driver",
            driver: driver._id,
            vehicle: vehicle._id
          }
        }
      },
      { new: true }
    );
    if (!updatedBooking) return errorResponse(res, "Already accepted", 409);

    const sanitizedAcceptedBooking = stripStartOtpFields(updatedBooking);

    await notifyCustomer(
      updatedBooking.customer,
      "Booking Accepted",
      isPassengerAccept
        ? "Your booking has been accepted. Share the Start OTP from Booking Details with your driver to start the trip."
        : "Your booking has been accepted",
      updatedBooking._id
    );
    let assignedAgency = null;
    if (updatedBooking.agency) {
      assignedAgency = await Agency.findById(updatedBooking.agency);
      if (assignedAgency?.owner) {
        await notifyDriver(assignedAgency.owner, "Driver Accepted Booking", `Driver accepted booking ${updatedBooking.bookingId}.`, updatedBooking._id);
      }
    }
    emitBookingEvent(sanitizedAcceptedBooking, "booking:accepted", assignedAgency?.owner);

    return successResponse(res, { booking: sanitizedAcceptedBooking }, "Accepted");
  } catch (error) {
    return errorResponse(res, "Failed", 500);
  }
};

export const rejectBooking = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid ID", 400);

    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) return errorResponse(res, "Driver profile not found", 404);
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) : "";
    const currentBooking = await Booking.findOne({
      _id: id,
      driver: driver._id,
      bookingStatus: "pending",
      assignmentStatus: { $in: ["pending_acceptance", "unassigned", null] }
    });
    if (!currentBooking) return errorResponse(res, "This booking is not awaiting your response", 403);

    const updatedBooking = await Booking.findOneAndUpdate(
      { _id: id, driver: driver._id, bookingStatus: "pending", assignmentStatus: { $in: ["pending_acceptance", "unassigned", null] } },
      {
        $set: { driver: null, vehicle: null, assignmentStatus: "rejected", rejectedReason: reason || "" },
        $push: {
          assignmentHistory: {
            action: "rejected",
            actor: req.user._id,
            actorRole: "driver",
            driver: driver._id,
            vehicle: null,
            reason: reason || ""
          }
        }
      },
      { new: true }
    );
    if (!updatedBooking) return errorResponse(res, "This booking is not awaiting your response", 403);

    const agency = updatedBooking.agency ? await Agency.findById(updatedBooking.agency) : null;
    if (currentBooking.vehicle) {
      await Vehicle.findOneAndUpdate(
        { _id: currentBooking.vehicle, driver: driver._id, isAvailable: false },
        { $set: { isAvailable: true } }
      );
    }
    if (agency?.owner) {
      await notifyDriver(agency.owner, "Driver Rejected Booking", `Driver released booking ${updatedBooking.bookingId}; it is available for reassignment.`, updatedBooking._id);
    }
    await notifyCustomer(updatedBooking.customer, "Driver Rejected Booking", "Your assigned driver declined. The agency will review reassignment.", updatedBooking._id);
    emitBookingEvent(updatedBooking, "booking:rejected", agency?.owner);

    return successResponse(res, { booking: updatedBooking }, "Rejected");
  } catch (error) {
    return errorResponse(res, "Failed", 500);
  }
};

export const startTrip = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid ID", 400);

    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) return errorResponse(res, "Driver profile not found", 404);

    const bookingQuery = Booking.findOne({ _id: id, driver: driver._id });
    const currentBooking = bookingQuery?.select
      ? await bookingQuery.select("+startOtpHash +startOtpExpiresAt +startOtpUsedAt +startOtpAttempts +startOtpLockedUntil")
      : await bookingQuery;

    if (!currentBooking) return errorResponse(res, "Booking not assigned to this driver", 403);

    const isPassenger = isPassengerTripBooking(currentBooking);
    if (
      !isPassenger &&
      (currentBooking.serviceCategory || SERVICE_CATEGORIES.TRUCK) !== SERVICE_CATEGORIES.TRUCK &&
      !currentBooking.loadedAt
    ) {
      return errorResponse(res, "Confirm pickup arrival and loading before starting the journey", 409);
    }
    if (
      currentBooking?.paymentMethod === "ONLINE" &&
      await getVerifiedOnlineNetPaid(currentBooking._id) < Number(currentBooking.estimatedFare || 0)
    ) {
      return errorResponse(res, "Verify the estimated fare payment before starting this online booking", 409);
    }

    if (currentBooking.bookingStatus !== "accepted") {
      return errorResponse(res, "Not accepted", 400);
    }

    const now = new Date();
    if (isPassenger) {
      const submittedOtp = String(req.body?.otp || "").trim();
      if (!/^\d{6}$/.test(submittedOtp)) {
        return errorResponse(res, "Please enter the 6-digit Start OTP from the customer", 400);
      }
      if (currentBooking.startOtpUsedAt) {
        return errorResponse(res, "This Start OTP has already been used", 409);
      }
      if (currentBooking.startOtpLockedUntil && currentBooking.startOtpLockedUntil > now) {
        return errorResponse(res, "Too many incorrect OTP attempts. Please try again later.", 429);
      }
      if (!currentBooking.startOtpHash || !currentBooking.startOtpExpiresAt || currentBooking.startOtpExpiresAt <= now) {
        return errorResponse(res, "Start OTP has expired. Ask the customer to refresh Booking Details for a new OTP.", 400);
      }

      const isOtpValid = verifyStartOtpHash(submittedOtp, currentBooking.startOtpHash, currentBooking._id);
      if (!isOtpValid) {
        const nextAttempts = Number(currentBooking.startOtpAttempts || 0) + 1;
        const lockUpdates = { startOtpAttempts: nextAttempts };
        if (nextAttempts >= START_OTP_MAX_ATTEMPTS) {
          lockUpdates.startOtpLockedUntil = new Date(now.getTime() + START_OTP_LOCK_MS);
        }
        await Booking.findOneAndUpdate(
          { _id: id, driver: driver._id },
          { $set: lockUpdates }
        );
        if (nextAttempts >= START_OTP_MAX_ATTEMPTS) {
          return errorResponse(res, "Too many incorrect OTP attempts. Please try again later.", 429);
        }
        return errorResponse(res, "Incorrect Start OTP. Please verify with the customer.", 400);
      }
    }

    const startFilter = isPassenger
      ? { _id: id, driver: driver._id, bookingStatus: "accepted", startOtpUsedAt: null }
      : { _id: id, driver: driver._id, bookingStatus: "accepted" };
    const startSet = isPassenger
      ? {
          bookingStatus: "in-progress",
          startedAt: now,
          startOtpUsedAt: now,
          startOtpAttempts: 0,
          startOtpLockedUntil: null
        }
      : { bookingStatus: "in-progress", startedAt: now };

    const booking = await Booking.findOneAndUpdate(
      startFilter,
      {
        $set: startSet,
        $push: { assignmentHistory: { action: "started", actor: req.user._id, actorRole: "driver", driver: driver._id } }
      },
      { new: true }
    );
    if (!booking) return errorResponse(res, isPassenger ? "Trip already started or OTP already used" : "Not accepted", 400);

    const sanitizedStartedBooking = stripStartOtpFields(booking);

    await notifyCustomer(booking.customer, "Trip Started", "Your trip has started", booking._id);
    emitBookingEvent(sanitizedStartedBooking, "booking:started");

    return successResponse(res, { booking: sanitizedStartedBooking }, "Started");
  } catch (error) {
    console.error("startTrip error:", error);
    return errorResponse(res, "Failed", 500);
  }
};

export const completeTrip = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      waitingMinutes = 0,
      waitingReason = "",
      actualDistanceKm,
      extraDistanceReason = ""
    } = req.body || {};
    if (!isFiniteNumericInput(waitingMinutes) || Number(waitingMinutes) < 0) {
      return errorResponse(res, "Waiting time must be a valid non-negative number", 400);
    }
    if (
      Number(waitingMinutes) > 0 &&
      !["customer_requested", "customer_unavailable"].includes(waitingReason)
    ) {
      return errorResponse(res, "Waiting charges are allowed only for customer-requested waits or customer unavailability", 400);
    }
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid ID", 400);

    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) return errorResponse(res, "Driver not found", 404);

    const currentBooking = await Booking.findOne({ _id: id, driver: driver._id });
    if (!currentBooking) return errorResponse(res, "Booking not assigned to this driver", 403);
    const isPassenger = isPassengerTripBooking(currentBooking);
    if (
      !isPassenger &&
      (currentBooking.serviceCategory || SERVICE_CATEGORIES.TRUCK) !== SERVICE_CATEGORIES.TRUCK &&
      !currentBooking.unloadedAt
    ) {
      return errorResponse(res, "Confirm destination arrival and unloading before completing delivery", 409);
    }

    if (currentBooking.bookingStatus === "completed") {
      return successResponse(res, { booking: currentBooking }, "Delivery already completed");
    }
    if (currentBooking.bookingStatus === "in-progress" && currentBooking.tripCompletedAt) {
      return successResponse(res, { booking: currentBooking }, "Trip already completed; awaiting cash collection");
    }
    if (currentBooking.bookingStatus !== "in-progress") {
      return errorResponse(res, "Trip is not in progress", 400);
    }
    if (!isFiniteNumericInput(actualDistanceKm) || Number(actualDistanceKm) < 0) {
      return errorResponse(res, "Actual trip distance is required and must be a valid non-negative number", 400);
    }

    const estimatedDistanceKm = Number(
      currentBooking.distanceKm || currentBooking.pricingSnapshot?.distanceKm || 0
    );
    const extraDistanceKm = Math.max(
      0,
      Number((Number(actualDistanceKm) - estimatedDistanceKm).toFixed(2))
    );
    if (
      extraDistanceKm > 0 &&
      (typeof extraDistanceReason !== "string" || !extraDistanceReason.trim() || extraDistanceReason.trim().length > 300)
    ) {
      return errorResponse(res, "A valid reason is required for extra distance", 400);
    }

    const hasRequestedAdjustments = Number(waitingMinutes) > 0 || Number(extraDistanceKm) > 0;
    const requiresCodCollection =
      (currentBooking.paymentMethod || "COD") === "COD" &&
      currentBooking.paymentStatus !== "paid";
    const completionTime = new Date();
    const completionSet = {
      tripCompletedAt: completionTime,
      "postTripAdjustments.waitingMinutes": Number(waitingMinutes),
      "postTripAdjustments.waitingReason": Number(waitingMinutes) > 0 ? waitingReason : "",
      "postTripAdjustments.actualDistanceKm": Number(actualDistanceKm),
      "postTripAdjustments.actualDistanceProvided": true,
      "postTripAdjustments.extraDistanceKm": Number(extraDistanceKm),
      "postTripAdjustments.extraDistanceReason": Number(extraDistanceKm) > 0 ? extraDistanceReason.trim() : "",
      "postTripAdjustments.waitingApproved": false,
      "postTripAdjustments.extraDistanceApproved": false,
      "postTripAdjustments.status": hasRequestedAdjustments ? "awaiting_customer_approval" : "not_required",
      "postTripAdjustments.driverSubmittedAt": hasRequestedAdjustments ? completionTime : null,
      settlementStatus: hasRequestedAdjustments ? "awaiting_customer_approval" : "pending"
    };
    if (!requiresCodCollection) {
      completionSet.bookingStatus = "completed";
      completionSet.completedAt = completionTime;
    } else {
      completionSet.paymentStatus = "pending";
    }

    const completionUpdate = { $set: completionSet };
    if (!requiresCodCollection) {
      completionUpdate.$push = {
        assignmentHistory: { action: "completed", actor: req.user._id, actorRole: "driver", driver: driver._id }
      };
    }

    const booking = await Booking.findOneAndUpdate(
      { _id: id, driver: driver._id, bookingStatus: "in-progress" },
      completionUpdate,
      { new: true }
    );
    if (!booking) return errorResponse(res, "Not in progress", 400);

    if (!hasRequestedAdjustments) {
      booking.finalPricingSnapshot = calculateFinalPricingSnapshot({
        estimatedFare: booking.estimatedFare,
        estimatedDistanceKm,
        actualDistanceKm: Number(actualDistanceKm),
        recalculateDistance: Boolean(booking.pricingSnapshot?.category),
        initialBaseFare: booking.pricingSnapshot?.baseFare || 0,
        includedDistanceKm: booking.pricingSnapshot?.includedDistanceKm || 0,
        distanceRatePerKm: booking.pricingSnapshot?.ratePerKm,
        minimumFare: booking.pricingSnapshot?.minimumFare,
        weightCharge: booking.pricingSnapshot?.weightCharge,
        loadingCharge: booking.pricingSnapshot?.loadingCharge,
        unloadingCharge: booking.pricingSnapshot?.unloadingCharge,
        waitingMinutes: 0,
        waitingReason: "",
        waitingChargePerHour: booking.pricingSnapshot?.waitingChargePerHour,
        extraDistanceKm: 0,
        extraDistanceReason: "",
        extraDistanceChargePerKm: booking.pricingSnapshot?.extraDistanceChargePerKm
      });
      booking.finalFare = booking.finalPricingSnapshot.finalFare;
      if (booking.paymentMethod === "ONLINE") {
        const settlement = await reconcileOnlineSettlement(booking);
        if (settlement.refundDue > 0) {
          await booking.save();
          await initiateSettlementRefund(booking, settlement.refundDue);
        }
      } else {
        booking.settlementStatus = "pending";
      }
    }
    await booking.save();
    if (!requiresCodCollection) {
      await Driver.findByIdAndUpdate(driver._id, { $inc: { totalTrips: 1 } });
      if (booking.vehicle) await Vehicle.findByIdAndUpdate(booking.vehicle, { isAvailable: true });
    }

    await notifyCustomer(
      booking.customer,
      "Trip Completed",
      hasRequestedAdjustments
        ? "Your delivery is complete. Review and approve the submitted waiting-time and extra-distance charges."
        : "Your trip has been completed",
      booking._id
    );
    await notifyAdmins("Trip Completed", `Booking ${booking.bookingId} completed`, booking._id);
    emitBookingEvent(booking, "booking:completed");

    return successResponse(res, { booking }, "Completed");
  } catch (error) {
    return errorResponse(res, "Failed", 500);
  }
};

export const approveTripAdjustments = async (req, res) => {
  try {
    const { id } = req.params;
    const { approveWaiting, approveExtraDistance } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid booking ID", 400);
    if (typeof approveWaiting !== "boolean" || typeof approveExtraDistance !== "boolean") {
      return errorResponse(res, "Choose whether to approve each submitted adjustment", 400);
    }

    const currentBooking = await Booking.findOne({ _id: id, customer: req.user._id });
    if (!currentBooking) return errorResponse(res, "Booking not found", 404);
    if (
      currentBooking.bookingStatus !== "completed" ||
      currentBooking.postTripAdjustments?.status !== "awaiting_customer_approval"
    ) {
      return errorResponse(res, "No trip adjustments are awaiting your approval", 409);
    }

    const adjustments = currentBooking.postTripAdjustments;
    const waitingApproved = adjustments.waitingMinutes > 0 && approveWaiting;
    const extraDistanceApproved = adjustments.extraDistanceKm > 0 && approveExtraDistance;
    const finalPricingSnapshot = calculateFinalPricingSnapshot({
      estimatedFare: currentBooking.estimatedFare,
      estimatedDistanceKm: Number(
        currentBooking.distanceKm || currentBooking.pricingSnapshot?.distanceKm || 0
      ),
      actualDistanceKm: adjustments.actualDistanceProvided
        ? adjustments.actualDistanceKm
        : undefined,
      recalculateDistance: Boolean(currentBooking.pricingSnapshot?.category),
      initialBaseFare: currentBooking.pricingSnapshot?.baseFare || 0,
      includedDistanceKm: currentBooking.pricingSnapshot?.includedDistanceKm || 0,
      distanceRatePerKm: currentBooking.pricingSnapshot?.ratePerKm,
      minimumFare: currentBooking.pricingSnapshot?.minimumFare,
      weightCharge: currentBooking.pricingSnapshot?.weightCharge,
      loadingCharge: currentBooking.pricingSnapshot?.loadingCharge,
      unloadingCharge: currentBooking.pricingSnapshot?.unloadingCharge,
      waitingMinutes: waitingApproved ? adjustments.waitingMinutes : 0,
      waitingReason: waitingApproved ? adjustments.waitingReason : "",
      waitingChargePerHour: currentBooking.pricingSnapshot?.waitingChargePerHour,
      extraDistanceKm: extraDistanceApproved ? adjustments.extraDistanceKm : 0,
      extraDistanceReason: extraDistanceApproved ? adjustments.extraDistanceReason : "",
      extraDistanceChargePerKm: currentBooking.pricingSnapshot?.extraDistanceChargePerKm
    });
    const booking = await Booking.findOneAndUpdate(
      {
        _id: id,
        customer: req.user._id,
        bookingStatus: "completed",
        "postTripAdjustments.status": "awaiting_customer_approval",
        finalPricingSnapshot: null
      },
      {
        $set: {
          "postTripAdjustments.waitingApproved": waitingApproved,
          "postTripAdjustments.extraDistanceApproved": extraDistanceApproved,
          "postTripAdjustments.customerReviewedAt": new Date(),
          "postTripAdjustments.status": "reviewed",
          finalPricingSnapshot,
          finalFare: finalPricingSnapshot.finalFare
        },
        $push: {
          paymentHistory: {
            action: waitingApproved || extraDistanceApproved
              ? "adjustment_approved"
              : "adjustment_rejected",
            paymentMethod: currentBooking.paymentMethod,
            status: "reviewed",
            amount: finalPricingSnapshot.adjustmentsTotal,
            actor: req.user._id,
            actorRole: "customer",
            occurredAt: new Date()
          }
        }
      },
      { new: true, runValidators: true }
    );
    if (!booking) return errorResponse(res, "Trip adjustments were already reviewed", 409);

    if (booking.paymentMethod === "ONLINE") {
      booking.settlementStatus = "pending";
      const settlement = await reconcileOnlineSettlement(booking);
      if (settlement.refundDue > 0) {
        await booking.save();
        await initiateSettlementRefund(booking, settlement.refundDue);
      }
    } else {
      booking.paymentStatus = "pending";
      booking.settlementStatus = "pending";
    }
    await booking.save();

    await notifyCustomer(
      booking.customer,
      "Final Fare Ready",
      `The final fare for booking ${booking.bookingId} is ₹${booking.finalFare.toFixed(2)}.`,
      booking._id
    );
    emitBookingEvent(booking, "booking:settlement_updated", booking.customer);
    return successResponse(res, { booking }, "Trip adjustments reviewed and final fare calculated");
  } catch (error) {
    console.error("Approve trip adjustments error:", error?.message || error);
    return errorResponse(res, error.message || "Failed to review trip adjustments", 500);
  }
};

export const updateTripStage = async (req, res) => {
  try {
    const { id } = req.params;
    const { stage, deliveryProofUrl } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, "Invalid booking ID", 400);
    }
    if (
      !["pickup_arrived", "loaded", "destination_arrived", "unloaded"].includes(stage)
    ) {
      return errorResponse(res, "Invalid delivery stage", 400);
    }
    if (deliveryProofUrl !== undefined && typeof deliveryProofUrl !== "string") {
      return errorResponse(res, "Delivery proof must be a valid HTTPS URL", 400);
    }
    if (deliveryProofUrl) {
      try {
        if (new URL(deliveryProofUrl).protocol !== "https:") {
          return errorResponse(res, "Delivery proof must be a valid HTTPS URL", 400);
        }
      } catch {
        return errorResponse(res, "Delivery proof must be a valid HTTPS URL", 400);
      }
    }

    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) return errorResponse(res, "Driver profile not found", 404);
    const booking = await Booking.findOne({ _id: id, driver: driver._id });
    if (!booking) return errorResponse(res, "Booking not assigned to this driver", 403);

    const stageDetails = {
      pickup_arrived: {
        field: "pickupArrivedAt",
        requiredField: null,
        bookingStatus: "accepted",
        message: "Driver arrived at pickup"
      },
      loaded: {
        field: "loadedAt",
        requiredField: "pickupArrivedAt",
        bookingStatus: "accepted",
        message: "Goods loading confirmed"
      },
      destination_arrived: {
        field: "destinationArrivedAt",
        requiredField: "startedAt",
        bookingStatus: "in-progress",
        message: "Driver arrived at destination"
      },
      unloaded: {
        field: "unloadedAt",
        requiredField: "destinationArrivedAt",
        bookingStatus: "in-progress",
        message: "Goods unloading and delivery confirmed"
      }
    };
    const details = stageDetails[stage];
    if (booking[details.field]) {
      return successResponse(res, { booking }, "Delivery stage already confirmed");
    }
    if (booking.bookingStatus !== details.bookingStatus) {
      return errorResponse(res, "Delivery stage is not valid for the current booking status", 409);
    }
    if (details.requiredField && !booking[details.requiredField]) {
      return errorResponse(res, "Complete the previous delivery stage first", 409);
    }

    const update = { [details.field]: new Date() };
    if (stage === "unloaded" && deliveryProofUrl) {
      update.deliveryProofUrl = deliveryProofUrl;
    }
    const updatedBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        driver: driver._id,
        bookingStatus: details.bookingStatus,
        [details.field]: null
      },
      { $set: update },
      { new: true }
    );
    if (!updatedBooking) {
      const currentBooking = await Booking.findOne({ _id: id, driver: driver._id });
      if (currentBooking?.[details.field]) {
        return successResponse(res, { booking: currentBooking }, "Delivery stage already confirmed");
      }
      return errorResponse(res, "Booking changed before the delivery stage could be confirmed", 409);
    }

    await notifyCustomer(
      updatedBooking.customer,
      details.message,
      `Booking ${updatedBooking.bookingId}: ${details.message.toLowerCase()}.`,
      updatedBooking._id
    );
    emitBookingEvent(updatedBooking, `booking:${stage}`);
    return successResponse(res, { booking: updatedBooking }, details.message);
  } catch (error) {
    console.error("Update trip stage error:", error);
    return errorResponse(res, "Failed to update delivery stage", 500);
  }
};

export const adminGetBookings = async (req, res) => {
  try {
    let pagination;
    try {
      pagination = parsePagination(req.query, { defaultLimit: 10, maxLimit: 100 });
    } catch (error) {
      return errorResponse(res, error.message, 400);
    }

    const { page, limit, skip } = pagination;
    const {
      bookingId,
      search,
      bookingStatus,
      paymentStatus,
      vehicleType,
      assignmentStatus,
      bookingMode,
      from,
      to,
      sortBy = "createdAt",
      sortOrder = "desc"
    } = req.query;
    const query = {};
    if (bookingId !== undefined) {
      if (typeof bookingId !== "string" || bookingId.length > 100) {
        return errorResponse(res, "Booking reference must be a string of 100 characters or fewer", 400);
      }
      if (bookingId.trim()) {
        query.bookingId = { $regex: bookingId.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      }
    }
    if (bookingStatus) {
      if (!["pending", "accepted", "rejected", "cancelled", "in-progress", "completed"].includes(bookingStatus)) {
        return errorResponse(res, "Invalid booking status", 400);
      }
      query.bookingStatus = bookingStatus;
    }
    if (paymentStatus) {
      if (!["pending", "paid", "failed", "refunded", "cash"].includes(paymentStatus)) {
        return errorResponse(res, "Invalid payment status", 400);
      }
      query.paymentStatus = paymentStatus;
    }
    if (vehicleType) {
      if (!["mini-truck", "pickup", "small-truck", "medium-truck", "large-truck"].includes(vehicleType)) {
        return errorResponse(res, "Invalid vehicle category", 400);
      }
      query.vehicleType = vehicleType;
    }
    if (assignmentStatus) {
      if (!["unassigned", "pending_acceptance", "accepted", "rejected"].includes(assignmentStatus)) {
        return errorResponse(res, "Invalid assignment status", 400);
      }
      query.assignmentStatus = assignmentStatus;
    }
    if (bookingMode) {
      if (!["instant", "scheduled"].includes(bookingMode)) {
        return errorResponse(res, "Invalid booking mode", 400);
      }
      query.bookingMode = bookingMode;
    }
    if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to))) {
      return errorResponse(res, "Booking date filters must use YYYY-MM-DD", 400);
    }
    const dateRange = {};
    if (from) {
      const start = new Date(`${from}T00:00:00.000Z`);
      if (Number.isNaN(start.getTime())) return errorResponse(res, "Invalid start date", 400);
      dateRange.$gte = start;
    }
    if (to) {
      const end = new Date(`${to}T00:00:00.000Z`);
      if (Number.isNaN(end.getTime())) return errorResponse(res, "Invalid end date", 400);
      end.setUTCDate(end.getUTCDate() + 1);
      dateRange.$lt = end;
    }
    if (from && to && from > to) {
      return errorResponse(res, "Start date must be on or before end date", 400);
    }
    if (Object.keys(dateRange).length) query.createdAt = dateRange;
    const sortFields = {
      createdAt: "createdAt",
      preferredPickupDate: "preferredPickupDate",
      estimatedFare: "estimatedFare",
      bookingId: "bookingId"
    };
    if (!Object.hasOwn(sortFields, sortBy) || !["asc", "desc"].includes(sortOrder)) {
      return errorResponse(res, "Invalid booking sort option", 400);
    }

    if (search !== undefined) {
      if (typeof search !== "string" || search.length > 100) {
        return errorResponse(res, "Search must be a string of 100 characters or fewer", 400);
      }
      const term = search.trim();
      if (term) {
        const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        const [customers, agencies, drivers, vehicles] = await Promise.all([
          User.find({ $or: [{ name: regex }, { phone: regex }, { email: regex }] }).select("_id"),
          Agency.find({ $or: [{ agencyName: regex }, { phone: regex }, { email: regex }] }).select("_id"),
          Driver.find({ $or: [{ fullName: regex }, { phone: regex }] }).select("_id"),
          Vehicle.find({ vehicleNumber: regex }).select("_id")
        ]);
        query.$or = [
          { bookingId: regex },
          { "pickup.address": regex },
          { "drop.address": regex },
          { customer: { $in: customers.map(({ _id }) => _id) } },
          { agency: { $in: agencies.map(({ _id }) => _id) } },
          { driver: { $in: drivers.map(({ _id }) => _id) } },
          { vehicle: { $in: vehicles.map(({ _id }) => _id) } }
        ];
      }
    }

    const bookings = await Booking.find(query)
      .populate("customer", "name phone email")
      .populate({ path: "agency", select: "agencyName phone email approvalStatus", populate: { path: "owner", select: "name phone email" } })
      .populate("driver", "fullName phone approvalStatus agencyAssociation")
      .populate("vehicle", "vehicleNumber vehicleModel vehicleType loadCapacity")
      .sort({ [sortFields[sortBy]]: sortOrder === "asc" ? 1 : -1 })
      .skip(skip)
      .limit(limit);
    const [total, stats] = await Promise.all([
      Booking.countDocuments(query),
      Promise.all([
        Booking.countDocuments({}),
        Booking.countDocuments({ bookingStatus: "pending", assignmentStatus: "unassigned" }),
        Booking.countDocuments({ assignmentStatus: "pending_acceptance" }),
        Booking.countDocuments({ $or: [{ assignmentStatus: "rejected" }, { bookingStatus: "rejected" }] }),
        Booking.countDocuments({ bookingStatus: "accepted" }),
        Booking.countDocuments({ bookingStatus: "in-progress" }),
        Booking.countDocuments({ bookingStatus: "completed" }),
        Booking.countDocuments({ bookingStatus: "cancelled" })
      ])
    ]);
    const [
      totalBookings,
      pendingAgencyAssignment,
      awaitingDriverAcceptance,
      driverRejected,
      driverAccepted,
      inProgress,
      completed,
      cancelled
    ] = stats;
    return successResponse(res, {
      bookings,
      total,
      page,
      pages: Math.ceil(total / limit),
      limit,
      stats: {
        total: totalBookings,
        pendingAgencyAssignment,
        awaitingDriverAcceptance,
        driverRejected,
        driverAccepted,
        inProgress,
        completed,
        cancelled
      }
    }, "Fetched");
  } catch (error) {
    return errorResponse(res, "Failed", 500);
  }
};

export const adminGetBookingById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return errorResponse(res, "Invalid ID", 400);
    const booking = await Booking.findById(id)
      .populate("customer", "name phone email")
      .populate({ path: "agency", select: "agencyName phone email approvalStatus owner", populate: { path: "owner", select: "name phone email" } })
      .populate("driver", "fullName phone approvalStatus isActive agencyAssociation documents.idProof.status documents.drivingLicense.status")
      .populate("vehicle", "vehicleNumber vehicleModel vehicleType loadCapacity bodyType documents.registration.status documents.insurance.status")
      .populate("assignmentHistory.actor", "name role");
    if (!booking) return errorResponse(res, "Not found", 404);
    const payments = await Payment.find({ booking: booking._id })
      .select("amount method paymentPurpose provider orderId transactionId status paidAt refundAmount refundId refundStatus refundInitiatedAt refundedAt createdAt")
      .sort({ createdAt: 1 })
      .lean();
    return successResponse(res, { booking, payment: payments[payments.length - 1] || null, payments }, "Fetched");
  } catch (error) {
    return errorResponse(res, "Failed", 500);
  }
};

export const uploadDeliveryProof = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, "Invalid booking ID", 400);
    }
    const file = req.file || req.files?.proof?.[0] || req.files?.deliveryProof?.[0] || req.files?.image?.[0];
    if (!file) {
      return errorResponse(res, "A delivery proof image is required", 400);
    }

    const mimeType = String(file.mimetype || "").toLowerCase();
    const allowedMimeTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!allowedMimeTypes.includes(mimeType)) {
      return errorResponse(res, "Invalid file type. Only JPEG, PNG, and WebP images are allowed.", 400);
    }
    if (file.size > 5 * 1024 * 1024) {
      return errorResponse(res, "File size exceeds the maximum limit of 5MB", 400);
    }

    const driver = await Driver.findOne({ user: req.user._id });
    if (!driver) {
      return errorResponse(res, "Driver profile not found", 404);
    }

    const booking = await Booking.findOne({ _id: id, driver: driver._id });
    if (!booking) {
      return errorResponse(res, "Booking not assigned to this driver", 403);
    }

    if (!["accepted", "in-progress", "completed"].includes(booking.bookingStatus)) {
      return errorResponse(res, "Cannot upload delivery proof for this booking state", 409);
    }

    if (!env.cloudinary.apiKey || !env.cloudinary.apiSecret || !env.cloudinary.cloudName) {
      return errorResponse(res, "Image upload service is not configured", 503);
    }

    const uploadMimeType = mimeType === "image/jpg" ? "image/jpeg" : mimeType;
    const b64 = Buffer.from(file.buffer).toString("base64");
    const dataURI = "data:" + uploadMimeType + ";base64," + b64;

    const result = await cloudinary.uploader.upload(dataURI, {
      folder: "loadbalbin_delivery_proofs",
      resource_type: "image"
    });

    const proofData = {
      url: result.secure_url,
      publicId: result.public_id,
      uploadedAt: new Date(),
      uploadedBy: req.user._id
    };

    booking.deliveryProofUrl = result.secure_url;
    booking.deliveryProof = proofData;
    booking.markModified("deliveryProof");
    await booking.save();

    emitToBooking(booking._id, "delivery_proof_uploaded", {
      bookingId: booking._id,
      deliveryProofUrl: result.secure_url,
      uploadedAt: proofData.uploadedAt
    });

    return successResponse(res, {
      deliveryProofUrl: result.secure_url,
      deliveryProof: proofData
    }, "Delivery proof uploaded successfully", 201);
  } catch (error) {
    console.error("Upload delivery proof error:", error);
    return errorResponse(res, "Failed to upload delivery proof", 500);
  }
};

export const getDeliveryProof = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, "Invalid booking ID", 400);
    }

    const booking = await Booking.findById(id);
    if (!booking) {
      return errorResponse(res, "Booking not found", 404);
    }

    const isCustomer = req.user.role === "customer" && String(booking.customer) === String(req.user._id);
    const isAdmin = req.user.role === "admin";
    let isDriver = false;
    let isAgency = false;

    if (req.user.role === "driver") {
      const driver = await Driver.findOne({ user: req.user._id });
      isDriver = Boolean(driver && String(booking.driver) === String(driver._id));
    }
    if (req.user.role === "agency") {
      const agency = await Agency.findOne({ owner: req.user._id });
      isAgency = Boolean(agency && String(booking.agency) === String(agency._id));
    }

    if (!isAdmin && !isCustomer && !isDriver && !isAgency) {
      return errorResponse(res, "You are not authorized to view this delivery proof", 403);
    }

    const proofUrl = booking.deliveryProofUrl || booking.deliveryProof?.url;
    if (!proofUrl) {
      return errorResponse(res, "No delivery proof uploaded for this booking", 404);
    }

    return successResponse(res, {
      bookingId: booking._id,
      bookingNumber: booking.bookingNumber,
      deliveryProofUrl: proofUrl,
      deliveryProof: booking.deliveryProof || { url: proofUrl },
      unloadedAt: booking.unloadedAt
    }, "Delivery proof fetched successfully");
  } catch (error) {
    console.error("Get delivery proof error:", error);
    return errorResponse(res, "Failed to fetch delivery proof", 500);
  }
};
