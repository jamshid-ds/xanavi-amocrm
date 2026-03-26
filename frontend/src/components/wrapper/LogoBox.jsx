import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const LogoBox = () => {
  const { i18n } = useTranslation();

  const getBrandName = () => {
    switch(i18n.language) {
      case 'ru':
        return 'РОП ИИ';
      case 'uz':
        return 'ROP AI';
      case 'en':
      default:
        return 'ROP AI';
    }
  };

  return (
    <div className="logo-box">
      <Link to="/dashboards" className="logo-dark" style={{ textDecoration: 'none' }}>
        <span className="logo-sm" style={{
          fontSize: '15px',
          fontWeight: '700',
          color: 'var(--bs-body-color)',
          letterSpacing: '0.5px'
        }}>
          R
        </span>
        <span className="logo-lg" style={{
          fontSize: '15px',
          fontWeight: '700',
          color: 'var(--bs-body-color)',
          letterSpacing: '0.5px'
        }}>
          {getBrandName()}
        </span>
      </Link>
      <Link to="/dashboards" className="logo-light" style={{ textDecoration: 'none' }}>
        <span className="logo-sm" style={{
          fontSize: '15px',
          fontWeight: '700',
          color: 'var(--bs-body-color)',
          letterSpacing: '0.5px'
        }}>
          R
        </span>
        <span className="logo-lg" style={{
          fontSize: '15px',
          fontWeight: '700',
          color: 'var(--bs-body-color)',
          letterSpacing: '0.5px'
        }}>
          {getBrandName()}
        </span>
      </Link>
    </div>
  );
};
export default LogoBox;