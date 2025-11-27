import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const LanguageToggle = ({ isMobileWrapped }) => {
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

  // If wrapped in mobile glassmorphism button, show only text
  if (isMobileWrapped) {
    return (
      <button
        onClick={handleLanguageToggle}
        style={{
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
          fontWeight: '600',
          fontSize: '15px',
          color: 'rgba(255, 255, 255, 0.87)',
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
        title="Change Language"
      >
        {currentLanguage.label}
      </button>
    );
  }

  // Desktop version with original styling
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
        fontSize: '12.5px'
      }}
      title="Change Language"
    >
      {currentLanguage.label}
    </button>
  );
};

export default LanguageToggle;
