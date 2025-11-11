import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import './FilterDropdown.css';

// Custom Icons
const IncomingCallIcon = () => (
  <img
    src="/incoming-call-icon.png"
    alt="Incoming Call"
    style={{ width: '18px', height: '18px' }}
  />
);

const OutgoingCallIcon = () => (
  <img
    src="/outgoing-call-icon.png"
    alt="Outgoing Call"
    style={{ width: '18px', height: '18px' }}
  />
);

const TelegramIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 19 19" fill="none">
    <g clipPath="url(#clip0_294_521)">
      <path d="M9.45567 0C6.9438 0.0117222 4.53881 1.01778 2.76679 2.79811C0.994775 4.57844 -2.73513e-05 6.98811 5.64011e-10 9.5C5.64016e-10 12.0196 1.00089 14.4359 2.78249 16.2175C4.56408 17.9991 6.98044 19 9.5 19C12.0196 19 14.4359 17.9991 16.2175 16.2175C17.9991 14.4359 19 12.0196 19 9.5C19 6.98044 17.9991 4.56408 16.2175 2.78249C14.4359 1.00089 12.0196 0 9.5 0L9.45567 0ZM13.3839 5.719C13.4631 5.71742 13.638 5.73721 13.752 5.82983C13.8282 5.89532 13.8766 5.98729 13.8874 6.08713C13.9001 6.16075 13.9159 6.32938 13.9033 6.46079C13.7608 7.96338 13.1417 11.6082 12.8266 13.2905C12.6936 14.003 12.4315 14.2413 12.1774 14.2642C11.6264 14.3157 11.2076 13.9001 10.6733 13.5502C9.83725 13.0015 9.36462 12.6603 8.55317 12.1252C7.61504 11.5077 8.22304 11.1673 8.75742 10.6131C8.89754 10.4674 11.328 8.25629 11.3755 8.056C11.381 8.03067 11.3865 7.93725 11.3311 7.88817C11.2757 7.83908 11.1934 7.85571 11.134 7.86917C11.0501 7.88869 9.71454 8.7714 7.12738 10.5173C6.74738 10.7785 6.40379 10.9052 6.09663 10.8973C5.75779 10.891 5.10546 10.7065 4.62017 10.549C4.02483 10.355 3.55221 10.2529 3.59338 9.92433C3.61449 9.75333 3.85014 9.57838 4.30033 9.39946C7.06958 8.19296 8.91628 7.3976 9.84042 7.01338C12.4783 5.91613 13.0269 5.72533 13.3839 5.719Z" fill="#279FDB"/>
    </g>
    <defs>
      <clipPath id="clip0_294_521">
        <rect width="19" height="19" fill="white"/>
      </clipPath>
    </defs>
  </svg>
);

const InstagramIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22" fill="none">
    <path d="M14.6819 1.8335H7.28442C5.83898 1.83519 4.45324 2.41021 3.43124 3.43238C2.40925 4.45455 1.83446 5.84039 1.83301 7.28583L1.83301 14.6833C1.83471 16.1288 2.40972 17.5145 3.43189 18.5365C4.45406 19.5585 5.8399 20.1333 7.28534 20.1347H14.6828C16.1283 20.133 17.514 19.558 18.536 18.5359C19.558 17.5137 20.1328 16.1279 20.1343 14.6824V7.28491C20.1326 5.83947 19.5575 4.45373 18.5354 3.43173C17.5132 2.40973 16.1274 1.83495 14.6819 1.8335ZM18.2936 14.6824C18.2936 15.1567 18.2002 15.6264 18.0187 16.0645C17.8372 16.5027 17.5711 16.9009 17.2358 17.2362C16.9004 17.5716 16.5022 17.8377 16.064 18.0192C15.6259 18.2007 15.1562 18.2941 14.6819 18.2941H7.28442C6.32671 18.2938 5.4083 17.9132 4.73118 17.2359C4.05406 16.5586 3.67367 15.6401 3.67367 14.6824V7.28491C3.67392 6.3272 4.05454 5.40879 4.73183 4.73167C5.40912 4.05455 6.32763 3.67416 7.28534 3.67416H14.6828C15.6406 3.67441 16.559 4.05503 17.2361 4.73232C17.9132 5.40961 18.2936 6.32811 18.2936 7.28583V14.6824Z" fill="url(#paint0_linear_377_336)"/>
    <path d="M10.9828 6.25098C9.72829 6.25292 8.52571 6.7522 7.63872 7.63937C6.75172 8.52653 6.25267 9.7292 6.25098 10.9837C6.25243 12.2386 6.7515 13.4416 7.63872 14.329C8.52594 15.2164 9.72889 15.7157 10.9837 15.7174C12.2387 15.7159 13.4419 15.2167 14.3293 14.3293C15.2167 13.4419 15.7159 12.2387 15.7174 10.9837C15.7155 9.72889 15.2159 8.52604 14.3284 7.63899C13.4408 6.75194 12.2377 6.25311 10.9828 6.25189V6.25098ZM10.9828 13.8767C10.2158 13.8767 9.48017 13.572 8.9378 13.0297C8.39543 12.4873 8.09073 11.7517 8.09073 10.9846C8.09073 10.2176 8.39543 9.482 8.9378 8.93963C9.48017 8.39726 10.2158 8.09256 10.9828 8.09256C11.7498 8.09256 12.4855 8.39726 13.0278 8.93963C13.5702 9.482 13.8749 10.2176 13.8749 10.9846C13.8749 11.7517 13.5702 12.4873 13.0278 13.0297C12.4855 13.572 11.7498 13.8767 10.9828 13.8767Z" fill="url(#paint1_linear_377_336)"/>
    <path d="M15.7257 7.42067C16.352 7.42067 16.8596 6.91299 16.8596 6.28675C16.8596 5.6605 16.352 5.15283 15.7257 5.15283C15.0995 5.15283 14.5918 5.6605 14.5918 6.28675C14.5918 6.91299 15.0995 7.42067 15.7257 7.42067Z" fill="url(#paint2_linear_377_336)"/>
    <defs>
      <linearGradient id="paint0_linear_377_336" x1="10.9836" y1="1.8335" x2="10.9836" y2="20.1347" gradientUnits="userSpaceOnUse">
        <stop stopColor="#9600FF"/>
        <stop offset="0.5" stopColor="#FB016B"/>
        <stop offset="1" stopColor="#F7C600"/>
      </linearGradient>
      <linearGradient id="paint1_linear_377_336" x1="10.9842" y1="6.25098" x2="10.9842" y2="15.7174" gradientUnits="userSpaceOnUse">
        <stop stopColor="#9600FF"/>
        <stop offset="0.5" stopColor="#FB016B"/>
        <stop offset="1" stopColor="#F7C600"/>
      </linearGradient>
      <linearGradient id="paint2_linear_377_336" x1="15.7257" y1="5.15283" x2="15.7257" y2="7.42067" gradientUnits="userSpaceOnUse">
        <stop stopColor="#9600FF"/>
        <stop offset="0.5" stopColor="#FB016B"/>
        <stop offset="1" stopColor="#F7C600"/>
      </linearGradient>
    </defs>
  </svg>
);

const SourceFilterDropdown = ({ show, onClose, anchorEl, onApplyFilter, initialSourceTypes = null }) => {
  const { t } = useTranslation();
  const dropdownRef = useRef(null);

  // Source type filters state
  const sourceTypes = [
    { key: 'call-incoming', label: t('filters.incomingCall'), IconComponent: IncomingCallIcon },
    { key: 'call-outgoing', label: t('filters.outgoingCall'), IconComponent: OutgoingCallIcon },
    { key: 'instagram-incoming', label: `Instagram - ${t('filters.incoming')}`, IconComponent: InstagramIcon },
    { key: 'instagram-outgoing', label: `Instagram - ${t('filters.outgoing')}`, IconComponent: InstagramIcon },
    { key: 'telegram', label: 'Telegram', IconComponent: TelegramIcon }
  ];

  const [selectedSources, setSelectedSources] = useState({});
  const [tempSelectedSources, setTempSelectedSources] = useState({});

  // Initialize source type selection (all selected by default)
  useEffect(() => {
    let initialSelection = {};

    if (initialSourceTypes) {
      // Convert old formats to new direction-based formats
      const converted = { ...initialSourceTypes };

      // If old "call" key exists, convert it
      if (converted.hasOwnProperty('call')) {
        const callSelected = converted['call'];
        delete converted['call'];

        // Set both incoming and outgoing to the same state
        converted['call-incoming'] = callSelected;
        converted['call-outgoing'] = callSelected;
      }

      // If old "instagram" key exists, convert it
      if (converted.hasOwnProperty('instagram')) {
        const instagramSelected = converted['instagram'];
        delete converted['instagram'];

        // Set both incoming and outgoing to the same state
        converted['instagram-incoming'] = instagramSelected;
        converted['instagram-outgoing'] = instagramSelected;
      }

      initialSelection = converted;
    } else {
      // Default: all selected
      sourceTypes.forEach(source => {
        initialSelection[source.key] = true;
      });
    }

    setSelectedSources(initialSelection);
    setTempSelectedSources(initialSelection);
  }, [initialSourceTypes]);

  // Position calculation
  const getDropdownPosition = () => {
    if (!anchorEl) return { top: 0, left: 0 };
    const rect = anchorEl.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: rect.left
    };
  };

  // Toggle source type (temporary - not applied yet)
  const toggleSource = (sourceKey) => {
    setTempSelectedSources({
      ...tempSelectedSources,
      [sourceKey]: !tempSelectedSources[sourceKey]
    });
  };

  // Clear all (deselect all)
  const clearAll = () => {
    const allDeselected = {};
    sourceTypes.forEach(source => {
      allDeselected[source.key] = false;
    });
    setTempSelectedSources(allDeselected);
  };

  // Apply source filter changes
  const applyFilters = () => {
    setSelectedSources(tempSelectedSources);
    onApplyFilter({
      sourceTypes: tempSelectedSources
    });
    onClose();
  };

  // Cancel changes (reset to current state)
  const cancelChanges = () => {
    setTempSelectedSources(selectedSources);
    onClose();
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target) && anchorEl && !anchorEl.contains(event.target)) {
        cancelChanges();
      }
    };

    if (show) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [show, anchorEl, selectedSources]);

  if (!show) return null;

  const position = getDropdownPosition();

  return (
    <div
      ref={dropdownRef}
      className="filter-dropdown source-filter-dropdown"
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        zIndex: 9999,
        minWidth: '280px'
      }}
    >
      <div className="filter-dropdown-header" style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '16px'
      }}>
        <h6 className="mb-0" style={{ color: 'rgba(255,255,255,0.6)', fontSize: 'var(--font-size-base)' }}>
          {t('filters.sourceType')}
        </h6>
        <button
          className="btn btn-link text-danger p-0"
          onClick={clearAll}
          style={{ fontSize: 'var(--font-size-base)', textDecoration: 'none' }}
        >
          {t('filters.clear')}
        </button>
      </div>

      <div className="filter-dropdown-body" style={{ padding: '0 12px' }}>
        {/* Source Type Checkboxes */}
        <div className="source-type-list">
          {sourceTypes.map(source => {
            const { IconComponent } = source;
            const isChecked = tempSelectedSources[source.key] || false;

            return (
              <div
                key={source.key}
                className="source-type-item-modern"
                onClick={() => toggleSource(source.key)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px',
                  cursor: 'pointer',
                  borderRadius: '8px',
                  transition: 'background-color 0.2s',
                  marginBottom: '8px'
                }}
              >
                {/* Custom Checkbox */}
                <div
                  className={`custom-checkbox ${isChecked ? 'checked' : ''}`}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    border: isChecked ? 'none' : '2px solid rgba(255,255,255,0.2)',
                    background: isChecked ? '#BEFF1D' : 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    transition: 'all 0.2s'
                  }}
                >
                  {isChecked && (
                    <IconifyIcon icon="mdi:check" width={22} height={22} style={{ color: '#000', fontWeight: 'bold' }} />
                  )}
                </div>

                {/* Icon */}
                <div style={{ flexShrink: 0 }}>
                  <IconComponent />
                </div>

                {/* Label */}
                <span style={{
                  flex: 1,
                  fontSize: 'var(--font-size-md)',
                  color: 'var(--bs-body-color)',
                  fontWeight: '500'
                }}>
                  {source.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="filter-dropdown-footer" style={{ padding: '16px', paddingTop: '12px' }}>
        <div className="d-flex gap-2">
          <button
            className="btn flex-grow-1"
            onClick={cancelChanges}
            style={{
              padding: '12px',
              background: '#1e2330',
              border: 'none',
              color: 'var(--bs-body-color)',
              borderRadius: '8px',
              fontSize: 'var(--font-size-base)',
              fontWeight: '500'
            }}
          >
            {t('common.cancel')}
          </button>
          <button
            className="btn btn-success flex-grow-1"
            onClick={applyFilters}
            style={{
              padding: '12px',
              border: 'none',
              borderRadius: '8px',
              fontSize: 'var(--font-size-base)',
              fontWeight: '500'
            }}
          >
            {t('common.apply')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SourceFilterDropdown;
