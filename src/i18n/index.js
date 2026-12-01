import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import kn from './kn.json';

export const LANGUAGE_STORAGE_KEY = 'finsight_language';
export const SUPPORTED_LANGUAGES = ['en', 'kn'];

export function normalizeAppLanguage(raw) {
  if (typeof raw !== 'string') return 'en';
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'kn' || cleaned.startsWith('kn-') || cleaned.startsWith('kn_') || cleaned.includes('kannada')) {
    return 'kn';
  }
  return 'en';
}

export function getStoredLanguage() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved) return normalizeAppLanguage(saved);
    }
  } catch {}
  return 'en';
}

export function persistStoredLanguage(lang) {
  const normalized = normalizeAppLanguage(lang);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
    }
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = normalized;
    }
  } catch {}
  return normalized;
}

const initialLanguage = persistStoredLanguage(getStoredLanguage());

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      kn: { translation: kn }
    },
    lng: initialLanguage,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false
    },
    react: {
      useSuspense: false
    }
  });

export default i18n;
