import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const LanguageToggle = () => {
  const { i18n } = useTranslation();
  const [currentLang, setCurrentLang] = useState(i18n.language || 'en');

  const languages = [
    { code: 'en', label: 'EN' },
    { code: 'ru', label: 'РУ' },
    { code: 'uz', label: 'UZ' }
  ];

  // Update currentLang when i18n language changes
  useEffect(() => {
    setCurrentLang(i18n.language);
  }, [i18n.language]);

  const handleLanguageToggle = () => {
    const currentIndex = languages.findIndex(lang => lang.code === currentLang);
    const nextIndex = (currentIndex + 1) % languages.length;
    const nextLang = languages[nextIndex].code;

    i18n.changeLanguage(nextLang);
    setCurrentLang(nextLang);
    localStorage.setItem('language', nextLang);
  };

  const currentLanguage = languages.find(lang => lang.code === currentLang) || languages[0];

  return (
    <button
      onClick={handleLanguageToggle}
      className="nav-link arrow-none nav-icon"
      style={{
        background: 'transparent',
        border: 'none',
        cursor: 'pointer',
        padding: '0.5rem',
        fontWeight: '600',
        fontSize: '14px'
      }}
      title="Change Language"
    >
      {currentLanguage.label}
    </button>
  );
};

export default LanguageToggle;
