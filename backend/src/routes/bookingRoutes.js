import express from "express";
import {
  createBooking,
  getMyBookings,
  getBookingById,
  generateBookingStartOtp,
  cancelBooking,
  approveTripAdjustments,
  getDeliveryProof
} from "../controllers/bookingController.js";
import { protect } from "../middleware/authMiddleware.js";
import { customerOnly } from "../middleware/customerMiddleware.js";

const router = express.Router();

router.post("/", protect, customerOnly, createBooking);
router.get("/my", protect, customerOnly, getMyBookings);
router.get("/:id", protect, getBookingById); // Open to customer, driver, admin (handled in controller)
router.post("/:id/start-otp/generate", protect, customerOnly, generateBookingStartOtp);
router.patch("/:id/cancel", protect, customerOnly, cancelBooking);
router.post("/:id/adjustments/approve", protect, customerOnly, approveTripAdjustments);
router.get("/:id/delivery-proof", protect, getDeliveryProof);

export default router;
