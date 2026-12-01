import React, { useContext } from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AppContext } from '../../context/AppContext.jsx';
import { getStoredLanguage, normalizeAppLanguage, persistStoredLanguage } from '../../i18n/index.js';

export function LanguageSwitcher({ variant = 'default', showIcon = true, className = '' }) {
  const { i18n, t } = useTranslation();
  const appCtx = useContext(AppContext);

  const currentLang = normalizeAppLanguage(
    appCtx?.language || i18n.language || getStoredLanguage()
  );

  const handleSelect = (nextLang) => {
    const normalized = normalizeAppLanguage(nextLang);
    if (normalized === currentLang) return;
    if (appCtx?.changeLanguage) {
      appCtx.changeLanguage(normalized);
    } else {
      persistStoredLanguage(normalized);
      i18n.changeLanguage(normalized);
    }
  };

  return (
    <div
      className={`language-switcher ${variant === 'admin' ? 'admin' : ''} ${className}`.trim()}
      role="group"
      aria-label={t('settings.languageLabel')}
      data-testid="language-switcher"
    >
      {showIcon && (
        <Globe
          size={13}
          style={{
            marginLeft: 6,
            marginRight: 2,
            color: variant === 'admin' ? '#94A3B8' : 'var(--text-secondary)',
            flexShrink: 0
          }}
        />
      )}
      <button
        type="button"
        className={`language-switcher-btn ${currentLang === 'en' ? 'active' : ''}`}
        onClick={() => handleSelect('en')}
        aria-pressed={currentLang === 'en'}
        data-testid="lang-btn-en"
      >
        English
      </button>
      <button
        type="button"
        className={`language-switcher-btn ${currentLang === 'kn' ? 'active' : ''}`}
        onClick={() => handleSelect('kn')}
        aria-pressed={currentLang === 'kn'}
        data-testid="lang-btn-kn"
      >
        ಕನ್ನಡ
      </button>
    </div>
  );
}
