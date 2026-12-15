import crypto from "crypto";
import { env } from "../config/env.js";

export const START_OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const START_OTP_MAX_ATTEMPTS = 5;
export const START_OTP_LOCK_MS = 10 * 60 * 1000;
export const START_OTP_REGENERATE_COOLDOWN_MS = 30 * 1000; // 30 seconds
export const START_OTP_MAX_GENERATIONS = 5;

const getOtpSecret = () =>
  String(process.env.TRIP_OTP_SECRET || env.JWT_SECRET || process.env.JWT_SECRET || "loadbalbin-trip-otp-dev-secret");

const deriveEncryptionKey = (bookingId) =>
  crypto
    .createHash("sha256")
    .update(`${getOtpSecret()}:enc:${String(bookingId || "")}`)
    .digest();

export const generateStartOtpCode = () =>
  String(crypto.randomInt(100000, 1000000));

export const hashStartOtp = (otp, bookingId) =>
  crypto
    .createHmac("sha256", getOtpSecret())
    .update(`${String(bookingId || "")}:${String(otp || "").trim()}`)
    .digest("hex");

export const verifyStartOtpHash = (otp, storedHash, bookingId) => {
  const normalized = String(otp || "").trim();
  if (!/^\d{6}$/.test(normalized) || typeof storedHash !== "string" || !storedHash) {
    return false;
  }
  const candidateHash = hashStartOtp(normalized, bookingId);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
};

export const encryptCustomerStartOtp = (otp, bookingId) => {
  const iv = crypto.randomBytes(12);
  const key = deriveEncryptionKey(bookingId);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(String(otp), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
};

export const decryptCustomerStartOtp = (payload, bookingId) => {
  if (!payload || typeof payload !== "string") return null;
  const parts = payload.split(":");
  if (parts.length !== 3) return null;
  try {
    const [ivHex, tagHex, encHex] = parts;
    const key = deriveEncryptionKey(bookingId);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encHex, "hex")),
      decipher.final()
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
};
