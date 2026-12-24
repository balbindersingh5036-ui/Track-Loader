import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SUPPORTED_LANGUAGES, translations, translate } from "../src/i18n/translations.js";

test("Driver App supports English, Hindi (Devanagari), and Punjabi (Gurmukhi) with English fallback", () => {
  assert.deepEqual(
    SUPPORTED_LANGUAGES.map((l) => l.code),
    ["en", "hi", "pa"]
  );
  assert.equal(SUPPORTED_LANGUAGES[1].nativeLabel, "हिन्दी");
  assert.equal(SUPPORTED_LANGUAGES[2].nativeLabel, "ਪੰਜਾਬੀ");

  assert.equal(translate("en", "driver.navigateRoute"), "Navigate Route");
  assert.equal(translate("hi", "driver.navigateRoute"), "रूट नेविगेट करें");
  assert.equal(translate("pa", "driver.navigateRoute"), "ਰੂਟ ਨੈਵੀਗੇਟ ਕਰੋ");

  assert.equal(translate("fr", "driver.navigateRoute"), "Navigate Route");
  assert.equal(translate("pa", "missing.key"), "missing.key");

  for (const code of ["en", "hi", "pa"]) {
    assert.ok(translations[code].common);
    assert.ok(translations[code].tabs);
    assert.ok(translations[code].agencyTabs);
    assert.ok(translations[code].auth);
    assert.ok(translations[code].driver);
    assert.ok(translations[code].settings);
  }
});

test("Driver App wires LanguageProvider, ThemeProvider, AsyncStorage persistence, and LanguageThemeCard", () => {
  const app = fs.readFileSync(path.resolve("App.jsx"), "utf8");
  const moreTab = fs.readFileSync(path.resolve("src/screens/agency/tabs/MoreTab.jsx"), "utf8");
  const card = fs.readFileSync(path.resolve("src/components/LanguageThemeCard.jsx"), "utf8");
  const langCtx = fs.readFileSync(path.resolve("src/store/LanguageContext.jsx"), "utf8");
  const themeCtx = fs.readFileSync(path.resolve("src/store/ThemeContext.jsx"), "utf8");

  assert.match(app, /<ThemeProvider>/);
  assert.match(app, /<LanguageProvider>/);
  assert.match(app, /<LanguageThemeCard \/>/);
  assert.match(moreTab, /<LanguageThemeCard \/>/);

  assert.match(langCtx, /loadbalbin\.driver\.language/);
  assert.match(langCtx, /AsyncStorage\.getItem/);
  assert.match(langCtx, /AsyncStorage\.setItem/);

  assert.match(themeCtx, /loadbalbin\.driver\.themeMode/);
  assert.match(themeCtx, /useColorScheme/);
  assert.match(themeCtx, /DARK_COLORS/);
  assert.match(themeCtx, /LIGHT_COLORS/);

  assert.match(card, /setLanguage/);
  assert.match(card, /setThemeMode/);
});
