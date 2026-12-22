import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../components/AgencyTheme';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { getBookingFilterCounts } from '../../../utils/agencyBookings.mjs';

export const getSafeDriverName = (driver, fallback = 'Driver Partner') => {
  if (!driver || typeof driver !== 'object') return fallback;
  return driver.fullName || driver.name || driver.user?.name || fallback;
};

const isSameLocalDay = (dateInput, refDate) => {
  if (!dateInput) return false;
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
};

export default function OverviewTab({
  agency,
  user,
  stats,
  drivers = [],
  requests = [],
  vehicles = [],
  bookings = [],
  loading = false,
  error = '',
  onRetry,
  onNavigateTab,
  onOpenRegisterDriver,
  onOpenAddVehicle,
  onOpenProfileKyc
}) {
  const safeDrivers = Array.isArray(drivers) ? drivers.filter(Boolean) : [];
  const safeRequests = Array.isArray(requests) ? requests.filter(Boolean) : [];
  const safeVehicles = Array.isArray(vehicles) ? vehicles.filter(Boolean) : [];
  const safeBookings = Array.isArray(bookings) ? bookings.filter(Boolean) : [];

  const pendingRequests = safeRequests.filter(
    (item) => item.agencyAssociation?.status === 'pending'
  );
  const activeDrivers = safeDrivers.filter((d) => d.isActive !== false && d.approvalStatus === 'approved');
  const activeVehicles = safeVehicles.filter((v) => v.isActive !== false);
  const availableVehicles = safeVehicles.filter((v) => v.isAvailable && v.isActive !== false);

  const bookingCounts = getBookingFilterCounts(safeBookings);
  const completedBookings = safeBookings.filter((b) => b.bookingStatus === 'completed');
  const activeTripsCount = safeBookings.filter((b) => ['accepted', 'in-progress'].includes(b.bookingStatus)).length;
  const cancelledBookingsCount = safeBookings.filter((b) => b.bookingStatus === 'cancelled').length;

  const now = new Date();
  const totalEarnings = completedBookings.reduce(
    (sum, b) => sum + Number(b.finalFare ?? b.estimatedFare ?? 0),
    0
  );
  const todayEarnings = completedBookings
    .filter((b) => isSameLocalDay(b.completedAt || b.updatedAt || b.createdAt, now))
    .reduce((sum, b) => sum + Number(b.finalFare ?? b.estimatedFare ?? 0), 0);

  const ownerDisplay = user?.name || user?.fullName || agency?.ownerName || 'Agency Partner';

  // Agency KYC Document progress (5 docs total)
  const docKeys = ['ownerAadhaar', 'businessRegistration', 'tradeLicense', 'gstCertificate', 'taxId'];
  const uploadedDocs = docKeys.filter((key) => agency?.documents?.[key]?.status && agency?.documents?.[key]?.status !== 'not_uploaded');
  const approvedDocs = docKeys.filter((key) => agency?.documents?.[key]?.status === 'approved');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {error ? (
        <View style={styles.rejectionAlert}>
          <Ionicons name="alert-circle" size={16} color={theme.colors.danger} />
          <Text style={[styles.rejectionText, { flex: 1 }]}>{error}</Text>
          {typeof onRetry === 'function' ? (
            <Pressable onPress={onRetry}>
              <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* 1. WELCOME & VERIFICATION STATUS BANNER (DEEP NAVY) */}
      <View style={styles.welcomeCard}>
        <View style={styles.welcomeHeader}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.welcomeSubtitle}>Agency Portal · {ownerDisplay}</Text>
            <Text style={styles.welcomeTitle} numberOfLines={2}>
              {agency?.agencyName || 'Welcome Partner'}
            </Text>
          </View>
          <StatusBadge
            status={agency?.approvalStatus}
            label={
              agency?.approvalStatus === 'approved'
                ? 'Super Admin Approved'
                : agency?.approvalStatus === 'rejected'
                ? 'Approval Rejected'
                : 'Pending Verification'
            }
          />
        </View>

        <Text style={styles.welcomeDescription}>
          {agency?.approvalStatus === 'approved'
            ? 'Manage your fleet vehicles, driver assignments, and customer transportation bookings.'
            : 'Your agency registration is pending final verification from the Super Admin. You can still set up your fleet and review drivers.'}
        </Text>

        {agency?.rejectionReason ? (
          <View style={styles.rejectionAlert}>
            <Ionicons name="alert-circle" size={16} color={theme.colors.danger} />
            <Text style={styles.rejectionText}>
              Reason: {agency.rejectionReason}
            </Text>
          </View>
        ) : null}

        {/* KYC Progress Widget */}
        <Pressable
          onPress={onOpenProfileKyc}
          style={styles.kycProgressRow}
        >
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
              <Text style={styles.kycProgressLabel}>Agency KYC Documents</Text>
              <Text style={styles.kycProgressCount}>
                {approvedDocs.length} of 5 Verified
              </Text>
            </View>
            <View style={styles.progressBarBg}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${(approvedDocs.length / 5) * 100}%` }
                ]}
              />
            </View>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.primary} />
        </Pressable>
      </View>

      {/* 2. QUICK ACTIONS GRID */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Quick Actions</Text>
      </View>
      <View style={styles.quickActionsGrid}>
        <Pressable
          onPress={() => onNavigateTab('Drivers')}
          style={({ pressed }) => [styles.quickActionBtn, pressed && styles.actionPressed]}
        >
          <View style={[styles.actionIconBubble, { backgroundColor: theme.colors.primaryGlow }]}>
            <Ionicons name="people" size={18} color={theme.colors.primary} />
          </View>
          <Text style={styles.actionBtnText} numberOfLines={1}>Drivers</Text>
        </Pressable>

        <Pressable
          onPress={() => onNavigateTab('Fleet')}
          style={({ pressed }) => [styles.quickActionBtn, pressed && styles.actionPressed]}
        >
          <View style={[styles.actionIconBubble, { backgroundColor: theme.colors.tealGlow }]}>
            <Ionicons name="car-sport" size={18} color={theme.colors.teal} />
          </View>
          <Text style={styles.actionBtnText} numberOfLines={1}>Vehicles</Text>
        </Pressable>

        <Pressable
          onPress={() => onNavigateTab('Bookings')}
          style={({ pressed }) => [styles.quickActionBtn, pressed && styles.actionPressed]}
        >
          <View style={[styles.actionIconBubble, { backgroundColor: theme.colors.greenGlow }]}>
            <Ionicons name="clipboard" size={18} color={theme.colors.green} />
          </View>
          <Text style={styles.actionBtnText} numberOfLines={1}>Bookings</Text>
        </Pressable>

        <Pressable
          onPress={() => onNavigateTab('Earnings')}
          style={({ pressed }) => [styles.quickActionBtn, pressed && styles.actionPressed]}
        >
          <View style={[styles.actionIconBubble, { backgroundColor: theme.colors.primaryGlow }]}>
            <Ionicons name="wallet" size={18} color={theme.colors.primary} />
          </View>
          <Text style={styles.actionBtnText} numberOfLines={1}>Earnings</Text>
        </Pressable>

        <Pressable
          onPress={onOpenProfileKyc}
          style={({ pressed }) => [styles.quickActionBtn, pressed && styles.actionPressed]}
        >
          <View style={[styles.actionIconBubble, { backgroundColor: theme.colors.warningGlow }]}>
            <Ionicons name="shield-checkmark" size={18} color={theme.colors.warning} />
          </View>
          <Text style={styles.actionBtnText} numberOfLines={1}>KYC Docs</Text>
        </Pressable>

        <Pressable
          onPress={() => onNavigateTab('Support')}
          style={({ pressed }) => [styles.quickActionBtn, pressed && styles.actionPressed]}
        >
          <View style={[styles.actionIconBubble, { backgroundColor: theme.colors.accentGlow }]}>
            <Ionicons name="headset" size={18} color={theme.colors.skyBlue} />
          </View>
          <Text style={styles.actionBtnText} numberOfLines={1}>Support</Text>
        </Pressable>
      </View>

      <View style={styles.quickActionsGrid}>
        <Pressable
          onPress={onOpenAddVehicle}
          style={({ pressed }) => [styles.primaryShortcutBtn, pressed && styles.actionPressed]}
        >
          <Ionicons name="add-circle" size={18} color="#FFFFFF" />
          <Text style={styles.primaryShortcutText}>Add Vehicle</Text>
        </Pressable>
        <Pressable
          onPress={onOpenRegisterDriver}
          style={({ pressed }) => [styles.secondaryShortcutBtn, pressed && styles.actionPressed]}
        >
          <Ionicons name="person-add" size={17} color={theme.colors.primary} />
          <Text style={styles.secondaryShortcutText}>Register Driver</Text>
        </Pressable>
      </View>

      {/* 3. EARNINGS & PERFORMANCE METRICS */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Earnings & Fleet Overview</Text>
      </View>
      <View style={styles.statsGrid}>
        <StatCard
          title="Today's Earnings"
          value={`₹${todayEarnings.toLocaleString('en-IN')}`}
          subtitle="Completed trips today"
          icon="today"
          iconColor={theme.colors.primary}
          onPress={() => onNavigateTab('Earnings')}
        />
        <StatCard
          title="Total Earnings"
          value={`₹${totalEarnings.toLocaleString('en-IN')}`}
          subtitle={`${completedBookings.length} settled trips`}
          icon="wallet"
          iconColor={theme.colors.green}
          onPress={() => onNavigateTab('Earnings')}
        />
      </View>

      <View style={styles.statsGrid}>
        <StatCard
          title="Active Drivers"
          value={stats?.superAdminApprovedAndEligible ?? activeDrivers.length}
          subtitle={`${stats?.total ?? safeDrivers.length} total drivers`}
          icon="people"
          iconColor={theme.colors.primary}
          badgeText={pendingRequests.length > 0 ? `${pendingRequests.length} Req` : null}
          badgeColor={theme.colors.warning}
          onPress={() => onNavigateTab('Drivers')}
        />
        <StatCard
          title="Total Vehicles"
          value={safeVehicles.length}
          subtitle={`${availableVehicles.length} available · ${activeVehicles.length} active`}
          icon="car-sport"
          iconColor={theme.colors.teal}
          onPress={() => onNavigateTab('Fleet')}
        />
      </View>

      {/* 4. BOOKING PIPELINE */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Booking Management</Text>
      </View>
      <View style={styles.statsGrid}>
        <StatCard
          title="Pending Requests"
          value={bookingCounts.unassigned + bookingCounts.awaiting}
          subtitle={`${bookingCounts.unassigned} unassigned · ${bookingCounts.awaiting} awaiting`}
          icon="alert-circle"
          iconColor={theme.colors.warning}
          badgeText={bookingCounts.unassigned > 0 ? 'Action Needed' : null}
          badgeColor={theme.colors.warning}
          onPress={() => onNavigateTab('Bookings')}
        />
        <StatCard
          title="Completed Trips"
          value={bookingCounts.completed}
          subtitle={`${activeTripsCount} active · ${cancelledBookingsCount} cancelled`}
          icon="checkmark-done"
          iconColor={theme.colors.green}
          onPress={() => onNavigateTab('Bookings')}
        />
      </View>

      {/* 5. RECENT BOOKINGS PREVIEW */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Bookings</Text>
        {safeBookings.length > 0 ? (
          <Pressable onPress={() => onNavigateTab('Bookings')}>
            <Text style={styles.seeAllText}>View All ({safeBookings.length})</Text>
          </Pressable>
        ) : null}
      </View>

      {loading && safeBookings.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="sync-outline" size={28} color={theme.colors.primary} />
          <Text style={styles.emptyTitle}>Loading Agency Data...</Text>
        </View>
      ) : safeBookings.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="cube-outline" size={32} color={theme.colors.muted} />
          <Text style={styles.emptyTitle}>No Bookings Yet</Text>
          <Text style={styles.emptySubtitle}>Customer bookings assigned to your agency will show up here.</Text>
        </View>
      ) : (
        safeBookings.slice(0, 3).map((booking) => {
          const hasDriver = Boolean(booking.driver);
          const isPending = !hasDriver && ['unassigned', 'rejected', undefined, null].includes(booking.assignmentStatus) && booking.bookingStatus === 'pending';
          return (
            <View key={booking._id} style={styles.recentBookingCard}>
              <View style={styles.bookingCardHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.bookingId}>
                    #{booking.bookingId || String(booking._id || '').slice(-6).toUpperCase()}
                  </Text>
                  <Text style={styles.bookingType} numberOfLines={1}>
                    {booking.vehicleType || 'Vehicle'} · {booking.goods || 'Transport'}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', flexShrink: 0 }}>
                  <Text style={styles.bookingFare}>
                    ₹{booking.finalFare || booking.estimatedFare || 0}
                  </Text>
                  <StatusBadge
                    status={booking.assignmentStatus || booking.bookingStatus}
                    size="sm"
                  />
                </View>
              </View>

              <View style={styles.routeContainer}>
                <View style={styles.routeRow}>
                  <View style={[styles.routeDot, { backgroundColor: theme.colors.green }]} />
                  <Text style={styles.routeText} numberOfLines={1}>
                    {booking.pickup?.address || 'Pickup address'}
                  </Text>
                </View>
                <View style={styles.routeRow}>
                  <View style={[styles.routeDot, { backgroundColor: theme.colors.accent }]} />
                  <Text style={styles.routeText} numberOfLines={1}>
                    {booking.drop?.address || 'Drop address'}
                  </Text>
                </View>
              </View>

              {isPending ? (
                <Pressable
                  onPress={() => onNavigateTab('Bookings')}
                  style={styles.assignShortcutBtn}
                >
                  <Text style={styles.assignShortcutText}>Assign Driver & Vehicle &rarr;</Text>
                </Pressable>
              ) : (
                <Text style={styles.assignedDriverNote}>
                  Assigned: {getSafeDriverName(booking.driver, 'Driver Partner')} ({booking.vehicle?.vehicleNumber || booking.vehicleModel || 'Vehicle'})
                </Text>
              )}
            </View>
          );
        })
      )}

      {/* 6. APPROVAL BOUNDARIES NOTICE */}
      <View style={styles.noticeCard}>
        <View style={styles.noticeHeader}>
          <Ionicons name="shield-checkmark" size={18} color={theme.colors.primary} />
          <Text style={styles.noticeTitle}>Agency Workflow Boundary</Text>
        </View>
        <Text style={styles.noticeText}>
          &bull; Agency acceptance confirms driver association with your agency. Super Admin independently approves driver Aadhaar, Driving Licence, and platform dispatch.
        </Text>
        <Text style={styles.noticeText}>
          &bull; When you assign a trip to a driver, the assignment remains pending until the driver accepts it on their Driver App.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0
  },
  contentContainer: {
    flexGrow: 1,
    padding: theme.spacing.md,
    paddingBottom: 120,
    gap: 16
  },
  welcomeCard: {
    backgroundColor: theme.colors.navy || '#0B192C',
    borderColor: '#1E293B',
    borderWidth: 1,
    borderRadius: theme.borderRadius.xl,
    padding: 18,
    gap: 12
  },
  welcomeHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10
  },
  welcomeSubtitle: {
    color: '#7DD3FC',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase'
  },
  welcomeTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.3,
    marginTop: 2
  },
  welcomeDescription: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 19
  },
  rejectionAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.dangerGlow,
    borderColor: 'rgba(220, 38, 38, 0.3)',
    borderWidth: 1,
    padding: 10,
    borderRadius: theme.borderRadius.md
  },
  rejectionText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '600',
    flex: 1
  },
  kycProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    padding: 12,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 10,
    marginTop: 2
  },
  kycProgressLabel: {
    color: theme.colors.ink,
    fontSize: 12,
    fontWeight: '700'
  },
  kycProgressCount: {
    color: theme.colors.primary,
    fontSize: 11,
    fontWeight: '700'
  },
  progressBarBg: {
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.cardHover,
    overflow: 'hidden'
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: 3
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4
  },
  sectionTitle: {
    color: theme.colors.ink,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2
  },
  seeAllText: {
    color: theme.colors.primary,
    fontSize: 12,
    fontWeight: '700'
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  primaryShortcutBtn: {
    flex: 1,
    minWidth: 130,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    paddingVertical: 12,
    paddingHorizontal: 14
  },
  primaryShortcutText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700'
  },
  secondaryShortcutBtn: {
    flex: 1,
    minWidth: 130,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.primary,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    paddingVertical: 12,
    paddingHorizontal: 14
  },
  secondaryShortcutText: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: '700'
  },
  quickActionBtn: {
    flexGrow: 1,
    flexBasis: '29%',
    minWidth: 92,
    backgroundColor: theme.colors.card,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  },
  actionPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }]
  },
  actionIconBubble: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  actionBtnText: {
    color: theme.colors.ink,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center'
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10
  },
  emptyCard: {
    backgroundColor: theme.colors.card,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  emptyTitle: {
    color: theme.colors.ink,
    fontSize: 14,
    fontWeight: '800'
  },
  emptySubtitle: {
    color: theme.colors.muted,
    fontSize: 12,
    textAlign: 'center'
  },
  recentBookingCard: {
    backgroundColor: theme.colors.card,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: 14,
    gap: 10
  },
  bookingCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start'
  },
  bookingId: {
    color: theme.colors.teal,
    fontSize: 13,
    fontWeight: '800'
  },
  bookingType: {
    color: theme.colors.muted,
    fontSize: 12,
    marginTop: 2
  },
  bookingFare: {
    color: theme.colors.accent,
    fontSize: 16,
    fontWeight: '800'
  },
  routeContainer: {
    gap: 6,
    paddingVertical: 2
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  routeDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5
  },
  routeText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    flex: 1
  },
  assignShortcutBtn: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.primary,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4
  },
  assignShortcutText: {
    color: theme.colors.primary,
    fontSize: 12,
    fontWeight: '800'
  },
  assignedDriverNote: {
    color: theme.colors.muted,
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 2
  },
  noticeCard: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: 14,
    gap: 8
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  noticeTitle: {
    color: theme.colors.ink,
    fontSize: 13,
    fontWeight: '800'
  },
  noticeText: {
    color: theme.colors.muted,
    fontSize: 11,
    lineHeight: 16
  }
});
