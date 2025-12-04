import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import {
  getObjectionMatrix,
  getObjectionsByOperator,
  getObjectionStats,
  getObjectionOperators
} from '@/services/api';
import CategoryMatrix from './CategoryMatrix';
import OperatorPerformance from './OperatorPerformance';
import ObjectionsFilterDropdown from './ObjectionsFilterDropdown';

// Custom styles
const styles = `
  .objections-tabs {
    display: flex;
    gap: 8px;
    padding: 8px;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 50px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    width: fit-content;
  }

  .objections-tab {
    padding: 12px 24px;
    border-radius: 40px;
    border: none;
    background: transparent;
    color: #787B84;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .objections-tab:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.05);
  }

  .objections-tab.active {
    background: #BEFF1D;
    color: #1A1F2C;
  }

  .objections-stats {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
    margin-bottom: 24px;
  }

  .stat-card {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    padding: 20px 24px;
    min-width: 180px;
    flex: 1;
  }

  .stat-card-value {
    font-size: 28px;
    font-weight: 700;
    color: #fff;
    margin-bottom: 4px;
  }

  .stat-card-label {
    font-size: 13px;
    color: #787B84;
  }

  @media (max-width: 768px) {
    .objections-tabs {
      width: 100%;
      justify-content: center;
      border-radius: 16px;
      padding: 6px;
    }

    .objections-tab {
      padding: 10px 16px;
      font-size: 13px;
      flex: 1;
      justify-content: center;
    }

    .objections-stats {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
    }

    .stat-card {
      min-width: unset;
      padding: 14px 16px;
    }

    .stat-card-value {
      font-size: 20px;
    }

    .stat-card-label {
      font-size: 11px;
    }
  }

  @media (max-width: 480px) {
    .objections-stats {
      grid-template-columns: 1fr;
    }

    .stat-card-value {
      font-size: 24px;
    }

    .objections-tab {
      padding: 8px 12px;
      font-size: 12px;
      gap: 4px;
    }

    .objections-tab svg {
      width: 14px;
      height: 14px;
    }
  }
`;

const ObjectionsView = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Read filters from URL params (set by ObjectionsFilters component)
  const activeTab = searchParams.get('tab') || 'categories';
  const timeFilter = searchParams.get('time_filter') || 'all_time';
  // Support multiple selection - stored as comma-separated values
  const selectedOperators = searchParams.get('operators') ? searchParams.get('operators').split(',') : [];
  const selectedCategories = searchParams.get('categories') ? searchParams.get('categories').split(',') : [];
  const searchQuery = searchParams.get('search') || '';

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({});
  const [matrixData, setMatrixData] = useState(null);
  const [operatorData, setOperatorData] = useState(null);

  // Filter dropdown state
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const filterButtonRef = useRef(null);
  const [operators, setOperators] = useState([]);
  const [categories, setCategories] = useState([]);

  // Fetch operators and categories for filter
  useEffect(() => {
    const fetchFilterData = async () => {
      try {
        const opsData = await getObjectionOperators();
        setOperators(opsData || []);
      } catch (error) {
        console.error('Error fetching operators:', error);
      }
    };
    fetchFilterData();
  }, []);

  // Update categories from matrix data
  useEffect(() => {
    if (matrixData?.categories) {
      setCategories(matrixData.categories.map(c => c.category_name));
    }
  }, [matrixData]);


  // Convert time filter to API format
  const getTimeRangeParam = useCallback(() => {
    if (!timeFilter || timeFilter === 'all_time') return 'all';
    if (timeFilter === 'today' || timeFilter === 'yesterday') return 'today';
    if (timeFilter === 'this_week' || timeFilter === 'last_week') return 'week';
    if (timeFilter === 'this_month' || timeFilter === 'last_month') return 'month';
    if (timeFilter === 'this_year') return 'year';
    return 'all';
  }, [timeFilter]);

  // Fetch stats
  const fetchStats = useCallback(async () => {
    try {
      const data = await getObjectionStats({ time_range: getTimeRangeParam() });
      setStats(data);
    } catch (error) {
      console.error('Error fetching stats:', error);
    }
  }, [getTimeRangeParam]);

  // Fetch matrix data
  const fetchMatrixData = useCallback(async () => {
    try {
      const params = {
        time_range: getTimeRangeParam()
      };
      if (selectedOperators.length > 0) {
        params.operator_names = selectedOperators.join(',');
      }
      const data = await getObjectionMatrix(params);
      setMatrixData(data);
    } catch (error) {
      console.error('Error fetching matrix data:', error);
    }
  }, [getTimeRangeParam, selectedOperators]);

  // Fetch operator performance data
  const fetchOperatorData = useCallback(async () => {
    try {
      const params = {
        time_range: getTimeRangeParam(),
        lang: i18n.language || 'uz'
      };
      if (selectedCategories.length > 0) {
        params.categories = selectedCategories.join(',');
      }
      const data = await getObjectionsByOperator(params);
      setOperatorData(data);
    } catch (error) {
      console.error('Error fetching operator data:', error);
    }
  }, [getTimeRangeParam, selectedCategories, i18n.language]);

  // Fetch data when filters change
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      await Promise.all([
        fetchStats(),
        activeTab === 'categories' ? fetchMatrixData() : fetchOperatorData()
      ]);
      setLoading(false);
    };
    loadData();
  }, [fetchStats, fetchMatrixData, fetchOperatorData, activeTab, timeFilter, selectedOperators, selectedCategories]);

  // Update URL when tab changes
  const handleTabChange = (tab) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', tab);
    // Clear operator/category filter when switching tabs
    if (tab === 'categories') {
      params.delete('categories');
    } else {
      params.delete('operators');
    }
    setSearchParams(params);
  };

  // Handle filter changes (multiple selection)
  const handleOperatorsChange = (values) => {
    const params = new URLSearchParams(searchParams);
    if (values && values.length > 0) {
      params.set('operators', values.join(','));
    } else {
      params.delete('operators');
    }
    setSearchParams(params);
  };

  const handleCategoriesChange = (values) => {
    const params = new URLSearchParams(searchParams);
    if (values && values.length > 0) {
      params.set('categories', values.join(','));
    } else {
      params.delete('categories');
    }
    setSearchParams(params);
  };

  // Refresh data
  const handleRefresh = async () => {
    setLoading(true);
    await Promise.all([
      fetchStats(),
      activeTab === 'categories' ? fetchMatrixData() : fetchOperatorData()
    ]);
    setLoading(false);
  };

  // Export to CSV
  const exportToCSV = () => {
    if (activeTab === 'categories' && matrixData?.categories) {
      const headers = ['Kategoriya', 'Soni', '%', "O'rt. ball", 'Hal qilish %', 'Tavsiya'];
      const rows = matrixData.categories.map(cat => [
        cat.category_name,
        cat.total_count,
        cat.percentage_of_all,
        cat.avg_handling_score,
        cat.success_rate,
        cat.recommendation || ''
      ]);

      const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `objections_matrix_${Date.now()}.csv`;
      link.click();
    } else if (activeTab === 'operators' && operatorData?.data) {
      const headers = ['Operator', 'Kategoriya', "E'tirozlar", "O'rt. sifat", '% hal qildi', '% e\'tiborsiz'];
      const rows = operatorData.data.map(row => [
        row.operator_name,
        row.category_name,
        row.objection_count,
        row.avg_handling_score,
        row.success_rate,
        row.ignored_rate
      ]);

      const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `objections_operators_${Date.now()}.csv`;
      link.click();
    }
  };

  return (
    <>
      <style>{styles}</style>

      {/* Refresh Button - Floating */}
      <button
        className="refresh-button-glassmorphism"
        onClick={handleRefresh}
        title={t('common.refresh') || 'Refresh'}
        style={{
          position: 'fixed',
          top: '85px',
          left: '170px',
          zIndex: 1040,
          width: '65px',
          height: '65px',
          borderRadius: '50%',
          background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          color: 'rgba(255, 255, 255, 0.8)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          backdropFilter: 'blur(7.5px)',
          WebkitBackdropFilter: 'blur(7.5px)',
          boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)'
        }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="25" height="26" viewBox="0 0 25 26" fill="none">
          <path d="M23.4466 16.45C21.9815 21.1155 17.623 24.5 12.4733 24.5C7.3236 24.5 2.9651 21.1155 1.5 16.45V23.35M23.4466 2.65V9.55C21.9815 4.88445 17.623 1.5 12.4733 1.5C7.3236 1.5 2.9651 4.88445 1.5 9.55" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {/* Filter Button - Floating */}
      <button
        ref={filterButtonRef}
        className="filter-button-glassmorphism"
        onClick={() => setShowFilterDropdown(!showFilterDropdown)}
        title={t('common.filter') || 'Filter'}
        style={{
          position: 'fixed',
          top: '85px',
          left: '250px',
          zIndex: 1040,
          height: '65px',
          minWidth: '160px',
          padding: '0 24px',
          borderRadius: '50px',
          background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          color: '#787B84',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          cursor: 'pointer',
          backdropFilter: 'blur(7.5px)',
          WebkitBackdropFilter: 'blur(7.5px)',
          boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)',
          fontSize: '15px',
          fontWeight: '600'
        }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="31" height="16" viewBox="0 0 31 16" fill="none">
          <path fillRule="evenodd" clipRule="evenodd" d="M0 1.37778C0 1.01237 0.181448 0.661925 0.504427 0.403542C0.827406 0.145159 1.26546 0 1.72222 0H29.2778C29.7345 0 30.1726 0.145159 30.4956 0.403542C30.8186 0.661925 31 1.01237 31 1.37778C31 1.74319 30.8186 2.09363 30.4956 2.35201C30.1726 2.6104 29.7345 2.75556 29.2778 2.75556H1.72222C1.26546 2.75556 0.827406 2.6104 0.504427 2.35201C0.181448 2.09363 0 1.74319 0 1.37778ZM3.44444 7.57778C3.44444 7.21237 3.62589 6.86193 3.94887 6.60354C4.27185 6.34516 4.7099 6.2 5.16667 6.2H25.8333C26.2901 6.2 26.7281 6.34516 27.0511 6.60354C27.3741 6.86193 27.5556 7.21237 27.5556 7.57778C27.5556 7.94319 27.3741 8.29363 27.0511 8.55201C26.7281 8.8104 26.2901 8.95556 25.8333 8.95556H5.16667C4.7099 8.95556 4.27185 8.8104 3.94887 8.55201C3.62589 8.29363 3.44444 7.94319 3.44444 7.57778ZM8.61111 13.7778C8.61111 13.4124 8.79256 13.0619 9.11554 12.8035C9.43852 12.5452 9.87657 12.4 10.3333 12.4H20.6667C21.1234 12.4 21.5615 12.5452 21.8845 12.8035C22.2074 13.0619 22.3889 13.4124 22.3889 13.7778C22.3889 14.1432 22.2074 14.4936 21.8845 14.752C21.5615 15.0104 21.1234 15.1556 20.6667 15.1556H10.3333C9.87657 15.1556 9.43852 15.0104 9.11554 14.752C8.79256 14.4936 8.61111 14.1432 8.61111 13.7778Z" fill="#787B84"/>
        </svg>
        <span>{t('common.filter') || 'Filter'}</span>
        <svg width="12" height="8" viewBox="0 0 12 8" fill="none">
          <path d="M1 1.5L6 6.5L11 1.5" stroke="#787B84" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {/* Filter Dropdown - Using same pattern as ColumnsDropdown */}
      <ObjectionsFilterDropdown
        show={showFilterDropdown}
        onClose={() => setShowFilterDropdown(false)}
        anchorEl={filterButtonRef.current}
        filterType={activeTab === 'categories' ? 'operator' : 'category'}
        options={activeTab === 'categories'
          ? operators.map(op => ({ value: op.name, label: op.name }))
          : categories.map(cat => ({ value: cat, label: cat }))
        }
        selectedValues={activeTab === 'categories' ? selectedOperators : selectedCategories}
        onApply={(values) => {
          if (activeTab === 'categories') {
            handleOperatorsChange(values);
          } else {
            handleCategoriesChange(values);
          }
        }}
        onClear={() => {
          handleOperatorsChange([]);
          handleCategoriesChange([]);
        }}
      />

      {/* Export Button - Floating */}
      <button
        onClick={exportToCSV}
        title={t('common.export') || 'Export'}
        style={{
          position: 'fixed',
          top: '85px',
          right: '120px',
          zIndex: 1040,
          width: '65px',
          height: '65px',
          borderRadius: '50%',
          background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          color: 'rgba(255, 255, 255, 0.8)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          backdropFilter: 'blur(7.5px)',
          WebkitBackdropFilter: 'blur(7.5px)',
          boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)'
        }}
      >
        <svg width="24" height="24" viewBox="71 63 18 26" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M71 87.1914C71 86.8267 71.145 86.477 71.403 86.2191C71.661 85.9613 72.011 85.8164 72.3759 85.8164H87.969C88.3339 85.8164 88.6838 85.9613 88.9418 86.2191C89.1999 86.477 89.3448 86.8267 89.3448 87.1914C89.3448 87.5561 89.1999 87.9058 88.9418 88.1637C88.6838 88.4215 88.3339 88.5664 87.969 88.5664H72.3759C72.011 88.5664 71.661 88.4215 71.403 88.1637C71.145 87.9058 71 87.5561 71 87.1914Z" fill="white"/>
          <path d="M73.2729 77.3453C73.1377 77.2194 73.0293 77.0676 72.9541 76.8989C72.8789 76.7303 72.8384 76.5482 72.8352 76.3636C72.8319 76.1789 72.8659 75.9956 72.9351 75.8243C73.0043 75.6531 73.1073 75.4976 73.2379 75.367C73.3686 75.2365 73.5242 75.1335 73.6955 75.0644C73.8669 74.9952 74.0504 74.9613 74.2351 74.9645C74.4198 74.9678 74.602 75.0082 74.7708 75.0833C74.9396 75.1585 75.0915 75.2668 75.2174 75.4019L79.29 79.4719V65.3736C79.29 65.0089 79.4349 64.6592 79.6929 64.4013C79.951 64.1435 80.3009 63.9986 80.6658 63.9986C81.0307 63.9986 81.3807 64.1435 81.6387 64.4013C81.8967 64.6592 82.0417 65.0089 82.0417 65.3736V79.4719L86.1142 75.4019C86.2402 75.2668 86.3921 75.1585 86.5609 75.0833C86.7296 75.0082 86.9118 74.9678 87.0966 74.9645C87.2813 74.9613 87.4648 74.9952 87.6361 75.0644C87.8074 75.1335 87.9631 75.2365 88.0937 75.367C88.2244 75.4976 88.3274 75.6531 88.3966 75.8243C88.4658 75.9956 88.4997 76.1789 88.4965 76.3636C88.4932 76.5482 88.4528 76.7303 88.3776 76.8989C88.3024 77.0676 88.194 77.2194 88.0588 77.3453L81.6381 83.7619C81.3801 84.0194 81.0304 84.1641 80.6658 84.1641C80.3012 84.1641 79.9515 84.0194 79.6936 83.7619L73.2729 77.3453Z" fill="white"/>
        </svg>
      </button>

      <div className="page-content" style={{ marginTop: '80px' }}>
        {/* Tabs */}
        <div className="objections-tabs mb-4">
          <button
            className={`objections-tab ${activeTab === 'categories' ? 'active' : ''}`}
            onClick={() => handleTabChange('categories')}
          >
            <IconifyIcon icon="solar:chart-square-outline" width={18} />
            {t('objections.categoriesTab', 'E\'tirozlar matritsasi')}
          </button>
          <button
            className={`objections-tab ${activeTab === 'operators' ? 'active' : ''}`}
            onClick={() => handleTabChange('operators')}
          >
            <IconifyIcon icon="solar:users-group-rounded-outline" width={18} />
            {t('objections.operatorsTab', 'Operatorlar bo\'yicha')}
          </button>
        </div>

        {/* Stats Cards */}
        <div className="objections-stats">
          <div className="stat-card">
            <div className="stat-card-value">{stats.total_objections || 0}</div>
            <div className="stat-card-label">{t('objections.totalObjections', 'Jami e\'tirozlar')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-value">{stats.calls_with_objections || 0}</div>
            <div className="stat-card-label">{t('objections.callsWithObjections', 'E\'tirozli qo\'ng\'iroqlar')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-value">{stats.avg_handling_score || 0}%</div>
            <div className="stat-card-label">{t('objections.avgHandlingScore', 'O\'rtacha ishlov sifati')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-value" style={{ color: '#10b981' }}>{stats.overall_success_rate || 0}%</div>
            <div className="stat-card-label">{t('objections.successRate', 'Muvaffaqiyatli hal qilish')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-value" style={{ color: '#ef4444' }}>{stats.overall_ignored_rate || 0}%</div>
            <div className="stat-card-label">{t('objections.ignoredRate', 'E\'tiborsiz qoldirilgan')}</div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="text-center py-5">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">{t('common.loading')}</span>
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'categories' && matrixData && (
              <CategoryMatrix data={matrixData} />
            )}
            {activeTab === 'operators' && operatorData && (
              <OperatorPerformance data={operatorData} />
            )}
          </>
        )}
      </div>
    </>
  );
};

export default ObjectionsView;
