'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Language, TranslationKey, getTranslation } from './i18n';

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const languages: { code: Language; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'ru', label: 'РУ' },
  { code: 'uz', label: 'UZ' }
];

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>('en');

  useEffect(() => {
    // Load language from localStorage
    const savedLang = localStorage.getItem('xanavi-lang') as Language;
    if (savedLang && ['uz', 'en', 'ru'].includes(savedLang)) {
      setLangState(savedLang);
    }
  }, []);

  const setLang = (newLang: Language) => {
    setLangState(newLang);
    localStorage.setItem('xanavi-lang', newLang);
  };

  const t = (key: TranslationKey) => getTranslation(lang, key);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return context;
}

// Language toggle component - cycles through EN -> RU -> UZ
export function LanguageToggle() {
  const { lang, setLang, t } = useLanguage();

  const handleToggle = () => {
    const currentIndex = languages.findIndex(l => l.code === lang);
    const nextIndex = (currentIndex + 1) % languages.length;
    setLang(languages[nextIndex].code);
  };

  const currentLanguage = languages.find(l => l.code === lang) || languages[0];

  return (
    <button
      onClick={handleToggle}
      className="px-3 py-1.5 rounded-lg text-sm font-semibold transition-all hover:bg-[var(--card-hover)]"
      style={{
        background: 'var(--card)',
        border: '1px solid var(--border)',
        minWidth: '44px'
      }}
      title={t('changeLanguage')}
    >
      {currentLanguage.label}
    </button>
  );
}
