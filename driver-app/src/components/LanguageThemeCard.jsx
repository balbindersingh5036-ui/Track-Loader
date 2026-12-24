import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../store/LanguageContext';
import { useAppTheme } from '../store/ThemeContext';

export default function LanguageThemeCard() {
  const { language, setLanguage, supportedLanguages, t } = useLanguage();
  const { themeMode, setThemeMode, colors } = useAppTheme();

  const themeOptions = [
    { key: 'light', label: t('settings.themeLight'), icon: 'sunny-outline' },
    { key: 'dark', label: t('settings.themeDark'), icon: 'moon-outline' },
    { key: 'system', label: t('settings.themeSystem'), icon: 'phone-portrait-outline' }
  ];

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.border
        }
      ]}
    >
      <Text style={[styles.sectionTitle, { color: colors.primary }]}>{t('settings.title')}</Text>

      <View style={styles.block}>
        <Text style={[styles.label, { color: colors.ink }]}>{t('settings.languageTitle')}</Text>
        <Text style={[styles.sub, { color: colors.muted }]}>{t('settings.languageSub')}</Text>
        <View style={styles.row}>
          {supportedLanguages.map((lang) => {
            const active = language === lang.code;
            return (
              <Pressable
                key={lang.code}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setLanguage(lang.code)}
                style={[
                  styles.pill,
                  {
                    backgroundColor: active ? colors.primary : colors.card2,
                    borderColor: active ? colors.primary : colors.border
                  }
                ]}
              >
                <Text style={[styles.pillText, { color: active ? '#FFFFFF' : colors.ink }]}>
                  {lang.nativeLabel}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.divider, { backgroundColor: colors.border }]} />

      <View style={styles.block}>
        <Text style={[styles.label, { color: colors.ink }]}>{t('settings.themeTitle')}</Text>
        <Text style={[styles.sub, { color: colors.muted }]}>{t('settings.themeSub')}</Text>
        <View style={styles.row}>
          {themeOptions.map((opt) => {
            const active = themeMode === opt.key;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setThemeMode(opt.key)}
                style={[
                  styles.pill,
                  {
                    backgroundColor: active ? colors.primary : colors.card2,
                    borderColor: active ? colors.primary : colors.border
                  }
                ]}
              >
                <Ionicons name={opt.icon} size={14} color={active ? '#FFFFFF' : colors.muted} />
                <Text style={[styles.pillText, { color: active ? '#FFFFFF' : colors.ink }]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    marginTop: 10
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase'
  },
  block: {
    gap: 6
  },
  label: {
    fontSize: 14,
    fontWeight: '700'
  },
  sub: {
    fontSize: 11,
    fontWeight: '500'
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700'
  },
  divider: {
    height: 1
  }
});
