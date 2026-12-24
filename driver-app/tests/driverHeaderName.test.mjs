import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveDriverDisplayName,
  getDriverInitials
} from '../src/utils/driverProfileHelper.mjs';

test('resolveDriverDisplayName returns driver fullName or user name from profile state', () => {
  assert.equal(
    resolveDriverDisplayName({
      driver: { fullName: 'Rajesh Kumar' },
      user: { name: 'R. Kumar' }
    }),
    'Rajesh Kumar'
  );

  assert.equal(
    resolveDriverDisplayName({
      driver: { fullName: '   ', user: { name: 'Amanpreet Singh' } },
      profile: null,
      user: null
    }),
    'Amanpreet Singh'
  );

  assert.equal(
    resolveDriverDisplayName({
      driver: null,
      profile: null,
      user: { name: 'Vikram Yadav' }
    }),
    'Vikram Yadav'
  );
});

test('resolveDriverDisplayName falls back safely when profile data is missing or null', () => {
  assert.equal(resolveDriverDisplayName(), 'Driver Partner');
  assert.equal(
    resolveDriverDisplayName({
      driver: null,
      profile: null,
      user: null,
      fallback: 'ड्राइवर पार्टनर'
    }),
    'ड्राइवर पार्टनर'
  );
});

test('getDriverInitials generates dynamic initials for multi-word, single-word, and empty names', () => {
  assert.equal(getDriverInitials('Rajesh Kumar'), 'RK');
  assert.equal(getDriverInitials('Gurpreet Singh Gill'), 'GG');
  assert.equal(getDriverInitials('Ramesh'), 'R');
  assert.equal(getDriverInitials('   ', 'DP'), 'DP');
});

test('App.jsx and DriverProfileAvatar render driverNameDisplay with themeColors.text and dynamic initials', () => {
  const appSource = fs.readFileSync(path.resolve('App.jsx'), 'utf8');
  const avatarSource = fs.readFileSync(path.resolve('src/components/DriverProfileAvatar.jsx'), 'utf8');
  const themeSource = fs.readFileSync(path.resolve('src/store/ThemeContext.jsx'), 'utf8');

  assert.match(appSource, /resolveDriverDisplayName\(\{/);
  assert.match(appSource, /getDriverInitials\(driverNameDisplay/);
  assert.match(appSource, /initials=\{driverInitials\}/);
  assert.match(appSource, /color:\s*themeColors\.text[^\n]*\{driverNameDisplay\}/);
  assert.match(avatarSource, /initials\s*=/);
  assert.match(themeSource, /LIGHT_COLORS\s*=\s*\{[\s\S]*?text:\s*"#0F172A"/);
  assert.match(themeSource, /DARK_COLORS\s*=\s*\{[\s\S]*?text:\s*"#F8FAFC"/);
});

test('DriverAppContent calls all React hooks unconditionally before any early return', () => {
  const appSource = fs.readFileSync(path.resolve('App.jsx'), 'utf8');
  const startIdx = appSource.indexOf('function DriverAppContent()');
  const endIdx = appSource.indexOf('function BookingCard(');
  assert.ok(startIdx > 0 && endIdx > startIdx);
  const componentBody = appSource.slice(startIdx, endIdx);

  const firstEarlyReturnIdx = componentBody.indexOf('\n  if (!ready)');
  assert.ok(firstEarlyReturnIdx > 0);
  const afterEarlyReturn = componentBody.slice(firstEarlyReturnIdx);

  assert.doesNotMatch(
    afterEarlyReturn,
    /\b(useState|useEffect|useCallback|useMemo|useRef|useContext|useAppTheme|useLanguage|useSafeAreaInsets)\s*\(/
  );
});

test('Profile & Support section renders all options with themeColors and i18n keys', () => {
  const appSource = fs.readFileSync(path.resolve('App.jsx'), 'utf8');
  assert.match(appSource, /t\('driver\.profileSupportHeading'\)/);
  assert.match(appSource, /t\('driver\.yourAccount'\)/);
  assert.match(appSource, /<LanguageThemeCard\s*\/>/);
  assert.match(appSource, /t\('driver\.supportTitle'\)/);
  assert.match(appSource, /t\('driver\.callHelpline'\)/);
  assert.match(appSource, /t\('driver\.emailSupport'\)/);
  assert.match(appSource, /label=\{t\('common\.signOut'\)\}/);
  assert.match(appSource, /<DriverKycSection[\s\S]*?colors=\{themeColors\}/);
});
