const PASSENGER_CATEGORIES = new Set(["EV_PASSENGER", "TAXI"]);
const PASSENGER_VEHICLE_TYPES = new Set([
  "electric-rickshaw",
  "electric-passenger-three-wheeler",
  "other-electric-passenger",
  "sedan",
  "hatchback",
  "suv"
]);

const GOODS_CATEGORIES = new Set([
  "GOODS_TRANSPORT",
  "TRUCK",
  "EV_GOODS",
  "GOODS_TAXI"
]);

export const isPassengerNavigationCategory = (booking) => {
  if (!booking || typeof booking !== "object") return false;
  const cat = String(booking.serviceCategory || "").trim().toUpperCase();
  if (GOODS_CATEGORIES.has(cat)) return false;
  if (PASSENGER_CATEGORIES.has(cat)) return true;
  if (!cat) {
    const vType = String(booking.vehicleType || "").trim().toLowerCase();
    return PASSENGER_VEHICLE_TYPES.has(vType);
  }
  return false;
};

const parseCoordinate = (value, min, max) => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
};

export const extractRouteCoordinates = (booking) => {
  const pickupLat = parseCoordinate(booking?.pickup?.latitude, -90, 90);
  const pickupLng = parseCoordinate(booking?.pickup?.longitude, -180, 180);
  const dropLat = parseCoordinate(booking?.drop?.latitude, -90, 90);
  const dropLng = parseCoordinate(booking?.drop?.longitude, -180, 180);

  if (pickupLat === null || pickupLng === null || dropLat === null || dropLng === null) {
    return null;
  }

  return { pickupLat, pickupLng, dropLat, dropLng };
};

export const canShowNavigateRoute = (booking) => {
  if (!isPassengerNavigationCategory(booking)) return false;
  const status = String(booking?.bookingStatus || "").trim().toLowerCase();
  if (status !== "in-progress") return false;
  if (booking?.tripCompletedAt) return false;
  return extractRouteCoordinates(booking) !== null;
};

export const buildGoogleMapsDirectionsUrl = (booking) => {
  const coords = extractRouteCoordinates(booking);
  if (!coords) {
    return {
      ok: false,
      url: null,
      error: "Pickup or destination coordinates are missing or invalid for this booking."
    };
  }

  const origin = `${coords.pickupLat},${coords.pickupLng}`;
  const destination = `${coords.dropLat},${coords.dropLng}`;
  const url = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=driving`;

  return { ok: true, url, error: null };
};

export const openGoogleMapsRoute = async (
  booking,
  { linking, platformOS = "android", openBrowserUrl } = {}
) => {
  const result = buildGoogleMapsDirectionsUrl(booking);
  if (!result.ok) {
    return { ok: false, url: null, usedBrowserFallback: false, error: result.error };
  }

  const url = result.url;

  try {
    if (linking && typeof linking.openURL === "function") {
      await linking.openURL(url);
      return { ok: true, url, usedBrowserFallback: false, error: null };
    }
  } catch (primaryErr) {
    if (typeof openBrowserUrl === "function") {
      try {
        await openBrowserUrl(url);
        return { ok: true, url, usedBrowserFallback: true, error: null };
      } catch (fallbackErr) {
        return {
          ok: false,
          url,
          usedBrowserFallback: true,
          error: fallbackErr?.message || primaryErr?.message || "Unable to open Google Maps navigation."
        };
      }
    }
    if (platformOS === "web" && typeof globalThis?.window?.open === "function") {
      globalThis.window.open(url, "_blank", "noopener,noreferrer");
      return { ok: true, url, usedBrowserFallback: true, error: null };
    }
    return {
      ok: false,
      url,
      usedBrowserFallback: false,
      error: primaryErr?.message || "Unable to open Google Maps navigation."
    };
  }

  if (typeof openBrowserUrl === "function") {
    await openBrowserUrl(url);
    return { ok: true, url, usedBrowserFallback: true, error: null };
  }

  return {
    ok: false,
    url,
    usedBrowserFallback: false,
    error: "Navigation linking handler is unavailable."
  };
};
