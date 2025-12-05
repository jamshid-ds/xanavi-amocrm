import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getObjectionMatrix, getObjectionsByOperator } from '@/services/api';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

/**
 * ObjectionsTreeMap - Dashboard section showing objection categories as segments
 *
 * Level 1: Categories (size = total_count, color = handling score)
 * Level 2: Operators within selected category
 * Level 3: Navigate to Calls page with filters
 */
const ObjectionsTreeMap = ({ timeFilter, dateRange }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [categoryData, setCategoryData] = useState(null);
  const [operatorData, setOperatorData] = useState(null);

  // Get selected category from URL
  const selectedCategory = searchParams.get('obj_category') || null;

  // Fetch category matrix data
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        let params = {};

        if (timeFilter === 'today') params.time_range = 'today';
        else if (timeFilter === 'this_week') params.time_range = 'week';
        else if (timeFilter === 'this_month') params.time_range = 'month';
        else if (timeFilter === 'this_year') params.time_range = 'year';
        else params.time_range = 'all';

        const data = await getObjectionMatrix(params);
        setCategoryData(data);
      } catch (error) {
        console.error('Error fetching objection matrix:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [timeFilter, dateRange]);

  // Fetch operator data when category is selected
  useEffect(() => {
    if (!selectedCategory) {
      setOperatorData(null);
      return;
    }

    const fetchOperators = async () => {
      try {
        let params = {
          categories: selectedCategory,
          lang: i18n.language
        };

        if (timeFilter === 'today') params.time_range = 'today';
        else if (timeFilter === 'this_week') params.time_range = 'week';
        else if (timeFilter === 'this_month') params.time_range = 'month';
        else if (timeFilter === 'this_year') params.time_range = 'year';
        else params.time_range = 'all';

        const data = await getObjectionsByOperator(params);
        setOperatorData(data);
      } catch (error) {
        console.error('Error fetching operator data:', error);
      }
    };

    fetchOperators();
  }, [selectedCategory, timeFilter, dateRange, i18n.language]);

  // Get color based on handling score (0-100)
  const getScoreColor = useCallback((score) => {
    if (score >= 80) return '#16EE9D';
    if (score >= 60) return '#BEFF1D';
    if (score >= 40) return '#FFB020';
    if (score >= 20) return '#FF6B6B';
    return '#EF4444';
  }, []);

  // Get category name based on language
  const getCategoryName = useCallback((cat) => {
    const lang = i18n.language;
    if (lang === 'ru' && cat.category_name_ru) return cat.category_name_ru;
    if (lang === 'en' && cat.category_name_en) return cat.category_name_en;
    if (cat.category_name_uz) return cat.category_name_uz;
    return cat.category_name;
  }, [i18n.language]);

  // Handle category click
  const handleCategoryClick = useCallback((categoryName) => {
    const newParams = new URLSearchParams(searchParams);
    if (selectedCategory === categoryName) {
      newParams.delete('obj_category');
    } else {
      newParams.set('obj_category', categoryName);
    }
    setSearchParams(newParams, { replace: true });
  }, [searchParams, selectedCategory, setSearchParams]);

  // Handle operator click - navigate to calls with filters
  // All state is URL-based for shareability
  const handleOperatorClick = useCallback((operatorName, operatorId) => {
    const params = new URLSearchParams();

    // Operator filter
    if (operatorId) {
      params.set('operator_id', operatorId);
    }

    // Objection category filter (from current selection)
    if (selectedCategory) {
      params.set('objection_category', selectedCategory);
    }

    // Time filter
    if (timeFilter && timeFilter !== 'all_time') {
      params.set('time', timeFilter);
    }

    navigate(`/calls?${params.toString()}`);
  }, [navigate, timeFilter, selectedCategory]);

  // Handle back button
  const handleBack = useCallback(() => {
    const newParams = new URLSearchParams(searchParams);
    newParams.delete('obj_category');
    setSearchParams(newParams, { replace: true });
  }, [searchParams, setSearchParams]);

  // Calculate treemap layout
  const calculateLayout = useMemo(() => {
    if (!categoryData?.categories) return [];

    const categories = categoryData.categories;
    const total = categories.reduce((sum, c) => sum + c.total_count, 0);
    if (total === 0) return [];

    return categories.map(cat => ({
      ...cat,
      percentage: (cat.total_count / total) * 100,
      displayName: getCategoryName(cat)
    }));
  }, [categoryData, getCategoryName]);

  // Calculate operator layout
  const operatorLayout = useMemo(() => {
    if (!operatorData?.data) return [];

    const operators = operatorData.data;
    const total = operators.reduce((sum, o) => sum + o.objection_count, 0);
    if (total === 0) return [];

    return operators.map(op => ({
      ...op,
      percentage: (op.objection_count / total) * 100
    }));
  }, [operatorData]);

  // Container style matching dashboard cards
  const containerStyle = {
    width: '100%',
    padding: '20px',
    borderRadius: '25px',
    background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
    boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)',
    backdropFilter: 'blur(7.5px)',
    marginBottom: '20px'
  };

  if (loading) {
    return (
      <div style={containerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '200px' }}>
          <div className="spinner-border spinner-border-sm text-primary" role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!categoryData?.categories?.length) {
    return (
      <div style={containerStyle}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          marginBottom: '16px'
        }}>
          <IconifyIcon icon="solar:chat-round-warning-outline" width={28} style={{ color: '#BEFF1D' }} />
          <span style={{
            fontSize: '18px',
            fontWeight: 500,
            color: '#FFFFFF'
          }}>
            {t('objections.analysisTitle', "Анализ возражений")}
          </span>
        </div>
        <div style={{
          textAlign: 'center',
          padding: '40px',
          color: 'rgba(255,255,255,0.5)',
          fontSize: '14px'
        }}>
          {t('objections.noData', "Нет данных")}
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: '20px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {selectedCategory && (
            <button
              onClick={handleBack}
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: 'none',
                borderRadius: '50%',
                width: '36px',
                height: '36px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                marginRight: '4px'
              }}
            >
              <IconifyIcon icon="mdi:arrow-left" width={20} style={{ color: '#FFFFFF' }} />
            </button>
          )}
          <IconifyIcon icon="solar:chat-round-warning-outline" width={28} style={{ color: '#BEFF1D' }} />
          <span style={{
            fontSize: '18px',
            fontWeight: 500,
            color: '#FFFFFF'
          }}>
            {selectedCategory
              ? `Операторы: ${selectedCategory}`
              : "Анализ возражений"
            }
          </span>
        </div>

        {/* Stats summary */}
        <div style={{
          display: 'flex',
          gap: '20px',
          fontSize: '14px',
          color: 'rgba(255,255,255,0.6)'
        }}>
          <span>
            Всего: <strong style={{ color: '#BEFF1D' }}>{categoryData.total_objections}</strong>
          </span>
          <span>
            Звонков: <strong style={{ color: '#FFFFFF' }}>{categoryData.total_calls_with_objections}</strong>
          </span>
        </div>
      </div>

      {/* TreeMap / Segments */}
      {!selectedCategory ? (
        // Level 1: Categories
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px',
          minHeight: '120px'
        }}>
          {calculateLayout.map((cat, index) => {
            const minWidth = Math.max(140, cat.percentage * 4);
            const height = Math.max(90, Math.min(140, cat.percentage * 2 + 70));

            return (
              <div
                key={cat.category_id || index}
                onClick={() => handleCategoryClick(cat.category_name)}
                style={{
                  flex: `1 1 ${minWidth}px`,
                  minWidth: `${minWidth}px`,
                  maxWidth: `${Math.max(280, cat.percentage * 6)}px`,
                  height: `${height}px`,
                  background: `linear-gradient(135deg, ${getScoreColor(cat.avg_handling_score)}22 0%, ${getScoreColor(cat.avg_handling_score)}08 100%)`,
                  border: `1px solid ${getScoreColor(cat.avg_handling_score)}55`,
                  borderRadius: '16px',
                  padding: '14px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  transition: 'all 0.2s ease',
                  position: 'relative',
                  overflow: 'hidden'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'scale(1.02)';
                  e.currentTarget.style.boxShadow = `0 8px 30px ${getScoreColor(cat.avg_handling_score)}33`;
                  e.currentTarget.style.borderColor = getScoreColor(cat.avg_handling_score);
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'scale(1)';
                  e.currentTarget.style.boxShadow = 'none';
                  e.currentTarget.style.borderColor = `${getScoreColor(cat.avg_handling_score)}55`;
                }}
              >
                {/* Category icon & name */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <IconifyIcon
                    icon={cat.icon || 'solar:chat-round-warning-outline'}
                    width={20}
                    style={{ color: getScoreColor(cat.avg_handling_score) }}
                  />
                  <span style={{
                    fontSize: '14px',
                    color: '#FFFFFF',
                    fontWeight: 500,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    flex: 1
                  }}>
                    {cat.displayName}
                  </span>
                </div>

                {/* Stats */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end'
                }}>
                  <span style={{
                    fontSize: '28px',
                    fontWeight: 600,
                    color: '#FFFFFF',
                    lineHeight: 1
                  }}>
                    {cat.total_count}
                  </span>
                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-end',
                    gap: '2px'
                  }}>
                    <span style={{
                      fontSize: '16px',
                      color: getScoreColor(cat.avg_handling_score),
                      fontWeight: 600
                    }}>
                      {Math.round(cat.avg_handling_score)}%
                    </span>
                    <span style={{
                      fontSize: '11px',
                      color: 'rgba(255,255,255,0.4)'
                    }}>
                      балл
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        // Level 2: Operators
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px',
          minHeight: '120px'
        }}>
          {operatorLayout.length === 0 ? (
            <div style={{
              width: '100%',
              textAlign: 'center',
              padding: '40px',
              color: 'rgba(255,255,255,0.5)',
              fontSize: '14px'
            }}>
              Операторы не найдены
            </div>
          ) : (
            operatorLayout.map((op, index) => {
              const minWidth = Math.max(160, op.percentage * 4);
              const height = Math.max(100, Math.min(130, op.percentage * 1.5 + 80));

              return (
                <div
                  key={`${op.operator_name}-${index}`}
                  onClick={() => handleOperatorClick(op.operator_name, op.operator_id)}
                  style={{
                    flex: `1 1 ${minWidth}px`,
                    minWidth: `${minWidth}px`,
                    maxWidth: `${Math.max(260, op.percentage * 5)}px`,
                    height: `${height}px`,
                    background: `linear-gradient(135deg, ${getScoreColor(op.avg_handling_score)}22 0%, ${getScoreColor(op.avg_handling_score)}08 100%)`,
                    border: `1px solid ${getScoreColor(op.avg_handling_score)}55`,
                    borderRadius: '16px',
                    padding: '14px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    transition: 'all 0.2s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'scale(1.02)';
                    e.currentTarget.style.boxShadow = `0 8px 30px ${getScoreColor(op.avg_handling_score)}33`;
                    e.currentTarget.style.borderColor = getScoreColor(op.avg_handling_score);
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'scale(1)';
                    e.currentTarget.style.boxShadow = 'none';
                    e.currentTarget.style.borderColor = `${getScoreColor(op.avg_handling_score)}55`;
                  }}
                >
                  {/* Operator name */}
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}>
                    <IconifyIcon
                      icon="solar:user-circle-bold"
                      width={20}
                      style={{ color: getScoreColor(op.avg_handling_score) }}
                    />
                    <span style={{
                      fontSize: '14px',
                      color: '#FFFFFF',
                      fontWeight: 500,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      flex: 1
                    }}>
                      {op.operator_name}
                    </span>
                  </div>

                  {/* Stats */}
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-end'
                  }}>
                    <div>
                      <span style={{
                        fontSize: '24px',
                        fontWeight: 600,
                        color: '#FFFFFF',
                        lineHeight: 1
                      }}>
                        {op.objection_count}
                      </span>
                      <span style={{
                        fontSize: '12px',
                        color: 'rgba(255,255,255,0.4)',
                        marginLeft: '6px'
                      }}>
                        возр.
                      </span>
                    </div>
                    <div style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-end',
                      gap: '2px'
                    }}>
                      <span style={{
                        fontSize: '14px',
                        color: getScoreColor(op.avg_handling_score),
                        fontWeight: 600
                      }}>
                        {Math.round(op.avg_handling_score)}%
                      </span>
                      <span style={{
                        fontSize: '12px',
                        color: op.success_rate >= 50 ? '#16EE9D' : '#FF6B6B'
                      }}>
                        {Math.round(op.success_rate)}% реш.
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Legend */}
      <div style={{
        display: 'flex',
        justifyContent: 'flex-end',
        gap: '20px',
        marginTop: '16px',
        fontSize: '12px',
        color: 'rgba(255,255,255,0.5)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#16EE9D' }} />
          <span>80%+ отл.</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#BEFF1D' }} />
          <span>60-79% хор.</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#FFB020' }} />
          <span>40-59% сред.</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#FF6B6B' }} />
          <span>&lt;40% плох.</span>
        </div>
      </div>
    </div>
  );
};

export default ObjectionsTreeMap;
