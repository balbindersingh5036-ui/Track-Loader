import Banner from "../models/Banner.js";

const VALID_AUDIENCES = ["all", "customer", "driver"];

// @desc    Get all active banners (public/mobile)
// @route   GET /api/banners
// @access  Public
export const getActiveBanners = async (req, res) => {
  try {
    const rawAudience = req.query?.audience;
    const now = new Date();

    const query = {
      isActive: true,
      imageUrl: { $exists: true, $nin: ["", null] },
      $and: [
        {
          $or: [
            { startDate: { $exists: false } },
            { startDate: null },
            { startDate: { $lte: now } }
          ]
        },
        {
          $or: [
            { endDate: { $exists: false } },
            { endDate: null },
            { endDate: { $gte: now } }
          ]
        }
      ]
    };

    if (rawAudience !== undefined && String(rawAudience).trim() !== "") {
      const normalizedAudience = String(rawAudience).trim().toLowerCase();
      if (!VALID_AUDIENCES.includes(normalizedAudience)) {
        return res.status(400).json({
          success: false,
          message: "Invalid audience filter"
        });
      }
      if (normalizedAudience !== "all") {
        query.targetAudience = { $in: ["all", normalizedAudience] };
      }
    }

    const banners = await Banner.find(query).sort({ sortOrder: 1, createdAt: -1 });

    res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.json({
      success: true,
      data: banners
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to fetch banners",
      error: error.message
    });
  }
};

// @desc    Get all banners (Admin only)
// @route   GET /api/banners/admin
// @access  Admin
export const getAllBanners = async (_req, res) => {
  try {
    const banners = await Banner.find().sort({ sortOrder: 1, createdAt: -1 });
    res.json({
      success: true,
      data: banners
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to fetch banners",
      error: error.message
    });
  }
};

// @desc    Get banner by ID
// @route   GET /api/banners/:id
// @access  Admin
export const getBannerById = async (req, res) => {
  try {
    const banner = await Banner.findById(req.params.id);
    if (!banner) {
      return res.status(404).json({ success: false, message: "Banner not found" });
    }
    res.json({ success: true, data: banner });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to fetch banner",
      error: error.message
    });
  }
};

const validateBannerDates = (startDate, endDate) => {
  if (startDate && endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end < start) {
      return "Expiry date must be on or after start date";
    }
  }
  return null;
};

// @desc    Create banner
// @route   POST /api/banners
// @access  Admin
export const createBanner = async (req, res) => {
  try {
    const dateError = validateBannerDates(req.body?.startDate, req.body?.endDate);
    if (dateError) {
      return res.status(400).json({ success: false, message: dateError });
    }
    const banner = await Banner.create(req.body);
    res.status(201).json({
      success: true,
      data: banner
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: "Failed to create banner",
      error: error.message
    });
  }
};

// @desc    Update banner
// @route   PATCH /api/banners/:id
// @access  Admin
export const updateBanner = async (req, res) => {
  try {
    const dateError = validateBannerDates(req.body?.startDate, req.body?.endDate);
    if (dateError) {
      return res.status(400).json({ success: false, message: dateError });
    }
    const banner = await Banner.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true
    });
    if (!banner) {
      return res.status(404).json({ success: false, message: "Banner not found" });
    }
    res.json({
      success: true,
      data: banner
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: "Failed to update banner",
      error: error.message
    });
  }
};

// @desc    Delete banner
// @route   DELETE /api/banners/:id
// @access  Admin
export const deleteBanner = async (req, res) => {
  try {
    const banner = await Banner.findByIdAndDelete(req.params.id);
    if (!banner) {
      return res.status(404).json({ success: false, message: "Banner not found" });
    }
    res.json({
      success: true,
      message: "Banner deleted successfully"
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to delete banner",
      error: error.message
    });
  }
};
