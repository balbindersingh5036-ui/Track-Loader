import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  View,
  Dimensions,
  Platform,
  Image,
  StyleSheet,
  Modal,
  Linking
} from 'react-native';
import {
  SafeAreaProvider,
  SafeAreaView,
  initialWindowMetrics,
  useSafeAreaInsets
} from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import api, { setAuthenticationExpiredHandler } from './src/services/api';
import authService from './src/services/authService';
import agencyService from './src/services/agencyService';
import bookingService from './src/services/bookingService';
import driverService from './src/services/driverService';
import earningsService from './src/services/earningsService';
import notificationService from './src/services/notificationService';
import { connectSocket, disconnectSocket, joinBookingRoom, leaveBookingRoom, subscribeToSocketEvents } from './src/services/socketService';
import { getToken, removeToken, saveToken } from './src/utils/authStorage';
import { getDriverBookingEligibility } from './src/utils/driverBookingEligibility.mjs';
import { canShowNavigateRoute, openGoogleMapsRoute } from './src/utils/navigationHelper.mjs';
import LoadBalbinLogo from './src/components/LoadBalbinLogo';
import SplashScreen from './src/screens/splash/SplashScreen';
import BannerCarousel from './src/components/BannerCarousel';
import RegisterScreen from './src/screens/auth/RegisterScreen';
import AgencyRegistrationScreen from './src/screens/auth/AgencyRegistrationScreen';
import AgencyOwnerDashboard from './src/screens/agency/AgencyOwnerDashboard';
import DriverKycSection from './src/components/DriverKycSection';
import DriverProfileAvatar from './src/components/DriverProfileAvatar';
import { resolveDriverDisplayName, getDriverInitials } from './src/utils/driverProfileHelper.mjs';
import { validateLoginIdentifier, buildLoginPayload } from './src/utils/authValidation';
import { LanguageProvider, useLanguage } from './src/store/LanguageContext';
import { ThemeProvider, useAppTheme } from './src/store/ThemeContext';
import LanguageThemeCard from './src/components/LanguageThemeCard';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

const { width } = Dimensions.get('window');

const tabs = [
  { id: 'Home', icon: 'home-outline', activeIcon: 'home', label: 'Home', family: 'Ionicons' },
  { id: 'Trips', icon: 'truck-outline', activeIcon: 'truck', label: 'Trips', family: 'MaterialCommunityIcons' },
  { id: 'Earnings', icon: 'wallet-outline', activeIcon: 'wallet', label: 'Earnings', family: 'Ionicons' },
  { id: 'Profile', icon: 'account-outline', activeIcon: 'account', label: 'Profile', family: 'MaterialCommunityIcons' }
];

const colors = {
  ink: '#0F172A',
  muted: '#64748B',
  teal: '#0284C7',
  green: '#16A34A',
  border: '#E2E8F0',
  bg: '#F8FAFC',
  danger: '#DC2626',
  primary: '#0D47A1',
  skyBlue: '#0EA5E9',
  primarySoft: '#EFF6FF',
  primaryBorder: '#BFDBFE',
  accent: '#0D47A1',
  surface: '#FFFFFF',
  card: '#FFFFFF',
  card2: '#F1F5F9',
  orange: '#D97706',
  warning: '#D97706'
};

const messageFor = (error) => {
  if (!error?.response) return 'Unable to connect to the service. Check your network and try again.';
  return error.response.data?.message || error.message || 'The request could not be completed.';
};

const formatPickupDate = (dateVal) => {
  if (!dateVal) return null;
  if (typeof dateVal === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateVal)) {
    const [y, m, d] = dateVal.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  const d = new Date(dateVal);
  return isNaN(d.getTime()) ? null : d.toLocaleDateString();
};

const vehicleDocumentStatusLabel = (status) => ({
  not_uploaded: 'Upload Required',
  pending: 'Pending Super Admin Verification',
  approved: 'Verified',
  rejected: 'Rejected'
}[status] || 'Upload Required');

const isPassengerTripBooking = (booking) =>
  Boolean(
    booking &&
      (['EV_PASSENGER', 'TAXI'].includes(booking.serviceCategory) ||
        [
          'sedan',
          'hatchback',
          'suv',
          'electric-rickshaw',
          'electric-passenger-three-wheeler',
          'other-electric-passenger'
        ].includes(booking.vehicleType))
  );

const formatElapsedDuration = (totalSeconds) => {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
};

function ActionButton({ label, onPress, secondary = false, disabled = false, danger = false, style, textStyle }) {
  const bgColor = danger ? colors.danger : (secondary ? colors.surface : colors.primary);
  const borderColor = danger ? colors.danger : (secondary ? colors.border : colors.primary);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [{
        backgroundColor: bgColor,
        borderColor: borderColor,
        borderWidth: 1,
        paddingVertical: 13,
        paddingHorizontal: 16,
        borderRadius: 12,
        opacity: disabled ? 0.55 : (pressed ? 0.9 : 1),
        transform: [{ scale: pressed && !disabled ? 0.985 : 1 }],
        alignItems: 'center',
        justifyContent: 'center'
      }, style]}
    >
      <Text style={[{ color: secondary ? colors.ink : '#FFFFFF', fontWeight: '700', fontSize: 14 }, textStyle]}>{label}</Text>
    </Pressable>
  );
}

function Login({ onLogin, onRetry, onRegister, onAgencyRegister, initialError, initialNotice }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [accountRole, setAccountRole] = useState('driver');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError || '');

  const submit = async () => {
    if (loading) return;
    const validation = validateLoginIdentifier(identifier);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const payload = buildLoginPayload(identifier, password, { role: accountRole });
      await onLogin(payload);
    } catch (loginError) {
      setError(messageFor(loginError));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24 }} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.bg} />
      <View style={{ backgroundColor: colors.surface, padding: 24, borderRadius: 16, gap: 16, borderColor: colors.border, borderWidth: 1 }}>
        <LoadBalbinLogo width={180} height={50} style={{ alignSelf: 'center', marginBottom: 16 }} />
        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.ink }}>Sign in</Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>Choose your account type. Access is determined by your authenticated account role.</Text>
        {initialNotice ? <Text accessibilityRole="status" style={{ color: colors.green, fontSize: 13 }}>{initialNotice}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[
            { value: 'driver', label: 'Driver' },
            { value: 'agency', label: 'Agency Owner' }
          ].map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              onPress={() => setAccountRole(option.value)}
              style={{ flex: 1, padding: 11, borderRadius: 9, alignItems: 'center', backgroundColor: accountRole === option.value ? colors.primary : colors.card, borderWidth: 1, borderColor: accountRole === option.value ? colors.primary : colors.border }}
            >
              <Text style={{ color: colors.ink, fontWeight: '800' }}>{option.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={{ gap: 6 }}>
          <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 13 }}>Mobile Number / Email Address</Text>
          <View style={{ position: 'relative', justifyContent: 'center' }}>
            <View style={{ position: 'absolute', left: 14, zIndex: 1 }}>
              <Ionicons
                name={identifier.includes('@') ? 'mail-outline' : 'call-outline'}
                size={18}
                color={colors.muted}
              />
            </View>
            <TextInput
              accessibilityLabel="Mobile Number / Email Address"
              value={identifier}
              onChangeText={(val) => { setIdentifier(val); setError(''); }}
              placeholder="Enter mobile number or email address"
              placeholderTextColor={colors.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={[inputStyle, { paddingLeft: 42 }]}
            />
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 13 }}>Password</Text>
          <View style={{ position: 'relative', justifyContent: 'center' }}>
            <View style={{ position: 'absolute', left: 14, zIndex: 1 }}>
              <Ionicons name="lock-closed-outline" size={18} color={colors.muted} />
            </View>
            <TextInput
              accessibilityLabel="Password"
              value={password}
              onChangeText={(val) => { setPassword(val); setError(''); }}
              placeholder="Password"
              placeholderTextColor={colors.muted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              style={[inputStyle, { paddingLeft: 42, paddingRight: 48 }]}
            />
            <Pressable
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              onPress={() => setShowPassword(!showPassword)}
              style={{ position: 'absolute', right: 14, height: 40, justifyContent: 'center' }}
            >
              <Ionicons name={showPassword ? 'eye-off' : 'eye'} size={20} color={colors.muted} />
            </Pressable>
          </View>
        </View>

        {error ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 13 }}>{error}</Text> : null}

        <ActionButton
          label={loading ? 'Signing in…' : 'Sign in'}
          onPress={submit}
          disabled={loading || !identifier.trim() || !password}
          style={{ backgroundColor: colors.primary, borderColor: colors.primary }}
        />
        <Pressable accessibilityRole="button" onPress={onRegister} style={{ padding: 6, alignItems: 'center' }}>
          <Text style={{ color: colors.primary, fontWeight: '700' }}>Register as a driver</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onAgencyRegister} style={{ padding: 6, alignItems: 'center' }}>
          <Text style={{ color: colors.primary, fontWeight: '700' }}>Register as an Agency Owner</Text>
        </Pressable>

        {initialError && onRetry ? (
          <ActionButton label="Retry previous session" secondary onPress={onRetry} disabled={loading} />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const inputStyle = {
  borderColor: colors.border,
  borderWidth: 1,
  borderRadius: 10,
  padding: 14,
  color: colors.ink,
  backgroundColor: colors.card,
  fontSize: 16
};

function DriverAppContent() {
  const insets = useSafeAreaInsets();
  const { colors: themeColors, statusBarStyle } = useAppTheme();
  const { t } = useLanguage();
  const [user, setUser] = useState(null);
  const [showDriverRegistration, setShowDriverRegistration] = useState(false);
  const [showAgencyRegistration, setShowAgencyRegistration] = useState(false);
  const [registrationNotice, setRegistrationNotice] = useState('');
  const [token, setToken] = useState(null);
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState('Home');
  const [driver, setDriver] = useState(null);
  const [profile, setProfile] = useState(null);
  const [agencyProfile, setAgencyProfile] = useState(null);
  const [bookingEligibility, setBookingEligibility] = useState(null);
  const [requests, setRequests] = useState([]);
  const [trips, setTrips] = useState([]);
  const [earnings, setEarnings] = useState([]);
  const [earningsSummary, setEarningsSummary] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [documentReplacementConfirmation, setDocumentReplacementConfirmation] = useState(null);
  const [documentUploadProgress, setDocumentUploadProgress] = useState(0);
  const [documentUploadLoading, setDocumentUploadLoading] = useState(false);
  const [documentUploadError, setDocumentUploadError] = useState('');
  const [profilePhotoModalOpen, setProfilePhotoModalOpen] = useState(false);
  const [profilePhotoAsset, setProfilePhotoAsset] = useState(null);
  const [profilePhotoError, setProfilePhotoError] = useState('');
  const [profilePhotoUploading, setProfilePhotoUploading] = useState(false);
  const [profilePhotoProgress, setProfilePhotoProgress] = useState(0);
  const [changeAgencyModalOpen, setChangeAgencyModalOpen] = useState(false);
  const [agenciesList, setAgenciesList] = useState([]);
  const [agenciesLoading, setAgenciesLoading] = useState(false);
  const [changeAgencySubmitting, setChangeAgencySubmitting] = useState(false);
  const [changeAgencyError, setChangeAgencyError] = useState('');
  const [selectedTripDetails, setSelectedTripDetails] = useState(null);
  const [navigationError, setNavigationError] = useState('');
  const [navigationLoading, setNavigationLoading] = useState(false);
  const [completionWaitingMinutes, setCompletionWaitingMinutes] = useState('');
  const [completionWaitingReason, setCompletionWaitingReason] = useState('');
  const [completionActualDistanceKm, setCompletionActualDistanceKm] = useState('');
  const [completionExtraDistanceReason, setCompletionExtraDistanceReason] = useState('');
  const [tripFilter, setTripFilter] = useState('all');
  const [reviewsModalOpen, setReviewsModalOpen] = useState(false);
  const [driverRatingsData, setDriverRatingsData] = useState(null);
  const [ratingsLoading, setRatingsLoading] = useState(false);
  const [otpModalBooking, setOtpModalBooking] = useState(null);
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [otpError, setOtpError] = useState('');
  const [tripNowMs, setTripNowMs] = useState(Date.now());
  const otpInputRefs = useRef([]);

  useEffect(() => {
    const activeStartedTrip = trips.find((t) => t.bookingStatus === 'in-progress' && t.startedAt && !t.tripCompletedAt);
    if (!activeStartedTrip) return;
    setTripNowMs(Date.now());
    const interval = setInterval(() => {
      setTripNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [trips]);

  const fetchRatings = useCallback(async () => {
    setRatingsLoading(true);
    try {
      const res = await driverService.getRatings();
      setDriverRatingsData(res.data?.data || null);
    } catch (err) {
      // quiet fallback
    } finally {
      setRatingsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    disconnectSocket();
    await removeToken();
    setToken(null);
    setUser(null);
    setDriver(null);
    setProfile(null);
    setAgencyProfile(null);
    setBookingEligibility(null);
    setRequests([]);
    setTrips([]);
    setEarnings([]);
    setEarningsSummary(null);
    setNotifications([]);
    setUnreadCount(0);
    setError('');
    setNotice('');
    setActiveTab('Home');
  }, []);

  const establish = useCallback(async (newToken) => {
    await saveToken(newToken);
    const response = await authService.getMe();
    const currentUser = response.data?.data?.user;
    if (currentUser?.role === 'driver') {
      const profileResponse = await driverService.getProfile();
      const currentDriver = profileResponse.data?.data?.driver;
      if (!currentDriver?._id) throw new Error('The authenticated Driver profile was not returned by the service.');
      setDriver(currentDriver);
      setProfile(currentDriver);
      setBookingEligibility(getDriverBookingEligibility(currentDriver, currentDriver?.vehicles || []));
      setAgencyProfile(null);
      setActiveTab('Home');
    } else if (currentUser?.role === 'agency') {
      const agencyResponse = await agencyService.getMyAgency();
      const currentAgency = agencyResponse.data?.data?.agency;
      if (!currentAgency?._id) throw new Error('The authenticated Agency profile was not returned by the service.');
      setAgencyProfile(currentAgency);
      setDriver(null);
      setProfile(null);
      setActiveTab('Overview');
    } else {
      await removeToken();
      throw new Error('This mobile app supports Driver and Agency Owner accounts only. Use the Super Admin Web Admin Panel for admin accounts.');
    }
    setToken(newToken);
    setUser(currentUser);
    setError('');
  }, []);

  const restoreSession = useCallback(async () => {
    setReady(false);
    setError('');
    try {
      const storedToken = await getToken();
      if (storedToken) await establish(storedToken);
    } catch (restoreError) {
      if (restoreError?.response?.status === 401) await removeToken();
      else setError(messageFor(restoreError));
    } finally {
      setReady(true);
    }
  }, [establish]);

  useEffect(() => {
    setAuthenticationExpiredHandler(() => {
      disconnectSocket();
      setToken(null);
      setUser(null);
      setDriver(null);
      setProfile(null);
      setAgencyProfile(null);
      setError('Your session expired. Please sign in again.');
    });
    restoreSession();
    return () => setAuthenticationExpiredHandler(undefined);
  }, [restoreSession]);

  const signIn = async (credentials) => {
    const response = await authService.login(credentials);
    const newToken = response.data?.data?.token;
    if (!newToken) throw new Error('The sign-in response did not include a session token.');
    await establish(newToken);
  };

  const fetchUnreadNotificationsCount = useCallback(async () => {
    try {
      const countRes = await notificationService.getUnreadCount();
      if (typeof countRes.data?.data?.count === 'number') {
        setUnreadCount(countRes.data.data.count);
      }
    } catch (e) {
      // Non-blocking
    }
  }, []);

  const loadData = useCallback(async () => {
    if (!user || user.role !== 'driver') return;
    setLoading(true);
    setError('');
    try {
      fetchUnreadNotificationsCount();

      if (activeTab === 'Home' || activeTab === 'Requests') {
        setRequests([]);
        setBookingEligibility(null);
        const driverResponse = await driverService.getProfile();
        const freshDriver = driverResponse.data?.data?.driver || null;
        const eligibility = getDriverBookingEligibility(freshDriver, freshDriver?.vehicles || []);
        setDriver(freshDriver);
        setBookingEligibility(eligibility);
        setProfile((current) => current && freshDriver
          ? { ...current, ...freshDriver }
          : (freshDriver || current));

        if (activeTab === 'Home') {
          const [summaryResponse, tripsResponse] = await Promise.all([
            earningsService.getSummary().catch(() => ({ data: { data: null } })),
            bookingService.getMyBookings({ page: 1, limit: 10 }).catch(() => ({ data: { data: { bookings: [] } } }))
          ]);
          setEarningsSummary(summaryResponse.data?.data || null);
          setTrips(tripsResponse.data?.data?.bookings || []);
        }

        if (!eligibility.eligible) return;

        const reqResponse = await bookingService.getRequests({
          page: 1,
          limit: activeTab === 'Home' ? 10 : 30
        });
        const incomingBookings = reqResponse.data?.data?.bookings || reqResponse.data?.bookings || [];
        setRequests(Array.isArray(incomingBookings) ? incomingBookings : []);
      } else if (activeTab === 'Trips') {
        const response = await bookingService.getMyBookings({ page: 1, limit: 30 });
        setTrips(response.data?.data?.bookings || []);
      } else if (activeTab === 'Earnings') {
        const [summary, list] = await Promise.all([
          earningsService.getSummary().catch(() => ({ data: { data: null } })),
          earningsService.getEarnings({ page: 1, limit: 30 }).catch(() => ({ data: { data: { earnings: [] } } }))
        ]);
        setEarningsSummary(summary.data?.data || null);
        setEarnings(list.data?.data?.earnings || []);
      } else if (activeTab === 'Profile') {
        const driverResponse = await driverService.getProfile();
        const driverProfile = driverResponse.data?.data?.driver || null;
        setDriver(driverProfile);
        setBookingEligibility(getDriverBookingEligibility(driverProfile, driverProfile?.vehicles || []));
        setProfile(driverProfile);
        fetchRatings();
      }
    } catch (loadError) {
      setError(messageFor(loadError));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeTab, refreshKey, user, fetchUnreadNotificationsCount, fetchRatings]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    if (!token) {
      disconnectSocket();
      return undefined;
    }
    let unsubscribe = () => { };
    try {
      const activeSocket = connectSocket(token, user?.role);
      if (!activeSocket) {
        setError('Realtime connection is unavailable. Booking details remain available; pull to refresh for updates.');
      }
    } catch (socketError) {
      setError('Realtime connection is unavailable. Booking details will remain available; pull to refresh for updates.');
      console.error('Socket initialization failed:', socketError);
    }
    unsubscribe = subscribeToSocketEvents((event, payload) => {
      if (event === 'socket:error') setError('Realtime connection is unavailable. Booking details remain available; pull to refresh for updates.');
      if (payload?.bookingId || event === 'notification:new') {
        setRefreshKey((key) => key + 1);
        fetchUnreadNotificationsCount();
      }
    });
    return () => {
      unsubscribe();
      disconnectSocket();
    };
  }, [token, user?.role, fetchUnreadNotificationsCount]);

  useEffect(() => {
    if (activeTab !== 'Trips' || !trips.length) return;
    const activeBookingIds = trips
      .filter((booking) => booking.bookingStatus === 'accepted' || booking.bookingStatus === 'in-progress')
      .map((booking) => booking._id)
      .filter(Boolean);
    activeBookingIds.forEach((bookingId) => joinBookingRoom(bookingId));
    return () => activeBookingIds.forEach((bookingId) => leaveBookingRoom(bookingId));
  }, [activeTab, trips]);

  const driverNameDisplay = resolveDriverDisplayName({
    driver,
    profile,
    user,
    fallback: t('driver.roleSubtitle')
  });
  const driverInitials = getDriverInitials(driverNameDisplay, 'DP');

  useEffect(() => {
    if (typeof __DEV__ !== 'undefined' && __DEV__ && user?.role === 'driver') {
      const nameSource = profile?.fullName
        ? 'profile.fullName'
        : driver?.fullName
        ? 'driver.fullName'
        : profile?.user?.name
        ? 'profile.user.name'
        : driver?.user?.name
        ? 'driver.user.name'
        : user?.name
        ? 'user.name'
        : 'fallback';
      console.debug('[DriverHeaderDebug]', {
        driverLoaded: Boolean(driver?._id),
        profileLoaded: Boolean(profile?._id),
        nameSource,
        isDisplayNameEmpty: !driverNameDisplay || !driverNameDisplay.trim()
      });
    }
  }, [driver, profile, user, driverNameDisplay]);

  const runAction = async (action, booking, actionData = {}) => {
    if (actionLoadingId) return false;
    if (action === 'start' && isPassengerTripBooking(booking) && !actionData?.otp) {
      setOtpError('');
      setOtpDigits(['', '', '', '', '', '']);
      setOtpModalBooking(booking);
      return false;
    }
    if (action === 'complete') {
      const rawDist = actionData?.actualDistanceKm;
      const hasValidDistance =
        rawDist !== undefined &&
        rawDist !== null &&
        String(rawDist).trim() !== '' &&
        Number.isFinite(Number(rawDist)) &&
        Number(rawDist) >= 0;
      if (!hasValidDistance) {
        const recordedActual = booking?.postTripAdjustments?.actualDistanceKm;
        if (recordedActual !== undefined && recordedActual !== null && Number.isFinite(Number(recordedActual)) && Number(recordedActual) >= 0) {
          setCompletionActualDistanceKm(String(recordedActual));
        } else {
          setCompletionActualDistanceKm('');
        }
        setError('');
        setSelectedTripDetails(booking);
        return false;
      }
    }
    setError('');
    setNotice('');
    setActionLoadingId(booking._id);
    try {
      const id = booking._id;
      if (action === 'accept') await bookingService.acceptBooking(id);
      if (action === 'reject') await bookingService.rejectBooking(id, 'Driver declined the request.');
      if (action === 'start') {
        await bookingService.startTrip(id, actionData?.otp ? { otp: actionData.otp } : undefined);
      }
      if (action === 'complete') await bookingService.completeTrip(id, actionData);
      if (['pickup_arrived', 'loaded', 'destination_arrived', 'unloaded'].includes(action)) {
        await bookingService.updateTripStage(id, action);
      }
      if (action === 'collect-cash') await bookingService.confirmCashCollection(id, 'Cash collected by driver');
      if (action === 'accept') joinBookingRoom(id);
      const actionMessages = {
        start: 'trip started',
        complete: 'completed',
        'collect-cash': 'cash collection confirmed',
        pickup_arrived: 'pickup arrival confirmed',
        loaded: 'loading confirmed',
        destination_arrived: 'destination arrival confirmed',
        unloaded: 'delivery confirmed'
      };
      setNotice(`Booking ${actionMessages[action] || `${action}ed`}.`);
      setRefreshKey((key) => key + 1);
      return true;
    } catch (actionError) {
      setError(messageFor(actionError));
      return false;
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleOtpDigitChange = (index, rawText) => {
    const digitsOnly = String(rawText || '').replace(/\D/g, '');
    if (otpError) setOtpError('');

    if (digitsOnly.length > 1) {
      const pasted = digitsOnly.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      for (let i = 0; i < pasted.length; i += 1) {
        next[i] = pasted[i];
      }
      setOtpDigits(next);
      const focusIdx = Math.min(pasted.length, 5);
      otpInputRefs.current[focusIdx]?.focus?.();
      return;
    }

    const next = [...otpDigits];
    next[index] = digitsOnly;
    setOtpDigits(next);
    if (digitsOnly && index < 5) {
      otpInputRefs.current[index + 1]?.focus?.();
    }
  };

  const handleOtpKeyPress = (index, key) => {
    if (key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus?.();
    }
  };

  const handleVerifyStartOtp = async () => {
    if (!otpModalBooking || actionLoadingId) return;
    const code = otpDigits.join('');
    if (!/^\d{6}$/.test(code)) {
      setOtpError('Please enter the 6-digit OTP shared by the customer.');
      return;
    }
    setOtpError('');
    setError('');
    setNotice('');
    setActionLoadingId(otpModalBooking._id);
    try {
      await bookingService.startTrip(otpModalBooking._id, { otp: code });
      setOtpModalBooking(null);
      setSelectedTripDetails(null);
      setOtpDigits(['', '', '', '', '', '']);
      setNotice('OTP verified. Trip started.');
      setRefreshKey((key) => key + 1);
    } catch (verifyError) {
      setOtpError(messageFor(verifyError));
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleNavigateRoute = async (booking) => {
    if (navigationLoading) return;
    setNavigationError('');
    setNavigationLoading(true);
    try {
      const result = await openGoogleMapsRoute(booking, {
        locationApi: Location,
        linking: Linking,
        platformOS: Platform.OS,
        openBrowserUrl: async (url) => {
          if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.open === 'function') {
            window.open(url, '_blank', 'noopener,noreferrer');
            return;
          }
          await Linking.openURL(url);
        }
      });
      if (!result.ok) {
        const msg = result.error || 'Unable to open Google Maps navigation.';
        setNavigationError(msg);
        setError(msg);
      }
    } finally {
      setNavigationLoading(false);
    }
  };

  const toggleOnline = async () => {
    if (onlineLoading) return;
    setError('');
    setNotice('');
    const nextState = !driver?.isOnline;
    setOnlineLoading(true);
    try {
      const response = await driverService.updateStatus(nextState);
      const nextOnline = Boolean(response.data?.data?.isOnline);
      setDriver((current) => (current ? { ...current, isOnline: nextOnline } : current));
      setNotice(`You are now ${nextOnline ? 'Online' : 'Offline'}.`);
      try {
        const profileRes = await driverService.getProfile();
        const freshDriver = profileRes.data?.data?.driver || null;
        if (freshDriver) {
          setDriver(freshDriver);
          setProfile(freshDriver);
          setBookingEligibility(getDriverBookingEligibility(freshDriver, freshDriver?.vehicles || []));
        }
      } catch {
        // Non-blocking profile sync after status change
      }
    } catch (statusError) {
      setError(messageFor(statusError));
      try {
        const profileRes = await driverService.getProfile();
        const freshDriver = profileRes.data?.data?.driver || null;
        if (freshDriver) {
          setDriver(freshDriver);
          setProfile(freshDriver);
          setBookingEligibility(getDriverBookingEligibility(freshDriver, freshDriver?.vehicles || []));
        }
      } catch {
        // Preserve the original statusError message
      }
    } finally {
      setOnlineLoading(false);
    }
  };

  const openNotifications = async () => {
    setShowNotificationsModal(true);
    try {
      const res = await notificationService.getNotifications({ page: 1, limit: 30 });
      setNotifications(res.data?.data?.notifications || []);
      await notificationService.markAllAsRead();
      setUnreadCount(0);
    } catch (err) {
      // Non-blocking
    }
  };

  const refresh = () => {
    setRefreshing(true);
    setRefreshKey((key) => key + 1);
  };

  const openChangeAgencyModal = async () => {
    setChangeAgencyModalOpen(true);
    setAgenciesLoading(true);
    setChangeAgencyError('');
    try {
      const res = await authService.getVerifiedAgencies();
      setAgenciesList(res.data?.data?.agencies || []);
    } catch (e) {
      setChangeAgencyError('Could not load available agencies.');
    } finally {
      setAgenciesLoading(false);
    }
  };

  const submitChangeAgency = async (newAgencyId) => {
    setChangeAgencySubmitting(true);
    setChangeAgencyError('');
    try {
      await driverService.requestAgencyAssociation(newAgencyId);
      setChangeAgencyModalOpen(false);
      setNotice(newAgencyId ? 'Agency association requested. Awaiting agency review.' : 'Switched to Independent Driver.');
      setRefreshKey((k) => k + 1);
    } catch (e) {
      setChangeAgencyError(messageFor(e));
    } finally {
      setChangeAgencySubmitting(false);
    }
  };

  const chooseDocument = async (document) => {
    setError('');
    setDocumentUploadError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
        copyToCacheDirectory: true,
        multiple: false
      });
      if (result.canceled) return;
      const file = result.assets?.[0];
      if (!file) {
        setError('The file picker did not return a document. Please try again.');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError('The selected file is larger than the 5 MB limit.');
        return;
      }
      const extension = file.name?.split('.').pop()?.toLowerCase();
      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
      const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];
      const pickerMimeType = file.mimeType?.toLowerCase() === 'image/jpg'
        ? 'image/jpeg'
        : file.mimeType?.toLowerCase();
      if (
        (pickerMimeType && !allowedTypes.includes(pickerMimeType)) ||
        (extension && !allowedExtensions.includes(extension))
      ) {
        setError('Choose a JPEG, PNG, WebP, or PDF document.');
        return;
      }
      setSelectedDocument({ ...document, file });
      setDocumentUploadProgress(0);
      setDocumentUploadError('');
    } catch (pickerError) {
      setDocumentUploadError(messageFor(pickerError));
    }
  };

  const requestDocumentUpload = (document) => {
    if (document.status === 'approved') {
      setDocumentReplacementConfirmation(document);
      return;
    }
    chooseDocument(document);
  };

  const openProfilePhotoModal = () => {
    setProfilePhotoAsset(null);
    setProfilePhotoError('');
    setProfilePhotoProgress(0);
    setProfilePhotoModalOpen(true);
  };

  const pickProfilePhoto = async (source) => {
    setProfilePhotoError('');
    try {
      if (source === 'camera' && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setProfilePhotoError('Camera permission is required to take a profile photo.');
          return;
        }
      } else if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          setProfilePhotoError('Photo library permission is required to choose a profile photo.');
          return;
        }
      }

      const options = {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85
      };
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets?.[0];
      if (!asset?.uri) {
        setProfilePhotoError('The selected photo could not be opened. Please choose another image.');
        return;
      }

      const fileName = asset.fileName || asset.uri.split(/[?#]/)[0].split('/').pop() || 'profile-photo.jpg';
      const extension = fileName.split('.').pop()?.toLowerCase();
      const extensionMimeType = ['jpg', 'jpeg'].includes(extension)
        ? 'image/jpeg'
        : extension === 'png'
          ? 'image/png'
          : '';
      const selectedMimeType = asset.mimeType?.toLowerCase();
      const mimeType = selectedMimeType === 'image/jpg'
        ? 'image/jpeg'
        : selectedMimeType || extensionMimeType;
      if (!['image/jpeg', 'image/png'].includes(mimeType)) {
        setProfilePhotoError('Choose a JPG, JPEG, or PNG photo.');
        return;
      }

      const fileSize = asset.fileSize ?? asset.file?.size;
      if (typeof fileSize === 'number' && fileSize > 5 * 1024 * 1024) {
        setProfilePhotoError('The selected photo is larger than the 5 MB limit.');
        return;
      }

      setProfilePhotoAsset({ ...asset, fileName, mimeType });
    } catch (pickerError) {
      setProfilePhotoError(pickerError?.message || 'Unable to open the photo picker. Please try again.');
    }
  };

  const saveProfilePhoto = async () => {
    if (!profilePhotoAsset || profilePhotoUploading) return;

    const formData = new FormData();
    const fileName = profilePhotoAsset.fileName || 'profile-photo.jpg';
    if (Platform.OS === 'web') {
      let photoFile = profilePhotoAsset.file;
      if (!photoFile) {
        try {
          const response = await fetch(profilePhotoAsset.uri);
          if (!response.ok) throw new Error('Unable to read the selected photo.');
          photoFile = await response.blob();
        } catch (fileError) {
          setProfilePhotoError(fileError.message || 'Unable to read the selected photo.');
          return;
        }
      }
      formData.append('image', photoFile, fileName);
    } else {
      let uri = profilePhotoAsset.uri;
      if (Platform.OS === 'android' && !uri.startsWith('file://') && !uri.startsWith('content://')) {
        uri = `file://${uri}`;
      }
      formData.append('image', {
        uri,
        name: fileName,
        type: profilePhotoAsset.mimeType
      });
    }
    formData.append('purpose', 'profile');

    setProfilePhotoUploading(true);
    setProfilePhotoError('');
    setProfilePhotoProgress(0);
    setError('');
    setNotice('');
    try {
      const response = await driverService.uploadProfileImage(formData, (event) => {
        if (event.total) {
          setProfilePhotoProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      });
      const imageUrl = response.data?.profileImage || response.data?.imageUrl;
      if (!imageUrl) {
        setProfilePhotoError('The upload did not return a profile photo. Please try again.');
        return;
      }

      setUser((current) => current ? { ...current, profileImage: imageUrl } : current);
      setDriver((current) => current ? {
        ...current,
        profileImage: imageUrl,
        user: { ...(current.user || {}), profileImage: imageUrl }
      } : current);
      setProfile((current) => current ? {
        ...current,
        profileImage: imageUrl,
        user: { ...(current.user || {}), profileImage: imageUrl }
      } : current);
      setProfilePhotoModalOpen(false);
      setProfilePhotoAsset(null);
      setNotice('Profile photo updated successfully.');
    } catch (uploadError) {
      setProfilePhotoError(uploadError?.isAxiosError
        ? messageFor(uploadError)
        : uploadError?.message || 'Profile photo upload failed. Please try again.');
    } finally {
      setProfilePhotoUploading(false);
      setProfilePhotoProgress(0);
    }
  };

  const submitDocument = async () => {
    if (!selectedDocument || documentUploadLoading) return;
    const { file } = selectedDocument;
    const formData = new FormData();
    const extension = file.name?.split('.').pop()?.toLowerCase();
    const extensionMimeType = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      pdf: 'application/pdf'
    }[extension];
    const selectedMimeType = file.mimeType?.toLowerCase();
    const mimeType = selectedMimeType === 'image/jpg' ? 'image/jpeg' : (selectedMimeType || extensionMimeType);
    if (!mimeType) {
      setDocumentUploadError('The selected file type could not be identified. Choose a JPEG, PNG, WebP, or PDF document.');
      return;
    }
    if (Platform.OS === 'web' && file.file) {
      formData.append('document', file.file, file.name);
    } else {
      formData.append('document', {
        uri: file.uri,
        name: file.name || 'document',
        type: mimeType
      });
    }

    setError('');
    setNotice('');
    setDocumentUploadLoading(true);
    setDocumentUploadProgress(0);
    try {
      const progress = (event) => {
        if (event.total) {
          setDocumentUploadProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      };
      if (selectedDocument.vehicleId) {
        await driverService.uploadVehicleDocument(
          selectedDocument.vehicleId,
          selectedDocument.docType,
          formData,
          progress
        );
      } else {
        await driverService.uploadDocument(
          profile?._id,
          selectedDocument.docType,
          formData,
          progress
        );
      }
      setSelectedDocument(null);
      setNotice('Document submitted securely for administrator review.');
      setRefreshKey((key) => key + 1);
    } catch (uploadError) {
      setDocumentUploadError(messageFor(uploadError));
    } finally {
      setDocumentUploadLoading(false);
      setDocumentUploadProgress(0);
    }
  };

  const viewDocument = async (document, vehicleId = null) => {
    try {
      const docType = document.docType || document.key;
      const response = vehicleId
        ? await driverService.getVehicleDocument(vehicleId, docType)
        : await driverService.getDocument(profile?._id, docType);
      const url = response.data?.data?.document?.viewUrl;
      if (!url) {
        setError('This submission is not available through secure document viewing.');
        return;
      }
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
      else await Linking.openURL(url);
    } catch (viewError) {
      setError(messageFor(viewError));
    }
  };

  if (!ready) {
    return <SplashScreen error={error} onRetry={restoreSession} />;
  }

  if (!user) {
    if (showAgencyRegistration) {
      return (
        <AgencyRegistrationScreen
          onCancel={() => setShowAgencyRegistration(false)}
          onRegistered={async (newToken) => {
            await establish(newToken);
            setShowAgencyRegistration(false);
            setRegistrationNotice('Agency registration submitted. Its status and document reviews are available in Profile & KYC.');
          }}
        />
      );
    }
    if (showDriverRegistration) {
      return (
        <RegisterScreen
          onCancel={() => setShowDriverRegistration(false)}
          onRegistered={() => {
            setShowDriverRegistration(false);
            setRegistrationNotice('Registration submitted. You can sign in after the Super Admin approves your driver account.');
          }}
        />
      );
    }
    return (
      <Login
        onLogin={signIn}
        onRetry={restoreSession}
        onRegister={() => {
          setRegistrationNotice('');
          setShowDriverRegistration(true);
        }}
        onAgencyRegister={() => {
          setRegistrationNotice('');
          setShowAgencyRegistration(true);
        }}
        initialError={error}
        initialNotice={registrationNotice}
      />
    );
  }

  if (user.role === 'agency') {
    return (
      <AgencyOwnerDashboard
        user={user}
        initialAgency={agencyProfile}
        refreshKey={refreshKey}
        onLogout={logout}
      />
    );
  }

  const hasVehicle = profile?.vehicles && profile.vehicles.length > 0;
  const hasAgency = Boolean(profile?.agency);
  const profilePhotoUri = profile?.user?.profileImage
    || profile?.profileImage
    || driver?.user?.profileImage
    || driver?.profileImage
    || user?.profileImage
    || '';
  const renderBookingEligibility = () => {
    if (!bookingEligibility || bookingEligibility.eligible) return null;

    return (
      <View style={[cardStyle, { gap: 8, borderWidth: 1, borderColor: colors.border }]}>
        <Text style={{ color: colors.warning, fontSize: 13, fontWeight: '800' }}>
          Booking access is not available yet
        </Text>
        <Text style={[mutedText, { fontSize: 12, lineHeight: 18 }]}>
          Review your verification requirements in Profile. Booking access also depends on account and vehicle eligibility.
        </Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <ActionButton
            label="View Profile & KYC"
            secondary
            onPress={() => setActiveTab('Profile')}
            style={{ flex: 1, paddingVertical: 10 }}
            textStyle={{ fontSize: 12 }}
          />
          {hasAgency ? (
            <ActionButton
              label="Change Agency"
              secondary
              onPress={openChangeAgencyModal}
              style={{ flex: 1, paddingVertical: 10 }}
              textStyle={{ fontSize: 12 }}
            />
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: themeColors.surface }} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={statusBarStyle} backgroundColor={themeColors.surface} />
      {/* LIGHT-THEME HEADER */}
      <View style={{
        backgroundColor: themeColors.surface,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: themeColors.border,
        gap: 8,
        width: '100%'
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
            <DriverProfileAvatar
              imageUri={profilePhotoUri}
              initials={driverInitials}
              size={44}
              colors={themeColors}
              iconColor={themeColors.primary}
              onPress={openProfilePhotoModal}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'nowrap' }}>
                <Text style={[bodyText, { color: themeColors.text || themeColors.ink || colors.ink, fontSize: 15, fontWeight: '800', flexShrink: 1 }]} numberOfLines={1}>{driverNameDisplay}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#FEF3C7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, flexShrink: 0 }}>
                  <Ionicons name="star" size={11} color="#D97706" />
                  <Text style={{ color: '#92400E', fontSize: 11, fontWeight: '800' }}>
                    {driver?.rating ? Number(driver.rating).toFixed(1) : '5.0'}
                  </Text>
                </View>
              </View>
              <Text style={{ color: themeColors.muted, fontSize: 11, fontWeight: '600', marginTop: 1 }}>{t('driver.roleSubtitle')}</Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <Pressable
              accessibilityLabel="Toggle online state"
              onPress={toggleOnline}
              disabled={onlineLoading || (!driver?.isOnline && driver?.approvalStatus !== 'approved')}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                backgroundColor: driver?.isOnline ? '#DCFCE7' : colors.card2,
                borderColor: driver?.isOnline ? '#86EFAC' : colors.border,
                borderWidth: 1,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 20,
                opacity: driver?.approvalStatus !== 'approved' ? 0.55 : 1
              }}
            >
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: driver?.isOnline ? colors.green : colors.muted }} />
              <Text style={{ color: driver?.isOnline ? '#15803D' : colors.muted, fontWeight: '800', fontSize: 11 }}>
                {onlineLoading ? '...' : (driver?.isOnline ? 'ONLINE' : 'OFFLINE')}
              </Text>
            </Pressable>

            <Pressable
              accessibilityLabel="Notifications"
              onPress={openNotifications}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', position: 'relative' }}
            >
              <Ionicons name="notifications-outline" size={19} color={colors.ink} />
              {unreadCount > 0 && (
                <View style={{ position: 'absolute', top: -2, right: -2, backgroundColor: colors.danger, borderRadius: 8, width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 9, fontWeight: '800' }}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>
      </View>

      {/* CONTENT */}
      <ScrollView
        style={{ flex: 1, backgroundColor: themeColors.bg }}
        nestedScrollEnabled={true}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24, gap: 12 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={themeColors.primary} />}
      >
        {error ? (
          <View style={{ padding: 10, backgroundColor: 'rgba(239, 68, 68, 0.1)', borderRadius: 8, gap: 8 }}>
            <Text accessibilityRole="alert" style={{ color: colors.danger, fontWeight: '600' }}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={refresh}
              disabled={loading || refreshing}
              style={{ alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, borderColor: colors.danger }}
            >
              <Text style={{ color: colors.ink, fontWeight: '700' }}>{loading || refreshing ? 'Retrying…' : 'Retry / Refresh'}</Text>
            </Pressable>
          </View>
        ) : null}
        {notice ? <Text style={{ color: colors.teal, fontWeight: '600', padding: 8, backgroundColor: 'rgba(20, 184, 166, 0.1)', borderRadius: 8 }}>{notice}</Text> : null}
        {loading && !refreshing ? <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} /> : null}

        {activeTab === 'Home' && (
          <>
            <BannerCarousel audience="driver" colors={colors} />

            {/* TODAY'S EARNINGS CARD (LIGHT BLUE GRADIENT-TINTED) */}
            {(() => {
              const recentTrips = Array.isArray(earnings) ? earnings.slice(0, 7).reverse() : [];
              const barValues = recentTrips.map((item) => Number(item?.amount ?? item?.driverEarning ?? item?.finalFare ?? 0));
              const maxBar = Math.max(...barValues, 1);
              const todayAmount = Number(earningsSummary?.todayEarnings ?? earningsSummary?.currentPeriodEarnings ?? 0);
              const growth = earningsSummary?.growthPercent;
              return (
                <View style={[cardStyle, {
                  backgroundColor: colors.primarySoft,
                  borderColor: colors.primaryBorder,
                  padding: 16,
                  gap: 12
                }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                        Today&apos;s Earnings
                      </Text>
                      <Text style={{ color: colors.ink, fontSize: 28, fontWeight: '800', marginTop: 4 }}>
                        ₹{todayAmount.toLocaleString('en-IN')}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 2 }}>
                        Total Earned: ₹{Number(earningsSummary?.totalEarnings || 0).toLocaleString('en-IN')}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 8 }}>
                      {growth !== undefined && growth !== null ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#DCFCE7', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 }}>
                          <Ionicons name="trending-up" size={13} color={colors.green} />
                          <Text style={{ color: '#15803D', fontSize: 11, fontWeight: '800' }}>{growth >= 0 ? `+${growth}%` : `${growth}%`}</Text>
                        </View>
                      ) : (
                        <View style={{ backgroundColor: colors.surface, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: colors.primaryBorder }}>
                          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>This Month</Text>
                        </View>
                      )}
                      {/* Mini Earnings Bar Chart */}
                      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 32, paddingTop: 4 }}>
                        {(barValues.length > 0 ? barValues : [0, 0, 0, 0, 0, 0, 0]).map((val, idx) => (
                          <View
                            key={idx}
                            style={{
                              width: 7,
                              height: Math.max(5, Math.round((val / maxBar) * 28)),
                              borderRadius: 3,
                              backgroundColor: val > 0 ? colors.skyBlue : colors.primaryBorder
                            }}
                          />
                        ))}
                      </View>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.primaryBorder }}>
                    <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 10, padding: 10, alignItems: 'center' }}>
                      <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '800' }}>{trips.length}</Text>
                      <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '600', marginTop: 2 }}>Trips</Text>
                    </View>
                    <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 10, padding: 10, alignItems: 'center' }}>
                      <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '800' }}>
                        {(earningsSummary?.completedTrips || 0).toString().padStart(2, '0')}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '600', marginTop: 2 }}>Completed</Text>
                    </View>
                    <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 10, padding: 10, alignItems: 'center' }}>
                      <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '800' }}>
                        {driver?.rating ? `${Number(driver.rating).toFixed(1)} ★` : '5.0 ★'}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '600', marginTop: 2 }}>Rating</Text>
                    </View>
                  </View>
                </View>
              );
            })()}

            {/* QUICK ACTIONS ROW */}
            <View style={{ marginTop: 12 }}>
              <Text style={[sectionTitle, { marginBottom: 8 }]}>QUICK ACTIONS</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setActiveTab('Requests')}
                  style={[cardStyle, { flex: 1, padding: 10, alignItems: 'center', justifyContent: 'center' }]}
                >
                  <View style={{ position: 'relative' }}>
                    <Ionicons name="cube-outline" size={22} color={colors.primary} />
                    {requests.length > 0 && (
                      <View style={{ position: 'absolute', top: -4, right: -10, backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 4, paddingVertical: 1 }}>
                        <Text style={{ color: '#fff', fontSize: 9, fontWeight: '800' }}>{requests.length}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 11, marginTop: 4 }}>Requests</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => setActiveTab('Trips')}
                  style={[cardStyle, { flex: 1, padding: 10, alignItems: 'center', justifyContent: 'center' }]}
                >
                  <MaterialCommunityIcons name="truck-outline" size={22} color={colors.teal} />
                  <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 11, marginTop: 4 }}>Trips</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => setActiveTab('Earnings')}
                  style={[cardStyle, { flex: 1, padding: 10, alignItems: 'center', justifyContent: 'center' }]}
                >
                  <Ionicons name="wallet-outline" size={22} color={colors.accent} />
                  <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 11, marginTop: 4 }}>Earnings</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => setActiveTab('Profile')}
                  style={[cardStyle, { flex: 1, padding: 10, alignItems: 'center', justifyContent: 'center' }]}
                >
                  <Ionicons name="shield-checkmark-outline" size={22} color={colors.green} />
                  <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 11, marginTop: 4 }}>KYC Docs</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => Linking.openURL('tel:18001234567').catch(() => { })}
                  style={[cardStyle, { flex: 1, padding: 10, alignItems: 'center', justifyContent: 'center' }]}
                >
                  <Ionicons name="headset-outline" size={22} color={colors.warning} />
                  <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 11, marginTop: 4 }}>Support</Text>
                </Pressable>
              </View>
            </View>

            {/* ACTIVE TRIP CARD */}
            {(() => {
              const activeTrip = trips.find((t) => ['accepted', 'in-progress'].includes(t.bookingStatus));
              if (!activeTrip) return null;
              const isInProgress = activeTrip.bookingStatus === 'in-progress';
              const isTripCompleted = Boolean(activeTrip.tripCompletedAt);
              const isPassenger = ['EV_PASSENGER', 'TAXI'].includes(activeTrip.serviceCategory) ||
                ['sedan', 'hatchback', 'suv', 'electric-rickshaw', 'electric-passenger-three-wheeler', 'other-electric-passenger'].includes(activeTrip.vehicleType);
              const hasGoodsStages = !isPassenger && ['GOODS_TRANSPORT', 'TRUCK', 'EV_GOODS', 'GOODS_TAXI'].includes(activeTrip.serviceCategory);
              const nextGoodsStage = hasGoodsStages
                ? (!activeTrip.pickupArrivedAt
                  ? 'pickup_arrived'
                  : !activeTrip.loadedAt
                    ? 'loaded'
                    : isInProgress && !activeTrip.destinationArrivedAt
                      ? 'destination_arrived'
                      : isInProgress && !activeTrip.unloadedAt
                        ? 'unloaded'
                        : null)
                : null;
              const stageLabels = {
                pickup_arrived: 'Confirm Pickup Arrival',
                loaded: 'Confirm Loading',
                destination_arrived: 'Confirm Destination Arrival',
                unloaded: 'Confirm Unloading / Delivery'
              };
              const isCOD = (activeTrip.paymentMethod || 'COD') === 'COD';
              const isPaid = activeTrip.paymentStatus === 'paid';

              return (
                <View style={{ marginTop: 12 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                    <Text style={[sectionTitle, { flexShrink: 1, color: isTripCompleted ? colors.warning : isInProgress ? colors.accent : colors.teal }]}>
                      {isInProgress && isTripCompleted
                        ? 'TRIP COMPLETED · COLLECT CASH'
                        : isInProgress
                          ? 'ACTIVE TRIP IN PROGRESS'
                          : 'TRIP ACCEPTED · READY TO START'}
                    </Text>
                    <Pressable onPress={() => setSelectedTripDetails(activeTrip)} style={{ flexShrink: 0 }}>
                      <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>View Details ›</Text>
                    </Pressable>
                  </View>

                  <View style={[cardStyle, { borderColor: isTripCompleted ? colors.warning : isInProgress ? colors.accent : colors.teal, borderWidth: 1.5, padding: 16 }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, flexShrink: 1, minWidth: 0 }}>
                        <Text style={{ color: colors.teal, fontWeight: '800', fontSize: 14, flexShrink: 1 }}>#{activeTrip.bookingId}</Text>
                        <Text style={{ color: colors.ink, fontWeight: '800', fontSize: 16 }}>₹{activeTrip.finalFare || activeTrip.estimatedFare || 0}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, maxWidth: '100%', flexShrink: 1 }}>
                        {isInProgress && activeTrip.startedAt ? (
                          <View style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            backgroundColor: 'rgba(20, 184, 166, 0.14)',
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 6,
                            flexShrink: 0
                          }}>
                            <Ionicons name="time-outline" size={11} color={colors.teal} />
                            <Text style={{ color: colors.teal, fontSize: 10, fontWeight: '800' }}>
                              {formatElapsedDuration(
                                ((isTripCompleted ? new Date(activeTrip.tripCompletedAt).getTime() : tripNowMs) -
                                  new Date(activeTrip.startedAt).getTime()) / 1000
                              )}
                            </Text>
                          </View>
                        ) : null}
                        <View style={{
                          backgroundColor: isTripCompleted ? 'rgba(245, 158, 11, 0.16)' : isInProgress ? 'rgba(255, 122, 0, 0.15)' : 'rgba(20, 184, 166, 0.15)',
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 6,
                          maxWidth: '100%',
                          flexShrink: 1
                        }}>
                          <Text style={{
                            color: isTripCompleted ? colors.warning : isInProgress ? colors.accent : colors.teal,
                            fontSize: 10,
                            fontWeight: '800',
                            textTransform: 'uppercase',
                            flexShrink: 1
                          }}>
                            {isInProgress && isTripCompleted ? 'PAYMENT PENDING' : isInProgress ? 'EN ROUTE' : 'ACCEPTED'}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {/* Route snippet */}
                    <View style={{ gap: 4, marginTop: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green, marginTop: 5 }} />
                        <Text style={[bodyText, { flex: 1, fontSize: 13 }]} numberOfLines={1}>{activeTrip.pickup?.address || 'Pickup'}</Text>
                      </View>
                      <View style={{ width: 1, height: 6, backgroundColor: colors.border, marginLeft: 3 }} />
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: 5 }} />
                        <Text style={[bodyText, { flex: 1, fontSize: 13 }]} numberOfLines={1}>{activeTrip.drop?.address || 'Drop'}</Text>
                      </View>
                    </View>

                    {/* Customer & Call button */}
                    {activeTrip.customer ? (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, padding: 8, backgroundColor: colors.card2, borderRadius: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 12 }}>{activeTrip.customer.name || 'Customer'}</Text>
                          <Text style={{ color: colors.muted, fontSize: 11, marginTop: 1 }}>{activeTrip.customer.phone || 'No phone'}</Text>
                        </View>
                        {activeTrip.customer.phone ? (
                          <Pressable
                            onPress={() => Linking.openURL(`tel:${activeTrip.customer.phone}`).catch(() => { })}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primary, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 }}
                          >
                            <Ionicons name="call" size={13} color="#fff" />
                            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>Call</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : null}

                    {/* Action Buttons */}
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                      {nextGoodsStage ? (
                        <ActionButton
                          label={actionLoadingId === activeTrip._id ? 'Updating…' : stageLabels[nextGoodsStage]}
                          disabled={actionLoadingId === activeTrip._id}
                          onPress={() => runAction(nextGoodsStage, activeTrip)}
                          style={{ flex: 1, backgroundColor: colors.teal, borderColor: colors.teal }}
                          textStyle={{ color: '#FFFFFF' }}
                        />
                      ) : !isInProgress ? (
                        <ActionButton
                          label={actionLoadingId === activeTrip._id ? 'Starting…' : 'Start Trip'}
                          disabled={actionLoadingId === activeTrip._id}
                          onPress={() => runAction('start', activeTrip)}
                          style={{ flex: 1, backgroundColor: colors.teal, borderColor: colors.teal }}
                          textStyle={{ color: '#FFFFFF' }}
                        />
                      ) : !isTripCompleted ? (
                        <ActionButton
                          label={actionLoadingId === activeTrip._id ? 'Completing…' : 'Complete Trip'}
                          disabled={actionLoadingId === activeTrip._id}
                          onPress={() => runAction('complete', activeTrip)}
                          style={{ flex: 1, backgroundColor: colors.green, borderColor: colors.green }}
                          textStyle={{ color: '#FFFFFF' }}
                        />
                      ) : null}

                      {isCOD && !isPaid && isInProgress && (isTripCompleted ? activeTrip.settlementStatus !== 'awaiting_customer_approval' : false) && (
                        <ActionButton
                          label={actionLoadingId === activeTrip._id ? 'Collecting…' : `Collect Cash (₹${activeTrip.finalFare || activeTrip.estimatedFare || 0})`}
                          disabled={actionLoadingId === activeTrip._id}
                          onPress={() => runAction('collect-cash', activeTrip)}
                          style={{ flex: 1, backgroundColor: colors.warning, borderColor: colors.warning }}
                          textStyle={{ color: '#FFFFFF' }}
                        />
                      )}
                    </View>
                  </View>
                </View>
              );
            })()}

            {/* ASSIGNED VEHICLE CARD */}
            <View style={{ marginTop: 12 }}>
              <Text style={[sectionTitle, { marginBottom: 8 }]}>ASSIGNED VEHICLE</Text>
              {driver?.vehicles && driver.vehicles.length > 0 ? (
                <View style={[cardStyle, { padding: 14 }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: 'rgba(8, 169, 245, 0.12)', alignItems: 'center', justifyContent: 'center' }}>
                        <MaterialCommunityIcons
                          name={driver.vehicles[0].serviceCategory === 'EV_PASSENGER' || ['electric-rickshaw', 'electric-passenger-three-wheeler', 'other-electric-passenger'].includes(driver.vehicles[0].vehicleType)
                            ? 'rickshaw'
                            : driver.vehicles[0].serviceCategory === 'TAXI' || ['sedan', 'hatchback', 'suv'].includes(driver.vehicles[0].vehicleType)
                              ? 'taxi'
                              : 'truck'}
                          size={22}
                          color={colors.primary}
                        />
                      </View>
                      <View>
                        <Text style={[bodyText, { fontSize: 15 }]}>{driver.vehicles[0].vehicleModel || 'Fleet Vehicle'}</Text>
                        <Text style={{ color: colors.teal, fontWeight: '700', fontSize: 12, marginTop: 2 }}>{driver.vehicles[0].vehicleNumber}</Text>
                      </View>
                    </View>
                    <View style={{ backgroundColor: colors.card2, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: colors.border }}>
                      <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '700', textTransform: 'capitalize' }}>
                        {driver.vehicles[0].serviceCategory === 'EV_PASSENGER'
                          ? 'EV Passenger'
                          : driver.vehicles[0].serviceCategory === 'TAXI'
                            ? 'Taxi'
                            : (driver.vehicles[0].vehicleType?.replace(/-/g, ' ') || 'Goods Vehicle')}
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Ionicons
                        name={driver.vehicles[0].seatingCapacity ? 'people-outline' : 'speedometer-outline'}
                        size={13}
                        color={colors.muted}
                      />
                      <Text style={{ color: colors.muted, fontSize: 11 }}>
                        {driver.vehicles[0].seatingCapacity ? (
                          <>Seats: <Text style={{ color: colors.ink, fontWeight: '700' }}>{driver.vehicles[0].seatingCapacity} Passengers</Text></>
                        ) : (
                          <>Cap: <Text style={{ color: colors.ink, fontWeight: '700' }}>{driver.vehicles[0].loadCapacity?.value || '—'} {driver.vehicles[0].loadCapacity?.unit || 'kg'}</Text></>
                        )}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Ionicons
                        name={driver.vehicles[0].documents?.registration?.status === 'approved' ? 'checkmark-circle' : 'alert-circle'}
                        size={13}
                        color={driver.vehicles[0].documents?.registration?.status === 'approved' ? colors.green : colors.warning}
                      />
                      <Text style={{ color: colors.muted, fontSize: 11 }}>
                        RC: <Text style={{ color: driver.vehicles[0].documents?.registration?.status === 'approved' ? colors.green : colors.warning, fontWeight: '700' }}>
                          {driver.vehicles[0].documents?.registration?.status === 'approved' ? 'Verified' : 'Pending'}
                        </Text>
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Ionicons
                        name={driver.vehicles[0].documents?.insurance?.status === 'approved' ? 'checkmark-circle' : 'alert-circle'}
                        size={13}
                        color={driver.vehicles[0].documents?.insurance?.status === 'approved' ? colors.green : colors.warning}
                      />
                      <Text style={{ color: colors.muted, fontSize: 11 }}>
                        Ins: <Text style={{ color: driver.vehicles[0].documents?.insurance?.status === 'approved' ? colors.green : colors.warning, fontWeight: '700' }}>
                          {driver.vehicles[0].documents?.insurance?.status === 'approved' ? 'Verified' : 'Pending'}
                        </Text>
                      </Text>
                    </View>
                  </View>
                </View>
              ) : (
                <View style={[cardStyle, { padding: 14, alignItems: 'center' }]}>
                  <MaterialCommunityIcons name="truck-off" size={24} color={colors.muted} style={{ marginBottom: 4 }} />
                  <Text style={[bodyText, { fontSize: 13 }]}>No vehicle assigned</Text>
                  <Text style={[mutedText, { fontSize: 11, textAlign: 'center', marginTop: 2 }]}>
                    Contact your fleet agency or upload vehicle details in the Profile tab.
                  </Text>
                </View>
              )}
            </View>

            {renderBookingEligibility()}

            {requests.length > 0 && (
              <>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, marginBottom: 8 }}>
                  <View>
                    <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 2 }}>
                      NEW REQUESTS
                    </Text>
                    <Text style={{ color: colors.ink, fontSize: 18, fontWeight: '800' }}>New Requests ({requests.length})</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setActiveTab('Requests')}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primarySoft, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.primaryBorder }}
                  >
                    <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>View All</Text>
                    <Ionicons name="chevron-forward" size={13} color={colors.primary} />
                  </Pressable>
                </View>
                {requests.slice(0, 3).map((booking) => (
                  <BookingCard
                    key={booking._id}
                    booking={booking}
                    onAction={runAction}
                    actions={['accept', 'reject']}
                    actionLoading={actionLoadingId === booking._id}
                    onViewDetails={() => setSelectedTripDetails(booking)}
                  />
                ))}
              </>
            )}
          </>
        )}

        {activeTab === 'Requests' && (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, marginBottom: 8 }}>
              <View>
                <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 2 }}>
                  ASSIGNED BOOKING REQUESTS
                </Text>
                <Text style={{ color: colors.ink, fontSize: 20, fontWeight: '800' }}>New Requests</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => setActiveTab('Home')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.card2, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border }}
              >
                <Ionicons name="arrow-back" size={13} color={colors.ink} />
                <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 12 }}>Home</Text>
              </Pressable>
            </View>

            {renderBookingEligibility()}

            {!loading && bookingEligibility?.eligible && requests.length === 0 ? (
              <View style={[cardStyle, { alignItems: 'center', padding: 32 }]}>
                <Ionicons name="cube-outline" size={36} color={colors.muted} style={{ marginBottom: 10 }} />
                <Text style={bodyText}>No bookings are awaiting your response.</Text>
                <Text style={[mutedText, { marginTop: 4, textAlign: 'center' }]}>
                  {driver?.isOnline ? 'Your agency will assign compatible bookings to you.' : 'Go online to be available for instant bookings. Scheduled bookings arrive automatically.'}
                </Text>
              </View>
            ) : null}

            {requests.map((booking) => (
              <BookingCard
                key={booking._id}
                booking={booking}
                onAction={runAction}
                actions={['accept', 'reject']}
                actionLoading={actionLoadingId === booking._id}
                onViewDetails={() => setSelectedTripDetails(booking)}
              />
            ))}
          </>
        )}

        {activeTab === 'Trips' && (
          <>
            <View style={{ marginTop: 12, marginBottom: 8 }}>
              <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 4 }}>
                ACTIVE TRIP & HISTORY
              </Text>
              <Text style={{ color: colors.ink, fontSize: 20, fontWeight: '800' }}>Your trips</Text>
            </View>

            {/* SEGMENTED FILTER CHIPS */}
            <View style={{ flexDirection: 'row', gap: 8, marginVertical: 8, flexWrap: 'wrap' }}>
              {[
                { id: 'all', label: `All (${trips.length})` },
                { id: 'active', label: `Active (${trips.filter((t) => ['accepted', 'in-progress'].includes(t.bookingStatus)).length})` },
                { id: 'scheduled', label: `Scheduled (${trips.filter((t) => String(t.bookingMode || '').toLowerCase() === 'scheduled').length})` },
                { id: 'completed', label: `Completed (${trips.filter((t) => t.bookingStatus === 'completed').length})` }
              ].map((filter) => {
                const isSelected = tripFilter === filter.id;
                return (
                  <Pressable
                    key={filter.id}
                    onPress={() => setTripFilter(filter.id)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 16,
                      backgroundColor: isSelected ? colors.primary : colors.card,
                      borderWidth: 1,
                      borderColor: isSelected ? colors.primary : colors.border
                    }}
                  >
                    <Text style={{ color: isSelected ? '#FFFFFF' : colors.muted, fontSize: 12, fontWeight: '700' }}>
                      {filter.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {!loading && trips.length === 0 ? (
              <View style={[cardStyle, { alignItems: 'center', padding: 32 }]}>
                <Ionicons name="truck-outline" size={36} color={colors.muted} style={{ marginBottom: 10 }} />
                <Text style={bodyText}>No active or completed trips.</Text>
                <Text style={[mutedText, { marginTop: 4 }]}>Accepted trips will appear here.</Text>
              </View>
            ) : null}

            {trips
              .filter((booking) => {
                if (tripFilter === 'active') return ['accepted', 'in-progress'].includes(booking.bookingStatus);
                if (tripFilter === 'scheduled') return String(booking.bookingMode || '').toLowerCase() === 'scheduled';
                if (tripFilter === 'completed') return booking.bookingStatus === 'completed';
                return true;
              })
              .map((booking) => {
                const actions = [];
                if (booking.bookingStatus === 'accepted') {
                  actions.push('start');
                } else if (booking.bookingStatus === 'in-progress') {
                  actions.push('complete');
                }
                if (
                  (booking.bookingStatus === 'in-progress' || booking.bookingStatus === 'completed') &&
                  (booking.paymentMethod || 'COD') === 'COD' &&
                  booking.paymentStatus !== 'paid'
                ) {
                  actions.push('collect-cash');
                }
                return (
                  <BookingCard
                    key={booking._id}
                    booking={booking}
                    onAction={runAction}
                    actions={actions}
                    actionLoading={actionLoadingId === booking._id}
                    onViewDetails={() => setSelectedTripDetails(booking)}
                  />
                );
              })}
          </>
        )}

        {activeTab === 'Earnings' && (
          <>
            <View style={{ marginTop: 12, marginBottom: 8 }}>
              <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 4 }}>
                EARNINGS SUMMARY
              </Text>
              <Text style={{ color: colors.ink, fontSize: 20, fontWeight: '800' }}>Your revenue</Text>
            </View>

            {earningsSummary ? (
              <View style={cardStyle}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: colors.border, paddingBottom: 16, marginBottom: 16 }}>
                  <Text style={[labelStyle, { textTransform: 'none' }]}>Completed trips</Text>
                  <Text style={bodyText}>{(earningsSummary.completedTrips ?? 0).toString().padStart(2, '0')}</Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: colors.border, paddingBottom: 16, marginBottom: 16 }}>
                  <Text style={[labelStyle, { textTransform: 'none' }]}>Total earnings</Text>
                  <Text style={bodyText}>₹{earningsSummary.totalEarnings ?? 0}</Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={[labelStyle, { textTransform: 'none' }]}>This month's period</Text>
                  <Text style={[bodyText, { color: colors.teal }]}>₹{earningsSummary.currentPeriodEarnings ?? 0}</Text>
                </View>
              </View>
            ) : !loading ? <Text style={mutedText}>No earnings data available.</Text> : null}

            <Text style={[sectionTitle, { marginTop: 12, marginBottom: 4 }]}>COMPLETED TRIPS HISTORY</Text>
            {earnings.length === 0 && !loading && (
              <View style={[cardStyle, { alignItems: 'center', padding: 24 }]}>
                <Text style={mutedText}>No trip history recorded yet.</Text>
              </View>
            )}

            {earnings.map((item) => (
              <View key={item._id || item.bookingId} style={[cardStyle, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
                <View style={{ gap: 4 }}>
                  <Text style={bodyText}>#{item.bookingId}</Text>
                  <Text style={mutedText}>{item.completedAt ? new Date(item.completedAt).toLocaleDateString() : '—'}</Text>
                  <Text style={[labelStyle, { fontSize: 11, textTransform: 'capitalize' }]}>{item.vehicleType || 'Truck'} · {item.paymentStatus || 'paid'}</Text>
                </View>
                <Text style={[bodyText, { color: colors.accent, fontSize: 18 }]}>₹{item.finalFare ?? item.estimatedFare ?? 0}</Text>
              </View>
            ))}
          </>
        )}

        {activeTab === 'Profile' && (
          <>
            <View style={{ marginTop: 12, marginBottom: 8 }}>
              <Text style={{ color: themeColors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 4 }}>
                {t('driver.profileSupportHeading')}
              </Text>
              <Text style={{ color: themeColors.ink, fontSize: 20, fontWeight: '800' }}>{t('driver.yourAccount')}</Text>
            </View>

            <View style={[cardStyle, { alignItems: 'center', paddingVertical: 20, backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={{ color: themeColors.ink, fontSize: 16, fontWeight: '700', marginBottom: 6 }}>
                {driver?.isOnline ? t('driver.currentlyOnline') : t('driver.currentlyOffline')}
              </Text>
              {driver?.approvalStatus !== 'approved' ? (
                <Text style={{ color: themeColors.muted, fontSize: 12, marginBottom: 12, textAlign: 'center' }}>
                  Going online is disabled until Super Admin approves your account.
                </Text>
              ) : null}
              <ActionButton
                style={{
                  width: '100%',
                  backgroundColor: driver?.isOnline ? 'transparent' : (driver?.approvalStatus === 'approved' ? themeColors.primary : themeColors.surfaceAlt),
                  borderColor: driver?.isOnline ? themeColors.border : (driver?.approvalStatus === 'approved' ? themeColors.primary : themeColors.border)
                }}
                disabled={onlineLoading || (!driver?.isOnline && driver?.approvalStatus !== 'approved')}
                label={onlineLoading ? t('common.processing') : (driver?.isOnline ? t('driver.goOffline') : t('driver.goOnline'))}
                secondary={driver?.isOnline || driver?.approvalStatus !== 'approved'}
                onPress={toggleOnline}
              />
            </View>

            {profile ? (
              <View style={[cardStyle, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, borderBottomWidth: 1, borderColor: themeColors.border, paddingBottom: 16, marginBottom: 16 }}>
                  <DriverProfileAvatar
                    imageUri={profilePhotoUri}
                    initials={driverInitials}
                    size={60}
                    colors={themeColors}
                    onPress={openProfilePhotoModal}
                    editable
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[bodyText, { color: themeColors.text, fontSize: 18 }]} numberOfLines={1}>{driverNameDisplay}</Text>
                    <Text style={[mutedText, { color: themeColors.muted }]}>{profile.phone || profile.user?.phone || user.phone}</Text>
                  </View>
                </View>
                <Text style={[labelStyle, { color: themeColors.muted, textTransform: 'none' }]}>Email: <Text style={[bodyText, { color: themeColors.ink }]}>{profile.email || profile.user?.email || user.email || '—'}</Text></Text>
                {/* Agency Affiliation Details */}
                {profile.agency ? (
                  <View style={{ marginTop: 16, padding: 12, backgroundColor: themeColors.card2, borderRadius: 10, borderWidth: 1, borderColor: themeColors.border }}>
                    <Text style={{ color: themeColors.primary, fontSize: 11, fontWeight: '800', letterSpacing: 1.1, textTransform: 'uppercase', marginBottom: 4 }}>
                      AFFILIATED FLEET AGENCY
                    </Text>
                    <Text style={[bodyText, { color: themeColors.ink, fontSize: 15, fontWeight: '700' }]}>{profile.agency.agencyName}</Text>
                    <Text style={[mutedText, { color: themeColors.muted }]}>Phone: {profile.agency.phone || '—'}</Text>
                    <Text style={[mutedText, { color: themeColors.muted }]}>Location: {profile.agency.city || profile.agency.address || '—'}</Text>
                  </View>
                ) : (
                  <View style={{ marginTop: 16, padding: 10, backgroundColor: themeColors.surfaceAlt, borderRadius: 8 }}>
                    <Text style={[mutedText, { color: themeColors.muted, fontSize: 12 }]}>Independent Driver (No Agency Linked)</Text>
                  </View>
                )}

                <DriverKycSection
                  profile={profile}
                  colors={themeColors}
                  onUploadDocument={requestDocumentUpload}
                  onViewDocument={viewDocument}
                  uploadDisabled={documentUploadLoading || !profile?._id}
                />

                {/* Vehicle-owned KYC */}
                <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', marginTop: 24, marginBottom: 4 }}>
                  VEHICLE DOCUMENTS
                </Text>
                {(!profile.vehicles || profile.vehicles.length === 0) ? (
                  <Text style={mutedText}>Vehicle registration and insurance will appear here when a vehicle is assigned to your account.</Text>
                ) : null}
                {(profile.vehicles || []).map((item) => (
                  <View key={item._id} style={{ marginTop: 8, padding: 14, backgroundColor: colors.card2, borderRadius: 12, borderWidth: 1, borderColor: colors.border, gap: 10 }}>
                    <View>
                      <Text style={[bodyText, { fontSize: 15, fontWeight: '700' }]}>{item.vehicleNumber}</Text>
                      <Text style={[mutedText, { marginTop: 3 }]}>{item.vehicleModel} · {item.vehicleType}</Text>
                    </View>
                    {[
                      { label: 'Vehicle Registration (RC)', key: 'registration', docType: 'registration' },
                      { label: 'Insurance Policy', key: 'insurance', docType: 'insurance' }
                    ].map((document) => {
                      const submission = item.documents?.[document.key];
                      const status = submission?.status || 'not_uploaded';
                      const statusColor = status === 'approved' ? colors.green : status === 'rejected' ? colors.danger : colors.warning;
                      const agencyOwned = Boolean(profile.agency || item.agency);
                      return (
                        <View key={`${item._id}-${document.key}`} style={{ padding: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.border, gap: 7 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                              <Ionicons name="document-text-outline" size={16} color={colors.primary} />
                              <Text style={[bodyText, { fontSize: 12, flexShrink: 1 }]}>{document.label}</Text>
                            </View>
                            <Text style={{ color: statusColor, fontSize: 10, fontWeight: '700' }}>{vehicleDocumentStatusLabel(status)}</Text>
                          </View>
                          {submission?.submittedAt ? (
                            <Text style={[mutedText, { fontSize: 10 }]}>
                              Submitted {new Date(submission.submittedAt).toLocaleDateString()}
                            </Text>
                          ) : null}
                          {status === 'rejected' && submission?.rejectionReason ? (
                            <Text style={{ color: colors.danger, fontSize: 11 }}>
                              Rejection reason: {submission.rejectionReason}
                            </Text>
                          ) : null}
                          {agencyOwned ? (
                            <>
                              {status === 'pending' ? (
                                <Pressable onPress={() => viewDocument({ docType: document.docType }, item._id)}>
                                  <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>View Submission</Text>
                                </Pressable>
                              ) : null}
                              <Text style={[mutedText, { fontSize: 11 }]}>Agency must upload this document for the vehicle.</Text>
                            </>
                          ) : (
                            <>
                              {status === 'pending' ? (
                                <Pressable onPress={() => viewDocument({ docType: document.docType }, item._id)}>
                                  <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>View Submission</Text>
                                </Pressable>
                              ) : (
                                <Pressable
                                  accessibilityRole="button"
                                  disabled={documentUploadLoading}
                                  onPress={() => chooseDocument({
                                    docType: document.docType,
                                    vehicleId: item._id,
                                    label: `${item.vehicleNumber} ${document.label}`
                                  })}
                                  style={{ paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.primary, alignSelf: 'flex-start', opacity: documentUploadLoading ? 0.55 : 1 }}
                                >
                                  <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>
                                    {status === 'rejected' ? 'Re-upload Document' : status === 'approved' ? 'Replace Document' : 'Upload Document'}
                                  </Text>
                                </Pressable>
                              )}
                            </>
                          )}
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
            ) : !loading ? <Text style={mutedText}>Driver profile unavailable.</Text> : null}

            {/* RATINGS & REVIEWS CARD */}
            <View style={[cardStyle, { marginTop: 10, backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[sectionTitle, { color: themeColors.primary, marginBottom: 4 }]}>{t('driver.customerReviews')}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={{ color: themeColors.ink, fontSize: 24, fontWeight: '800' }}>
                      {driverRatingsData?.summary?.rating || driver?.rating || 5.0} ★
                    </Text>
                    <Text style={{ color: themeColors.muted, fontSize: 12 }}>
                      ({driverRatingsData?.summary?.ratingCount || driver?.ratingCount || 0} reviews · {driverRatingsData?.summary?.totalTrips || driver?.totalTrips || 0} trips)
                    </Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setReviewsModalOpen(true);
                    fetchRatings();
                  }}
                  style={{ backgroundColor: themeColors.primarySoft, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: themeColors.primary, flexShrink: 0 }}
                >
                  <Text style={{ color: themeColors.primary, fontSize: 12, fontWeight: '800' }}>{t('driver.seeReviews')}</Text>
                </Pressable>
              </View>
            </View>

            {/* LANGUAGE & THEME SETTINGS */}
            <LanguageThemeCard />

            {/* CUSTOMER SUPPORT */}
            <View style={[cardStyle, { marginTop: 10, backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <Text style={[bodyText, { color: themeColors.ink }]}>{t('driver.supportTitle')}</Text>
              <Text style={[mutedText, { marginTop: 4, marginBottom: 12, fontSize: 12, color: themeColors.muted }]}>
                {t('driver.supportDesc')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => Linking.openURL('tel:18001234567').catch(() => { })}
                  style={{ flex: 1, minWidth: 130, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: themeColors.surfaceAlt, borderWidth: 1, borderColor: themeColors.border, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 8 }}
                >
                  <Ionicons name="call-outline" size={15} color={themeColors.primary} />
                  <Text style={{ color: themeColors.ink, fontWeight: '700', fontSize: 12 }} numberOfLines={1}>{t('driver.callHelpline')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => Linking.openURL('mailto:help@loadbalbin.com').catch(() => { })}
                  style={{ flex: 1, minWidth: 130, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: themeColors.surfaceAlt, borderWidth: 1, borderColor: themeColors.border, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 8 }}
                >
                  <Ionicons name="mail-outline" size={15} color={themeColors.teal} />
                  <Text style={{ color: themeColors.ink, fontWeight: '700', fontSize: 12 }} numberOfLines={1}>{t('driver.emailSupport')}</Text>
                </Pressable>
              </View>
            </View>
            <ActionButton label={t('common.signOut')} secondary onPress={logout} style={{ marginTop: 8 }} />
          </>
        )}
      </ScrollView>

      {/* CHANGE AGENCY MODAL */}
      <Modal visible={changeAgencyModalOpen} transparent animationType="fade" onRequestClose={() => setChangeAgencyModalOpen(false)}>
        <Pressable onPress={() => setChangeAgencyModalOpen(false)} style={{ flex: 1, backgroundColor: '#0009', justifyContent: 'center', padding: 20 }}>
          <Pressable onPress={(event) => event.stopPropagation()} style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 20, maxHeight: '80%', borderWidth: 1, borderColor: colors.border, gap: 12 }}>
            <Text style={{ color: colors.ink, fontSize: 18, fontWeight: '800' }}>Request Agency Association</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              Choose a verified transport agency to submit a new association request, or select Independent Driver.
            </Text>
            {changeAgencyError ? (
              <Text style={{ color: colors.danger, fontSize: 12 }}>{changeAgencyError}</Text>
            ) : null}
            {agenciesLoading ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <ScrollView style={{ maxHeight: 260 }}>
                <Pressable
                  onPress={() => submitChangeAgency('')}
                  disabled={changeAgencySubmitting}
                  style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}
                >
                  <Text style={{ color: colors.primary, fontWeight: '800' }}>Independent Driver / No Agency</Text>
                  <Text style={{ color: colors.muted, fontSize: 11, marginTop: 2 }}>Self-managed vehicle and dispatches</Text>
                </Pressable>
                {agenciesList.map((ag) => (
                  <Pressable
                    key={ag._id}
                    onPress={() => submitChangeAgency(String(ag._id))}
                    disabled={changeAgencySubmitting}
                    style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}
                  >
                    <Text style={{ color: colors.ink, fontWeight: '700' }}>{ag.agencyName}</Text>
                    {ag.city ? <Text style={{ color: colors.muted, fontSize: 11, marginTop: 2 }}>{ag.city}</Text> : null}
                  </Pressable>
                ))}
              </ScrollView>
            )}
            <ActionButton
              label="Cancel"
              secondary
              onPress={() => setChangeAgencyModalOpen(false)}
              disabled={changeAgencySubmitting}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* NOTIFICATIONS MODAL */}
      <Modal
        visible={showNotificationsModal}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setShowNotificationsModal(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom', 'left', 'right']}>
          <View style={{ paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.ink, fontSize: 18, fontWeight: '800' }}>Notifications</Text>
            <Pressable
              accessibilityLabel="Close notifications"
              onPress={() => setShowNotificationsModal(false)}
              style={{ padding: 6 }}
            >
              <Ionicons name="close" size={24} color={colors.ink} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
            {notifications.length === 0 ? (
              <View style={[cardStyle, { alignItems: 'center', padding: 32 }]}>
                <Ionicons name="notifications-off-outline" size={36} color={colors.muted} style={{ marginBottom: 10 }} />
                <Text style={bodyText}>No notifications</Text>
                <Text style={[mutedText, { marginTop: 4 }]}>You're all caught up!</Text>
              </View>
            ) : null}

            {notifications.map((item) => (
              <View key={item._id} style={[cardStyle, { padding: 16, borderLeftWidth: 3, borderLeftColor: colors.primary }]}>
                <Text style={[bodyText, { fontSize: 15 }]}>{item.title}</Text>
                <Text style={[mutedText, { marginTop: 6, lineHeight: 18 }]}>{item.message}</Text>
                <Text style={[labelStyle, { fontSize: 10, marginTop: 10 }]}>
                  {item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}
                </Text>
              </View>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={profilePhotoModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!profilePhotoUploading) {
            setProfilePhotoModalOpen(false);
            setProfilePhotoAsset(null);
            setProfilePhotoError('');
          }
        }}
      >
        <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.75)' }}>
          <View style={[cardStyle, { padding: 18, gap: 12, borderColor: colors.primary, borderWidth: 1 }]}>
            <Text style={[bodyText, { fontSize: 17, fontWeight: '800' }]}>Update Profile Photo</Text>
            <Text style={[mutedText, { fontSize: 12, lineHeight: 18 }]}>
              Choose a JPG, JPEG, or PNG image up to 5 MB.
            </Text>
            {profilePhotoError ? (
              <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 12, lineHeight: 17 }}>
                {profilePhotoError}
              </Text>
            ) : null}
            {profilePhotoAsset ? (
              <>
                <Image
                  source={{ uri: profilePhotoAsset.uri }}
                  resizeMode="cover"
                  style={{ width: 180, height: 180, borderRadius: 90, alignSelf: 'center', backgroundColor: colors.card2 }}
                />
                <Text style={[mutedText, { fontSize: 11, textAlign: 'center' }]} numberOfLines={1}>
                  {profilePhotoAsset.fileName}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={profilePhotoUploading}
                  onPress={() => {
                    setProfilePhotoAsset(null);
                    setProfilePhotoError('');
                  }}
                  style={{ alignSelf: 'center', paddingVertical: 5 }}
                >
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>Choose a different photo</Text>
                </Pressable>
              </>
            ) : (
              <View style={{ gap: 10 }}>
                <ActionButton
                  label="Choose from Gallery"
                  onPress={() => pickProfilePhoto('gallery')}
                  style={{ backgroundColor: colors.primary, borderColor: colors.primary }}
                />
                <ActionButton
                  label="Take a Photo"
                  secondary
                  onPress={() => pickProfilePhoto('camera')}
                />
              </View>
            )}
            {profilePhotoUploading ? (
              <View style={{ gap: 6 }}>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.card2, overflow: 'hidden' }}>
                  <View style={{ width: `${profilePhotoProgress}%`, height: '100%', backgroundColor: colors.primary }} />
                </View>
                <Text style={[mutedText, { fontSize: 11 }]}>
                  Uploading… {profilePhotoProgress}%
                </Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <ActionButton
                label="Cancel"
                secondary
                disabled={profilePhotoUploading}
                onPress={() => {
                  setProfilePhotoModalOpen(false);
                  setProfilePhotoAsset(null);
                  setProfilePhotoError('');
                }}
                style={{ flex: 1 }}
              />
              {profilePhotoAsset ? (
                <ActionButton
                  label={profilePhotoUploading ? 'Saving…' : profilePhotoUri ? 'Update Photo' : 'Save Photo'}
                  disabled={profilePhotoUploading}
                  onPress={saveProfilePhoto}
                  style={{ flex: 1 }}
                />
              ) : null}
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(documentReplacementConfirmation)}
        transparent
        animationType="fade"
        onRequestClose={() => setDocumentReplacementConfirmation(null)}
      >
        <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.75)' }}>
          <View style={[cardStyle, { padding: 18, gap: 12, borderColor: colors.warning, borderWidth: 1 }]}>
            <Text style={[bodyText, { fontSize: 17, fontWeight: '800' }]}>Update approved document?</Text>
            <Text style={[mutedText, { fontSize: 13, lineHeight: 19 }]}>
              Replacing {documentReplacementConfirmation?.label} will send the new document for review. Its status will become Pending until the Super Admin reviews it.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <ActionButton
                label="Cancel"
                secondary
                onPress={() => setDocumentReplacementConfirmation(null)}
                style={{ flex: 1 }}
              />
              <ActionButton
                label="Choose Document"
                onPress={() => {
                  const replacement = documentReplacementConfirmation;
                  setDocumentReplacementConfirmation(null);
                  if (replacement) chooseDocument(replacement);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(selectedDocument)}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (!documentUploadLoading) setSelectedDocument(null);
        }}
      >
        <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.75)' }}>
          <View style={[cardStyle, { padding: 18, gap: 12, borderColor: colors.primary, borderWidth: 1 }]}>
            <Text style={[bodyText, { fontSize: 17, fontWeight: '800' }]}>
              Submit {selectedDocument?.label}
            </Text>
            {documentUploadError ? (
              <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 12, lineHeight: 17 }}>
                {documentUploadError}
              </Text>
            ) : null}
            <Text style={[mutedText, { fontSize: 12, lineHeight: 18 }]}>
              Accepted formats: JPEG, PNG, WebP, or PDF. Maximum file size: 5 MB.
            </Text>
            {selectedDocument?.file?.mimeType?.startsWith('image/') ? (
              <Image
                source={{ uri: selectedDocument.file.uri }}
                resizeMode="contain"
                style={{ width: '100%', height: 180, borderRadius: 8, backgroundColor: colors.surface }}
              />
            ) : (
              <View style={{ padding: 16, borderRadius: 8, backgroundColor: colors.surface, alignItems: 'center', gap: 6 }}>
                <Ionicons name="document-text-outline" size={30} color={colors.primary} />
                <Text style={[bodyText, { fontSize: 12, textAlign: 'center' }]}>{selectedDocument?.file?.name}</Text>
              </View>
            )}
            <Text style={[mutedText, { fontSize: 11 }]} numberOfLines={1}>
              {selectedDocument?.file?.name}
            </Text>
            {documentUploadLoading ? (
              <View style={{ gap: 6 }}>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface, overflow: 'hidden' }}>
                  <View style={{ width: `${documentUploadProgress}%`, height: '100%', backgroundColor: colors.primary }} />
                </View>
                <Text style={[mutedText, { fontSize: 11 }]}>{documentUploadProgress}% uploaded</Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <ActionButton
                label="Cancel"
                secondary
                disabled={documentUploadLoading}
                onPress={() => {
                  setSelectedDocument(null);
                  setDocumentUploadError('');
                }}
                style={{ flex: 1 }}
              />
              <ActionButton
                label={documentUploadLoading ? 'Uploading…' : 'Upload / Submit'}
                disabled={documentUploadLoading}
                onPress={submitDocument}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* TRIP DETAILS MODAL */}
      <Modal
        visible={Boolean(selectedTripDetails)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setNavigationError('');
          setSelectedTripDetails(null);
        }}
      >
        <Pressable
          onPress={() => {
            setNavigationError('');
            setSelectedTripDetails(null);
          }}
          style={{ flex: 1, backgroundColor: '#000A', justifyContent: 'flex-end' }}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              maxHeight: '85%',
              padding: 20,
              paddingBottom: Math.max(insets.bottom, 16)
            }}
          >
            {selectedTripDetails && (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                {/* Header */}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 10 }}>
                  <View>
                    <Text style={{ color: colors.teal, fontSize: 15, fontWeight: '800' }}>
                      #{selectedTripDetails.bookingId || 'BOOKING'}
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: 11, marginTop: 1 }}>
                      {String(selectedTripDetails.bookingMode || '').toLowerCase() === 'scheduled' ? 'Scheduled Booking' : 'Instant Dispatch'}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSelectedTripDetails(null)}
                    style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Ionicons name="close" size={20} color={colors.muted} />
                  </Pressable>
                </View>

                {/* Status & Fare */}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.card, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
                  <View>
                    <Text style={[labelStyle, { fontSize: 10 }]}>Fare Amount</Text>
                    <Text style={{ color: colors.accent, fontSize: 22, fontWeight: '800', marginTop: 2 }}>
                      ₹{selectedTripDetails.finalFare || selectedTripDetails.estimatedFare || 0}
                    </Text>
                    <Text style={{ color: (selectedTripDetails.paymentMethod || 'COD') === 'COD' ? colors.green : colors.primary, fontSize: 11, fontWeight: '700', marginTop: 2 }}>
                      {(selectedTripDetails.paymentMethod || 'COD') === 'COD' ? 'Cash on Delivery (COD)' : 'Paid Online (Razorpay)'}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <View style={{
                      backgroundColor: selectedTripDetails.paymentStatus === 'paid' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                      marginBottom: 4
                    }}>
                      <Text style={{
                        color: selectedTripDetails.paymentStatus === 'paid' ? colors.green : colors.warning,
                        fontSize: 10,
                        fontWeight: '800',
                        textTransform: 'uppercase'
                      }}>
                        {selectedTripDetails.paymentStatus === 'paid'
                          ? 'PAID'
                          : selectedTripDetails.paymentStatus === 'partially_paid'
                            ? 'PARTIALLY PAID'
                            : selectedTripDetails.paymentStatus === 'refund_pending'
                              ? 'REFUND PENDING'
                              : 'PAYMENT PENDING'}
                      </Text>
                    </View>
                    <Text style={{ color: colors.muted, fontSize: 11, textTransform: 'capitalize' }}>
                      Status: <Text style={{ color: colors.ink, fontWeight: '700' }}>{selectedTripDetails.bookingStatus}</Text>
                    </Text>
                  </View>
                </View>

                {/* Route details */}
                <View style={{ backgroundColor: colors.card, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, gap: 8 }}>
                  <Text style={sectionTitle}>TRIP ROUTE</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green, marginTop: 5 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[labelStyle, { fontSize: 10 }]}>Pickup Location</Text>
                      <Text style={[bodyText, { marginTop: 1, fontSize: 13 }]}>{selectedTripDetails.pickup?.address || 'Pickup address'}</Text>
                    </View>
                  </View>
                  <View style={{ width: 1, height: 8, backgroundColor: colors.border, marginLeft: 3 }} />
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: 5 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[labelStyle, { fontSize: 10 }]}>Drop Location</Text>
                      <Text style={[bodyText, { marginTop: 1, fontSize: 13 }]}>{selectedTripDetails.drop?.address || 'Drop address'}</Text>
                    </View>
                  </View>
                  {selectedTripDetails.distanceKm ? (
                    <Text style={{ color: colors.muted, fontSize: 11, marginTop: 2 }}>
                      Estimated Road Distance: <Text style={{ color: colors.ink, fontWeight: '700' }}>{selectedTripDetails.distanceKm} km</Text>
                    </Text>
                  ) : null}
                  {String(selectedTripDetails.bookingMode || '').toLowerCase() === 'scheduled' && selectedTripDetails.preferredPickupDate && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, backgroundColor: 'rgba(245, 158, 11, 0.12)', padding: 8, borderRadius: 6 }}>
                      <Ionicons name="calendar" size={13} color={colors.warning} />
                      <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '700' }}>
                        Pickup: {formatPickupDate(selectedTripDetails.preferredPickupDate)} {selectedTripDetails.preferredPickupTime ? `at ${selectedTripDetails.preferredPickupTime}` : ''}
                      </Text>
                    </View>
                  )}
                  {canShowNavigateRoute(selectedTripDetails) ? (
                    <View style={{ marginTop: 6, gap: 6 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Navigate Route"
                        accessibilityState={{ disabled: navigationLoading, busy: navigationLoading }}
                        disabled={navigationLoading}
                        onPress={() => handleNavigateRoute(selectedTripDetails)}
                        style={({ pressed }) => ({
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          backgroundColor: colors.primary,
                          paddingVertical: 12,
                          paddingHorizontal: 16,
                          borderRadius: 10,
                          opacity: navigationLoading ? 0.7 : (pressed ? 0.9 : 1)
                        })}
                      >
                        {navigationLoading ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Ionicons name="navigate" size={18} color="#FFFFFF" />
                        )}
                        <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>
                          {navigationLoading ? 'Fetching GPS…' : 'Navigate Route'}
                        </Text>
                      </Pressable>
                      {navigationError ? (
                        <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>
                          {navigationError}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>

                {/* Customer Details */}
                <View style={{ backgroundColor: colors.card, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, gap: 8 }}>
                  <Text style={sectionTitle}>CUSTOMER DETAILS</Text>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View>
                      <Text style={[bodyText, { fontSize: 14 }]}>{selectedTripDetails.customer?.name || 'Customer'}</Text>
                      <Text style={[mutedText, { marginTop: 1, fontSize: 12 }]}>{selectedTripDetails.customer?.phone || 'Phone unavailable'}</Text>
                    </View>
                    {selectedTripDetails.customer?.phone ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => Linking.openURL(`tel:${selectedTripDetails.customer.phone}`).catch(() => { })}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
                      >
                        <Ionicons name="call" size={14} color="#fff" />
                        <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>Call Customer</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  {selectedTripDetails.customerNote ? (
                    <View style={{ backgroundColor: colors.card2, padding: 8, borderRadius: 6, marginTop: 2 }}>
                      <Text style={[labelStyle, { fontSize: 10, marginBottom: 1 }]}>Customer Note</Text>
                      <Text style={[mutedText, { fontSize: 11, color: colors.ink }]}>{selectedTripDetails.customerNote}</Text>
                    </View>
                  ) : null}
                </View>

                {/* Cargo & Vehicle */}
                <View style={{ backgroundColor: colors.card, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, gap: 6 }}>
                  {(() => {
                    const isPassengerRide = selectedTripDetails.serviceCategory === 'EV_PASSENGER' ||
                      selectedTripDetails.serviceCategory === 'TAXI' ||
                      ['electric-rickshaw', 'electric-passenger-three-wheeler', 'other-electric-passenger', 'sedan', 'hatchback', 'suv'].includes(selectedTripDetails.vehicleType);
                    
                    if (isPassengerRide) {
                      return (
                        <>
                          <Text style={sectionTitle}>PASSENGER SERVICE SPECIFICATIONS</Text>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={mutedText}>Service:</Text>
                            <Text style={[bodyText, { fontSize: 12 }]}>
                              {selectedTripDetails.serviceCategory === 'EV_PASSENGER' || selectedTripDetails.serviceCategory === 'EV_GOODS'
                                ? 'EV Passenger'
                                : 'Taxi'}
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={mutedText}>Purpose:</Text>
                            <Text style={[bodyText, { fontSize: 12 }]}>Passenger Transportation</Text>
                          </View>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={mutedText}>Passengers:</Text>
                            <Text style={[bodyText, { fontSize: 12 }]}>{selectedTripDetails.passengerCount || 1} passenger(s)</Text>
                          </View>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={mutedText}>Required Vehicle Type:</Text>
                            <Text style={[bodyText, { fontSize: 12, textTransform: 'capitalize' }]}>{(selectedTripDetails.vehicleType || 'Passenger Vehicle').replace(/-/g, ' ')}</Text>
                          </View>
                          {selectedTripDetails.vehicle ? (
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 4, borderTopWidth: 1, borderTopColor: colors.border }}>
                              <Text style={mutedText}>Assigned Vehicle:</Text>
                              <Text style={[bodyText, { fontSize: 12 }]}>{selectedTripDetails.vehicle.vehicleNumber || selectedTripDetails.vehicle.vehicleModel}</Text>
                            </View>
                          ) : null}
                        </>
                      );
                    }

                    return (
                      <>
                        <Text style={sectionTitle}>CARGO SPECIFICATIONS</Text>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={mutedText}>Service:</Text>
                          <Text style={[bodyText, { fontSize: 12 }]}>Goods Transport</Text>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={mutedText}>Goods / Material:</Text>
                          <Text style={[bodyText, { fontSize: 12 }]}>{selectedTripDetails.goods || 'General Cargo'}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={mutedText}>Quantity:</Text>
                          <Text style={[bodyText, { fontSize: 12 }]}>{selectedTripDetails.quantity ?? 1}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={mutedText}>Weight:</Text>
                          <Text style={[bodyText, { fontSize: 12 }]}>{selectedTripDetails.weight?.value || 0} {selectedTripDetails.weight?.unit || 'kg'}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={mutedText}>Required Vehicle Type:</Text>
                          <Text style={[bodyText, { fontSize: 12, textTransform: 'capitalize' }]}>{(selectedTripDetails.vehicleType || 'Truck').replace(/-/g, ' ')}</Text>
                        </View>
                        {selectedTripDetails.vehicle ? (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 4, borderTopWidth: 1, borderTopColor: colors.border }}>
                            <Text style={mutedText}>Assigned Vehicle:</Text>
                            <Text style={[bodyText, { fontSize: 12 }]}>{selectedTripDetails.vehicle.vehicleNumber || selectedTripDetails.vehicle.vehicleModel}</Text>
                          </View>
                        ) : null}
                        {selectedTripDetails.loadingRequired ? (
                          <Text style={mutedText}>Loading: {selectedTripDetails.loadingInstructions || 'Assistance requested'}</Text>
                        ) : null}
                        {selectedTripDetails.unloadingRequired ? (
                          <Text style={mutedText}>Unloading: {selectedTripDetails.unloadingInstructions || 'Assistance requested'}</Text>
                        ) : null}
                      </>
                    );
                  })()}
                </View>

                {/* Action buttons inside details modal */}
                <View style={{ gap: 8, marginTop: 4, marginBottom: 16 }}>
                  {selectedTripDetails.bookingStatus === 'pending' && (
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <ActionButton
                        label="Reject"
                        secondary
                        disabled={Boolean(actionLoadingId)}
                        onPress={async () => {
                          await runAction('reject', selectedTripDetails);
                          setSelectedTripDetails(null);
                        }}
                        style={{ flex: 1 }}
                      />
                      <ActionButton
                        label="Accept Booking"
                        disabled={Boolean(actionLoadingId)}
                        onPress={async () => {
                          await runAction('accept', selectedTripDetails);
                          setSelectedTripDetails(null);
                        }}
                        style={{ flex: 2 }}
                      />
                    </View>
                  )}

                  {selectedTripDetails.bookingStatus === 'accepted' &&
                    ['EV_GOODS', 'GOODS_TAXI'].includes(selectedTripDetails.serviceCategory) &&
                    !selectedTripDetails.pickupArrivedAt && (
                    <ActionButton
                      label="Confirm Pickup Arrival"
                      disabled={Boolean(actionLoadingId)}
                      onPress={async () => {
                        await runAction('pickup_arrived', selectedTripDetails);
                        setSelectedTripDetails(null);
                      }}
                    />
                  )}

                  {selectedTripDetails.bookingStatus === 'accepted' &&
                    ['EV_GOODS', 'GOODS_TAXI'].includes(selectedTripDetails.serviceCategory) &&
                    selectedTripDetails.pickupArrivedAt && !selectedTripDetails.loadedAt && (
                    <ActionButton
                      label="Confirm Loading"
                      disabled={Boolean(actionLoadingId)}
                      onPress={async () => {
                        await runAction('loaded', selectedTripDetails);
                        setSelectedTripDetails(null);
                      }}
                    />
                  )}

                  {selectedTripDetails.bookingStatus === 'accepted' &&
                    (!['EV_GOODS', 'GOODS_TAXI'].includes(selectedTripDetails.serviceCategory) ||
                      selectedTripDetails.loadedAt) && (
                    <ActionButton
                      label="Start Trip"
                      disabled={Boolean(actionLoadingId)}
                      onPress={async () => {
                        const started = await runAction('start', selectedTripDetails);
                        if (started) setSelectedTripDetails(null);
                      }}
                      style={{ backgroundColor: colors.teal, borderColor: colors.teal }}
                      textStyle={{ color: '#FFFFFF' }}
                    />
                  )}

                  {selectedTripDetails.bookingStatus === 'in-progress' &&
                    ['EV_GOODS', 'GOODS_TAXI'].includes(selectedTripDetails.serviceCategory) &&
                    !selectedTripDetails.destinationArrivedAt && (
                    <ActionButton
                      label="Confirm Destination Arrival"
                      disabled={Boolean(actionLoadingId)}
                      onPress={async () => {
                        await runAction('destination_arrived', selectedTripDetails);
                        setSelectedTripDetails(null);
                      }}
                    />
                  )}

                  {selectedTripDetails.bookingStatus === 'in-progress' &&
                    ['EV_GOODS', 'GOODS_TAXI'].includes(selectedTripDetails.serviceCategory) &&
                    selectedTripDetails.destinationArrivedAt && !selectedTripDetails.unloadedAt && (
                    <ActionButton
                      label="Confirm Unloading / Delivery"
                      disabled={Boolean(actionLoadingId)}
                      onPress={async () => {
                        await runAction('unloaded', selectedTripDetails);
                        setSelectedTripDetails(null);
                      }}
                    />
                  )}

                  {selectedTripDetails.bookingStatus === 'in-progress' &&
                    !selectedTripDetails.tripCompletedAt &&
                    (!['EV_GOODS', 'GOODS_TAXI'].includes(selectedTripDetails.serviceCategory) ||
                      selectedTripDetails.unloadedAt) && (
                    <>
                      <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12, gap: 8, borderWidth: 1, borderColor: colors.border }}>
                        <Text style={{ color: colors.ink, fontWeight: '800', fontSize: 13 }}>Post-trip adjustments (optional)</Text>
                        <Text style={{ color: colors.muted, fontSize: 11, lineHeight: 16 }}>
                          Only customer-requested waits or customer unavailability may be submitted. Traffic, driver delays, and breakdowns are not billable. The customer must approve all charges.
                        </Text>
                        <TextInput
                          value={completionWaitingMinutes}
                          onChangeText={setCompletionWaitingMinutes}
                          placeholder="Billable waiting time in minutes"
                          placeholderTextColor={colors.muted}
                          keyboardType="decimal-pad"
                          style={{ color: colors.ink, borderColor: colors.border, borderWidth: 1, borderRadius: 8, padding: 10 }}
                        />
                        {[
                          ['customer_requested', 'Customer requested a wait'],
                          ['customer_unavailable', 'Customer was unavailable']
                        ].map(([reason, label]) => (
                          <Pressable
                            key={reason}
                            onPress={() => setCompletionWaitingReason(reason)}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                          >
                            <Ionicons
                              name={completionWaitingReason === reason ? 'radio-button-on' : 'radio-button-off'}
                              size={17}
                              color={completionWaitingReason === reason ? colors.primary : colors.muted}
                            />
                            <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
                          </Pressable>
                        ))}
                        <TextInput
                          value={completionActualDistanceKm}
                          onChangeText={setCompletionActualDistanceKm}
                          placeholder={`Actual trip distance in km (estimated ${Number(selectedTripDetails.distanceKm ?? selectedTripDetails.pricingSnapshot?.distanceKm ?? 0).toFixed(2)} km) *`}
                          placeholderTextColor={colors.muted}
                          keyboardType="decimal-pad"
                          style={{ color: colors.ink, borderColor: colors.border, borderWidth: 1, borderRadius: 8, padding: 10 }}
                        />
                        {Number.isFinite(Number(selectedTripDetails.distanceKm ?? selectedTripDetails.pricingSnapshot?.distanceKm)) &&
                          Number(selectedTripDetails.distanceKm ?? selectedTripDetails.pricingSnapshot?.distanceKm) > 0 && (
                          <Pressable
                            accessibilityRole="button"
                            onPress={() =>
                              setCompletionActualDistanceKm(
                                String(Number(selectedTripDetails.distanceKm ?? selectedTripDetails.pricingSnapshot?.distanceKm))
                              )
                            }
                            style={{
                              alignSelf: 'flex-start',
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                              backgroundColor: 'rgba(8, 169, 245, 0.12)',
                              borderColor: colors.primary,
                              borderWidth: 1,
                              borderRadius: 8,
                              paddingHorizontal: 10,
                              paddingVertical: 6
                            }}
                          >
                            <Ionicons name="navigate-outline" size={14} color={colors.primary} />
                            <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>
                              Use Estimated Route Distance ({Number(selectedTripDetails.distanceKm ?? selectedTripDetails.pricingSnapshot?.distanceKm).toFixed(2)} km)
                            </Text>
                          </Pressable>
                        )}
                        <Text style={{ color: colors.muted, fontSize: 11 }}>
                          Required to calculate your final fare. Enter the actual route distance, including any detour.
                        </Text>
                        <TextInput
                          value={completionExtraDistanceReason}
                          onChangeText={setCompletionExtraDistanceReason}
                          placeholder="Reason for extra distance (customer approval required)"
                          placeholderTextColor={colors.muted}
                          style={{ color: colors.ink, borderColor: colors.border, borderWidth: 1, borderRadius: 8, padding: 10 }}
                        />
                      </View>
                      <ActionButton
                        label={actionLoadingId === selectedTripDetails._id ? 'Completing…' : 'Complete Trip'}
                        disabled={
                          Boolean(actionLoadingId) ||
                          !completionActualDistanceKm.trim() ||
                          !Number.isFinite(Number(completionActualDistanceKm)) ||
                          Number(completionActualDistanceKm) < 0
                        }
                        onPress={async () => {
                          const parsedDist = Number(completionActualDistanceKm.trim());
                          if (!completionActualDistanceKm.trim() || !Number.isFinite(parsedDist) || parsedDist < 0) {
                            setError('Actual trip distance must be a valid non-negative number.');
                            return;
                          }
                          const completed = await runAction('complete', selectedTripDetails, {
                            waitingMinutes: Number(completionWaitingMinutes || 0),
                            waitingReason: completionWaitingReason,
                            actualDistanceKm: parsedDist,
                            extraDistanceReason: completionExtraDistanceReason.trim()
                          });
                          if (completed) {
                            setSelectedTripDetails(null);
                            setCompletionWaitingMinutes('');
                            setCompletionWaitingReason('');
                            setCompletionActualDistanceKm('');
                            setCompletionExtraDistanceReason('');
                          }
                        }}
                        style={{ backgroundColor: colors.green, borderColor: colors.green }}
                        textStyle={{ color: '#FFFFFF' }}
                      />
                    </>
                  )}

                  {(selectedTripDetails.paymentMethod || 'COD') === 'COD' && selectedTripDetails.paymentStatus !== 'paid' && (selectedTripDetails.bookingStatus === 'completed' || Boolean(selectedTripDetails.tripCompletedAt)) && selectedTripDetails.settlementStatus !== 'awaiting_customer_approval' && (
                    <ActionButton
                      label={`Confirm Cash Collection (₹${selectedTripDetails.finalFare || selectedTripDetails.estimatedFare || 0})`}
                      disabled={Boolean(actionLoadingId)}
                      onPress={async () => {
                        await runAction('collect-cash', selectedTripDetails);
                        setSelectedTripDetails(null);
                      }}
                      style={{ backgroundColor: colors.warning, borderColor: colors.warning }}
                      textStyle={{ color: '#FFFFFF' }}
                    />
                  )}
                </View>
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* START TRIP OTP VERIFICATION MODAL (EV PASSENGER & TAXI) */}
      <Modal
        visible={Boolean(otpModalBooking)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!actionLoadingId) setOtpModalBooking(null);
        }}
      >
        <Pressable
          onPress={() => {
            if (!actionLoadingId) setOtpModalBooking(null);
          }}
          style={{
            flex: 1,
            backgroundColor: '#000B',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 16
          }}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              width: '90%',
              maxWidth: 360,
              alignSelf: 'center',
              boxSizing: 'border-box',
              overflow: 'hidden',
              backgroundColor: colors.card,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 18,
              gap: 14
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%', maxWidth: '100%', minWidth: 0, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, maxWidth: '100%' }}>
                <View style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  backgroundColor: 'rgba(8, 169, 245, 0.15)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <Ionicons name="key-outline" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: colors.ink, fontSize: 16, fontWeight: '800' }}>Enter Start Trip OTP</Text>
                  <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
                    Ask the customer for the 6-digit OTP to start #{otpModalBooking?.bookingId}
                  </Text>
                </View>
              </View>
              <Pressable
                disabled={Boolean(actionLoadingId)}
                onPress={() => setOtpModalBooking(null)}
                hitSlop={10}
                style={{ flexShrink: 0 }}
              >
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6, width: '100%', maxWidth: '100%', minWidth: 0 }}>
              {otpDigits.map((digit, index) => (
                <TextInput
                  key={index}
                  ref={(el) => {
                    otpInputRefs.current[index] = el;
                  }}
                  value={digit}
                  onChangeText={(text) => handleOtpDigitChange(index, text)}
                  onKeyPress={({ nativeEvent }) => handleOtpKeyPress(index, nativeEvent.key)}
                  keyboardType="number-pad"
                  maxLength={6}
                  selectTextOnFocus
                  editable={!actionLoadingId}
                  accessibilityLabel={`OTP digit ${index + 1}`}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    width: 0,
                    maxWidth: 48,
                    height: 48,
                    paddingHorizontal: 0,
                    boxSizing: 'border-box',
                    borderRadius: 10,
                    borderWidth: 1.5,
                    borderColor: otpError ? colors.danger : digit ? colors.primary : colors.border,
                    backgroundColor: colors.surface,
                    color: colors.ink,
                    fontSize: 20,
                    fontWeight: '800',
                    textAlign: 'center'
                  }}
                />
              ))}
            </View>

            {otpError ? (
              <View style={{
                width: '100%',
                maxWidth: '100%',
                minWidth: 0,
                backgroundColor: 'rgba(239, 68, 68, 0.14)',
                borderColor: colors.danger,
                borderWidth: 1,
                borderRadius: 10,
                padding: 10
              }}>
                <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700' }}>{otpError}</Text>
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, width: '100%', maxWidth: '100%', minWidth: 0 }}>
              <ActionButton
                label="Cancel"
                secondary
                disabled={Boolean(actionLoadingId)}
                onPress={() => setOtpModalBooking(null)}
                style={{ flex: 1, minWidth: 100 }}
              />
              <ActionButton
                label={actionLoadingId === otpModalBooking?._id ? 'Verifying…' : 'Verify OTP'}
                disabled={Boolean(actionLoadingId) || otpDigits.join('').length !== 6}
                onPress={handleVerifyStartOtp}
                style={{ flex: 2, minWidth: 140, backgroundColor: colors.teal, borderColor: colors.teal }}
                textStyle={{ color: '#FFFFFF' }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* CUSTOMER REVIEWS MODAL */}
      <Modal
        visible={reviewsModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setReviewsModalOpen(false)}
      >
        <Pressable
          onPress={() => setReviewsModalOpen(false)}
          style={{ flex: 1, backgroundColor: '#000A', justifyContent: 'flex-end' }}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              maxHeight: '80%',
              padding: 20
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 12 }}>
              <Text style={{ color: colors.ink, fontSize: 18, fontWeight: '800' }}>Customer Reviews & Ratings</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setReviewsModalOpen(false)}
                style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="close" size={20} color={colors.muted} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 14 }}>
              {ratingsLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />
              ) : !driverRatingsData?.ratings || driverRatingsData.ratings.length === 0 ? (
                <View style={{ alignItems: 'center', paddingVertical: 32 }}>
                  <Ionicons name="star-outline" size={40} color={colors.muted} style={{ marginBottom: 10 }} />
                  <Text style={bodyText}>No customer reviews yet.</Text>
                  <Text style={[mutedText, { marginTop: 4, textAlign: 'center' }]}>
                    Customer feedback and ratings will appear here after you complete trips.
                  </Text>
                </View>
              ) : (
                driverRatingsData.ratings.map((rev) => (
                  <View key={rev._id} style={{ backgroundColor: colors.card, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={[bodyText, { fontSize: 14 }]}>{rev.customer?.name || 'Verified Customer'}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Ionicons
                            key={star}
                            name={star <= rev.rating ? 'star' : 'star-outline'}
                            size={14}
                            color={star <= rev.rating ? colors.accent : colors.muted}
                          />
                        ))}
                      </View>
                    </View>
                    {rev.feedback ? (
                      <Text style={{ color: colors.ink, fontSize: 13, lineHeight: 18, fontStyle: 'italic', marginTop: 2 }}>
                        &ldquo;{rev.feedback}&rdquo;
                      </Text>
                    ) : null}
                    <Text style={{ color: colors.muted, fontSize: 10, marginTop: 4 }}>
                      {new Date(rev.createdAt).toLocaleDateString()} {rev.booking?.bookingId ? `· Booking #${rev.booking.bookingId}` : ''}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* BOTTOM NAVIGATION */}
      <View style={{
        backgroundColor: themeColors.surface,
        borderTopWidth: 1,
        borderColor: themeColors.border,
        flexDirection: 'row',
        paddingBottom: Math.max(insets.bottom, 10),
        paddingTop: 10
      }}>
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          const tabLabel = t(`tabs.${tab.id.toLowerCase()}`);
          return (
            <Pressable
              key={tab.id}
              onPress={() => {
                const returningFromProfile = activeTab === 'Profile' && tab.id !== 'Profile';
                setActiveTab(tab.id);
                if (returningFromProfile) setRefreshKey((key) => key + 1);
                setError('');
                setNotice('');
              }}
              style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
            >
              {tab.family === 'MaterialCommunityIcons' ? (
                <MaterialCommunityIcons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={24}
                  color={isActive ? themeColors.primary : themeColors.muted}
                  style={{ marginBottom: 6 }}
                />
              ) : (
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={24}
                  color={isActive ? themeColors.primary : themeColors.muted}
                  style={{ marginBottom: 6 }}
                />
              )}
              <Text style={{ color: isActive ? themeColors.primary : themeColors.muted, fontWeight: '700', fontSize: 10 }}>{tabLabel}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <ThemeProvider>
        <LanguageProvider>
          <DriverAppContent />
        </LanguageProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function BookingCard({ booking, actions = [], onAction, actionLoading, onViewDetails }) {
  const pickupDateFormatted = formatPickupDate(booking.preferredPickupDate);
  const isScheduled = String(booking.bookingMode || '').toLowerCase() === 'scheduled';
  const isPending = booking.bookingStatus === 'pending';

  return (
    <View style={cardStyle}>
      {/* HEADER ROW */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, flexShrink: 1, minWidth: 0 }}>
          <Text style={[bodyText, { fontSize: 14, color: colors.teal, fontWeight: '700', flexShrink: 1 }]}>#{booking.bookingId || 'LR-REQUEST'}</Text>
          <Text style={{ color: colors.accent, fontSize: 16, fontWeight: '800' }}>₹{booking.finalFare || booking.estimatedFare || 0}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, maxWidth: '100%', flexShrink: 1 }}>
          {isScheduled ? (
            <View style={{ backgroundColor: 'rgba(245, 158, 11, 0.15)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
              <Text style={{ color: colors.warning, fontSize: 10, fontWeight: '700' }}>SCHEDULED</Text>
            </View>
          ) : (
            <View style={{ backgroundColor: 'rgba(8, 169, 245, 0.15)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
              <Text style={{ color: colors.primary, fontSize: 10, fontWeight: '700' }}>INSTANT</Text>
            </View>
          )}
          <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '600', textTransform: 'capitalize', flexShrink: 1 }}>
            {booking.bookingStatus === 'pending' && (booking.assignmentStatus === 'pending_acceptance' || booking.driver)
              ? 'Awaiting your response'
              : booking.bookingStatus === 'accepted'
                ? 'Driver accepted'
                : booking.bookingStatus}
          </Text>
        </View>
      </View>

      {/* URGENCY / DISPATCH BADGE FOR PENDING REQUESTS */}
      {isPending && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: isScheduled ? 'rgba(245, 158, 11, 0.12)' : 'rgba(239, 68, 68, 0.12)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, marginTop: 8 }}>
          <Ionicons name={isScheduled ? 'calendar' : 'flash'} size={13} color={isScheduled ? colors.warning : colors.accent} />
          <Text style={{ color: isScheduled ? colors.warning : colors.accent, fontSize: 10, fontWeight: '800' }}>
            {isScheduled ? 'SCHEDULED DISPATCH · PLEASE CONFIRM PICKUP' : 'INSTANT DISPATCH · PLEASE RESPOND PROMPTLY'}
          </Text>
        </View>
      )}

      {/* SCHEDULED TIME DETAILS */}
      {isScheduled && pickupDateFormatted && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
          <Ionicons name="calendar-outline" size={14} color={colors.warning} />
          <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '600' }}>
            Pickup: {pickupDateFormatted} {booking.preferredPickupTime ? `at ${booking.preferredPickupTime}` : ''}
          </Text>
        </View>
      )}

      {/* LOCATIONS */}
      <View style={{ gap: 4, marginTop: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green, marginTop: 5 }} />
          <Text style={[bodyText, { flex: 1 }]} numberOfLines={2}>{booking.pickup?.address || 'Pickup location'}</Text>
        </View>
        <View style={{ width: 1, height: 10, backgroundColor: colors.border, marginLeft: 3 }} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: 5 }} />
          <Text style={[bodyText, { flex: 1 }]} numberOfLines={2}>{booking.drop?.address || 'Drop location'}</Text>
        </View>
      </View>

      {/* SPECIFICATIONS */}
      {(() => {
        const isPassenger = booking.serviceCategory === 'EV_PASSENGER' ||
          booking.serviceCategory === 'TAXI' ||
          ['sedan', 'hatchback', 'suv', 'electric-rickshaw', 'electric-passenger-three-wheeler', 'other-electric-passenger'].includes(booking.vehicleType);
        if (isPassenger) {
          return (
            <Text style={[mutedText, { fontSize: 12, marginTop: 12 }]}>
              {(booking.serviceCategory === 'EV_PASSENGER' ? 'EV Passenger' : 'Taxi')} · {(booking.vehicleType || 'Ride').replace(/-/g, ' ')} · {booking.passengerCount ? `${booking.passengerCount} Passengers` : 'Passenger Transportation'}
              {booking.distanceKm ? ` · ${booking.distanceKm} km` : ''}
            </Text>
          );
        }
        return (
          <Text style={[mutedText, { fontSize: 12, marginTop: 12 }]}>
            {(booking.vehicleType || 'Truck').replace(/-/g, ' ')} · {booking.goods || 'General Cargo'} · {booking.weight?.value || 0} {booking.weight?.unit || 'kg'}
            {booking.distanceKm ? ` · ${booking.distanceKm} km` : ''}
          </Text>
        );
      })()}

      {booking.vehicle ? (
        <Text style={[mutedText, { fontSize: 12, marginTop: 6 }]}>
          Vehicle: {booking.vehicle.vehicleNumber || booking.vehicle.vehicleModel || 'Assigned vehicle'}
          {booking.vehicle.seatingCapacity
            ? ` · ${booking.vehicle.seatingCapacity} Seats`
            : booking.vehicle.loadCapacity?.value
              ? ` · Capacity ${booking.vehicle.loadCapacity.value} ${booking.vehicle.loadCapacity.unit || 'kg'}`
              : ''}
        </Text>
      ) : null}

      {/* CUSTOMER INFO & CALL BUTTON */}
      {booking.customer ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, padding: 8, backgroundColor: colors.card2, borderRadius: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={[bodyText, { fontSize: 12 }]}>{booking.customer.name || 'Customer'}</Text>
            <Text style={[mutedText, { fontSize: 11 }]}>{booking.customer.phone || 'No phone'}</Text>
          </View>
          {booking.customer.phone ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => Linking.openURL(`tel:${booking.customer.phone}`).catch(() => { })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primary, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 }}
            >
              <Ionicons name="call" size={12} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>Call</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* PAYMENT INFO */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, padding: 10, backgroundColor: colors.card2, borderRadius: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MaterialCommunityIcons
            name={(booking.paymentMethod || 'COD') === 'COD' ? 'cash-multiple' : 'credit-card-outline'}
            size={18}
            color={(booking.paymentMethod || 'COD') === 'COD' ? colors.green : colors.primary}
          />
          <Text style={{ color: colors.ink, fontSize: 12, fontWeight: '700' }}>
            {(booking.paymentMethod || 'COD') === 'COD' ? 'Cash on Delivery (COD)' : 'Paid Online (Razorpay)'}
          </Text>
        </View>
        <View style={{
          backgroundColor: booking.paymentStatus === 'paid' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)',
          paddingHorizontal: 8,
          paddingVertical: 3,
          borderRadius: 4
        }}>
          <Text style={{
            color: booking.paymentStatus === 'paid' ? colors.green : colors.warning,
            fontSize: 11,
            fontWeight: '800',
            textTransform: 'uppercase'
          }}>
            {booking.paymentStatus === 'paid' ? 'PAID' : 'PENDING'}
          </Text>
        </View>
      </View>

      {/* CUSTOMER NOTE */}
      {booking.customerNote ? (
        <View style={{ marginTop: 8, padding: 8, backgroundColor: colors.card2, borderRadius: 6 }}>
          <Text style={[mutedText, { fontSize: 11 }]}>Note: {booking.customerNote}</Text>
        </View>
      ) : null}
      {booking.rejectedReason ? (
        <Text style={{ color: colors.warning, fontSize: 11, marginTop: 8 }}>
          Previous response: {booking.rejectedReason}
        </Text>
      ) : null}

      {/* VIEW FULL DETAILS BUTTON */}
      {onViewDetails ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => onViewDetails(booking)}
          style={{ marginTop: 10, alignItems: 'center', paddingVertical: 4 }}
        >
          <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>View Full Route & Cargo Details ›</Text>
        </Pressable>
      ) : null}

      {/* ACTIONS */}
      {actions.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 14 }}>
          {actions.map((action) => {
            const isReject = action === 'reject';
            const isCollectCash = action === 'collect-cash';
            const label = action === 'accept'
              ? 'Accept Booking'
              : action === 'start'
                ? 'Start Trip'
                : action === 'complete'
                  ? 'Complete Trip'
                  : action === 'collect-cash'
                    ? `Confirm Cash Collection (₹${booking.finalFare || booking.estimatedFare || 0})`
                    : 'Reject Booking';
            return (
              <View key={action} style={!isReject ? { flex: 2 } : { flex: 1 }}>
                <ActionButton
                  label={actionLoading ? 'Processing…' : label}
                  secondary={isReject}
                  danger={false}
                  disabled={actionLoading}
                  onPress={() => onAction(action, booking)}
                  style={isCollectCash ? { backgroundColor: colors.green, borderColor: colors.green } : {}}
                  textStyle={!isReject ? { color: '#FFFFFF', fontWeight: '800' } : {}}
                />
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const cardStyle = {
  backgroundColor: colors.card,
  borderColor: colors.border,
  borderWidth: 1,
  borderRadius: 16,
  padding: 16,
  shadowColor: '#0F172A',
  shadowOpacity: 0.05,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 2
};
const sectionTitle = { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' };
const bodyText = { color: colors.ink, fontWeight: '700', fontSize: 14 };
const labelStyle = { color: colors.muted, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '600' };
const mutedText = { color: colors.muted, fontSize: 13, fontWeight: '600' };
