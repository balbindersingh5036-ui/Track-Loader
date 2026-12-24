const normalizeName = (value) => {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ');
};

/**
 * Resolves the driver's display name from driver, profile, and user state.
 * Falls back safely when profile fields are missing, null, or whitespace.
 */
export const resolveDriverDisplayName = ({
  driver = null,
  profile = null,
  user = null,
  fallback = 'Driver Partner'
} = {}) => {
  const candidates = [
    profile?.fullName,
    driver?.fullName,
    profile?.user?.name,
    driver?.user?.name,
    driver?.name,
    profile?.name,
    user?.fullName,
    user?.name
  ];

  for (const candidate of candidates) {
    const clean = normalizeName(candidate);
    if (clean) return clean;
  }

  return normalizeName(fallback) || 'Driver Partner';
};

/**
 * Generates up to 2 uppercase initials from a driver's display name.
 * Uses Array.from so Unicode/Devanagari/Gurmukhi characters are handled safely.
 */
export const getDriverInitials = (name, fallbackInitials = 'DP') => {
  const clean = normalizeName(name);
  if (!clean) return fallbackInitials;

  const parts = clean.split(' ').filter(Boolean);
  if (parts.length === 0) return fallbackInitials;

  if (parts.length === 1) {
    const chars = Array.from(parts[0]);
    return (chars[0] || '').toUpperCase() || fallbackInitials;
  }

  const first = Array.from(parts[0])[0] || '';
  const last = Array.from(parts[parts.length - 1])[0] || '';
  const combined = `${first}${last}`.toUpperCase();
  return combined || fallbackInitials;
};
