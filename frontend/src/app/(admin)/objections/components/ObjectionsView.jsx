import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, CardBody, CardHeader, Nav, Nav as NavItem, Button } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import {
  getObjectionMatrix,
  getObjectionsByOperator,
  getObjectionStats,
  getObjectionOperators
} from '@/services/api';
import useGlobalTimeFilter from '@/hooks/useGlobalTimeFilter';
import CategoryMatrix from './CategoryMatrix';
import OperatorPerformance from './OperatorPerformance';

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

  .filter-bar {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: 20px;
  }

  .filter-select {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 12px;
    padding: 10px 16px;
    color: #fff;
    font-size: 14px;
    min-width: 150px;
    cursor: pointer;
  }

  .filter-select option {
    background: #1A1F2C;
    color: #fff;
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

    .filter-bar {
      flex-direction: column;
      align-items: stretch;
    }

    .filter-select {
      width: 100%;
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
  const { timeFilter, dateRange } = useGlobalTimeFilter();

  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'categories');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({});
  const [matrixData, setMatrixData] = useState(null);
  const [operatorData, setOperatorData] = useState(null);
  const [operators, setOperators] = useState([]);
  const [selectedOperator, setSelectedOperator] = useState(searchParams.get('operator') || '');
  const [selectedCategory, setSelectedCategory] = useState(searchParams.get('category') || '');

  // Convert time filter to API format
  const getTimeRangeParam = useCallback(() => {
    if (!timeFilter || timeFilter === 'all_time') return 'all';
    if (timeFilter === 'today' || timeFilter === 'yesterday') return 'today';
    if (timeFilter === 'this_week' || timeFilter === 'last_week') return 'week';
    if (timeFilter === 'this_month' || timeFilter === 'last_month') return 'month';
    if (timeFilter === 'this_year') return 'year';
    return 'all';
  }, [timeFilter]);

  // Fetch operators list
  const fetchOperators = useCallback(async () => {
    try {
      const data = await getObjectionOperators();
      setOperators(data);
    } catch (error) {
      console.error('Error fetching operators:', error);
    }
  }, []);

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
      if (selectedOperator) {
        params.operator_name = selectedOperator;
      }
      const data = await getObjectionMatrix(params);
      setMatrixData(data);
    } catch (error) {
      console.error('Error fetching matrix data:', error);
    }
  }, [getTimeRangeParam, selectedOperator]);

  // Fetch operator performance data
  const fetchOperatorData = useCallback(async () => {
    try {
      const params = {
        time_range: getTimeRangeParam(),
        lang: i18n.language || 'uz'
      };
      if (selectedCategory) {
        params.category = selectedCategory;
      }
      const data = await getObjectionsByOperator(params);
      setOperatorData(data);
    } catch (error) {
      console.error('Error fetching operator data:', error);
    }
  }, [getTimeRangeParam, selectedCategory, i18n.language]);

  // Initial load
  useEffect(() => {
    fetchOperators();
  }, [fetchOperators]);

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
  }, [fetchStats, fetchMatrixData, fetchOperatorData, activeTab, timeFilter, selectedOperator, selectedCategory]);

  // Update URL when tab changes
  const handleTabChange = (tab) => {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams);
    params.set('tab', tab);
    setSearchParams(params);
  };

  // Update URL when filters change
  const handleOperatorChange = (e) => {
    const value = e.target.value;
    setSelectedOperator(value);
    const params = new URLSearchParams(searchParams);
    if (value) {
      params.set('operator', value);
    } else {
      params.delete('operator');
    }
    setSearchParams(params);
  };

  const handleCategoryChange = (e) => {
    const value = e.target.value;
    setSelectedCategory(value);
    const params = new URLSearchParams(searchParams);
    if (value) {
      params.set('category', value);
    } else {
      params.delete('category');
    }
    setSearchParams(params);
  };

  // Get unique categories from matrix data
  const categories = matrixData?.categories?.map(c => c.category_name) || [];

  return (
    <>
      <style>{styles}</style>

      <div style={{ marginTop: '140px', padding: '0 20px' }}>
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

        {/* Filters */}
        <div className="filter-bar">
          {activeTab === 'categories' && (
            <select
              className="filter-select"
              value={selectedOperator}
              onChange={handleOperatorChange}
            >
              <option value="">{t('objections.allOperators', 'Barcha operatorlar')}</option>
              {operators.map(op => (
                <option key={op.name} value={op.name}>{op.name}</option>
              ))}
            </select>
          )}

          {activeTab === 'operators' && (
            <select
              className="filter-select"
              value={selectedCategory}
              onChange={handleCategoryChange}
            >
              <option value="">{t('objections.allCategories', 'Barcha kategoriyalar')}</option>
              {categories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          )}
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
