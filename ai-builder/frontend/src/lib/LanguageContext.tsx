'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Language, TranslationKey, getTranslation } from './i18n';

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>('uz');

  useEffect(() => {
    // Load language from localStorage
    const savedLang = localStorage.getItem('xanavi-lang') as Language;
    if (savedLang && (savedLang === 'uz' || savedLang === 'en')) {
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

// Language toggle component
export function LanguageToggle() {
  const { lang, setLang } = useLanguage();

  return (
    <button
      onClick={() => setLang(lang === 'uz' ? 'en' : 'uz')}
      className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all"
      style={{
        background: 'var(--card)',
        border: '1px solid var(--border)'
      }}
      title={lang === 'uz' ? 'Switch to English' : "O'zbek tiliga o'tish"}
    >
      <span className={`transition-opacity ${lang === 'uz' ? 'opacity-100' : 'opacity-50'}`}>
        🇺🇿
      </span>
      <div
        className="w-8 h-4 rounded-full relative transition-all"
        style={{ background: 'var(--border)' }}
      >
        <div
          className="absolute top-0.5 w-3 h-3 rounded-full transition-all"
          style={{
            background: 'var(--primary)',
            left: lang === 'uz' ? '2px' : '18px'
          }}
        />
      </div>
      <span className={`transition-opacity ${lang === 'en' ? 'opacity-100' : 'opacity-50'}`}>
        🇬🇧
      </span>
    </button>
  );
}
