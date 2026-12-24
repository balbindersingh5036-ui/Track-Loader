import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SUPPORTED_LANGUAGES, translate } from "../i18n/translations";

export const LANGUAGE_STORAGE_KEY = "loadbalbin.customer.language";
const VALID_CODES = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

const LanguageContext = createContext({
  language: "en",
  ready: true,
  setLanguage: async () => {},
  t: (key, params) => translate("en", key, params),
  supportedLanguages: SUPPORTED_LANGUAGES
});

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState("en");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
      .then((saved) => {
        if (mounted && saved && VALID_CODES.has(saved)) {
          setLanguageState(saved);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const setLanguage = useCallback(async (nextCode) => {
    const normalized = VALID_CODES.has(nextCode) ? nextCode : "en";
    setLanguageState(normalized);
    try {
      await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
    } catch (_) {}
  }, []);

  const t = useCallback(
    (key, params) => translate(language, key, params),
    [language]
  );

  const value = useMemo(
    () => ({
      language,
      ready,
      setLanguage,
      t,
      supportedLanguages: SUPPORTED_LANGUAGES
    }),
    [language, ready, setLanguage, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);
