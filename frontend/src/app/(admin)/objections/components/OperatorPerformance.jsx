import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getObjectionInstances } from '@/services/api';

const styles = `
  .operator-performance {
    overflow-x: auto;
  }

  .performance-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
  }

  .performance-table thead th {
    position: sticky;
    top: 0;
    z-index: 10;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.95) 3.33%, rgba(26, 31, 44, 0.85) 100%);
    backdrop-filter: blur(7.5px);
    padding: 16px 12px;
    text-align: left;
    font-size: 12px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    white-space: nowrap;
  }

  .performance-table thead th:first-child {
    border-top-left-radius: 16px;
    padding-left: 20px;
  }

  .performance-table thead th:last-child {
    border-top-right-radius: 16px;
    padding-right: 20px;
  }

  .performance-table tbody tr {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.6) 3.33%, rgba(26, 31, 44, 0.4) 100%);
    transition: all 0.2s ease;
  }

  .performance-table tbody tr:hover {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.8) 3.33%, rgba(26, 31, 44, 0.6) 100%);
  }

  .performance-table tbody tr.operator-row {
    cursor: pointer;
  }

  .performance-table tbody tr.operator-row.collapsed {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.7) 3.33%, rgba(26, 31, 44, 0.5) 100%);
  }

  .performance-table tbody tr.category-row {
    cursor: pointer;
  }

  .performance-table tbody tr.category-row:hover {
    background: linear-gradient(180deg, rgba(99, 102, 241, 0.15) 3.33%, rgba(99, 102, 241, 0.08) 100%);
  }

  .performance-table tbody tr.detail-row {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.5) 3.33%, rgba(26, 31, 44, 0.35) 100%);
  }

  .performance-table tbody tr.detail-row:hover {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.5) 100%);
  }

  .performance-table tbody tr.detail-row td {
    padding: 10px 12px;
    font-size: 13px;
  }

  .performance-table tbody td {
    padding: 14px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
    font-size: 14px;
    color: #fff;
    vertical-align: middle;
  }

  .performance-table tbody td:first-child {
    padding-left: 20px;
  }

  .performance-table tbody td:last-child {
    padding-right: 20px;
  }

  .operator-cell {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 600;
  }

  .operator-avatar {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    font-weight: 600;
    color: #fff;
    flex-shrink: 0;
  }

  .chevron {
    transition: transform 0.2s ease;
    color: #787B84;
    flex-shrink: 0;
  }

  .chevron.expanded {
    transform: rotate(90deg);
  }

  .category-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .category-badge:hover {
    filter: brightness(1.2);
  }

  .score-cell {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .score-bar {
    width: 60px;
    height: 6px;
    background: rgba(255, 255, 255, 0.1);
    border-radius: 3px;
    overflow: hidden;
  }

  .score-bar-fill {
    height: 100%;
    border-radius: 3px;
    transition: width 0.3s ease;
  }

  .percentage-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 4px 10px;
    border-radius: 20px;
    font-size: 12px;
    font-weight: 600;
  }

  .count-cell {
    font-weight: 600;
    font-size: 15px;
  }

  .questions-cell {
    display: flex;
    align-items: center;
    gap: 4px;
    color: #787B84;
  }

  /* Detail rows for objection instances */
  .objection-detail {
    padding: 12px 20px 12px 60px;
  }

  .objection-text {
    font-size: 13px;
    color: #a0a3ab;
    font-style: italic;
    margin-bottom: 8px;
    line-height: 1.5;
  }

  .objection-meta {
    display: flex;
    gap: 16px;
    font-size: 12px;
    color: #787B84;
    flex-wrap: wrap;
  }

  .objection-meta-item {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .call-link {
    color: #6366f1;
    cursor: pointer;
    text-decoration: none;
  }

  .call-link:hover {
    text-decoration: underline;
  }

  .loading-row td {
    text-align: center;
    padding: 20px;
    color: #787B84;
  }

  .no-data-row td {
    text-align: center;
    padding: 16px;
    color: #787B84;
    font-style: italic;
  }

  @media (max-width: 768px) {
    .operator-performance {
      margin: 0 -12px;
      padding: 0 12px;
    }

    .performance-table {
      min-width: 700px;
    }

    .performance-table thead th,
    .performance-table tbody td {
      padding: 10px 8px;
      font-size: 12px;
    }

    .operator-avatar {
      width: 28px;
      height: 28px;
      font-size: 11px;
    }

    .operator-cell span {
      max-width: 100px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .category-badge {
      padding: 4px 8px;
      font-size: 11px;
    }

    .score-bar {
      width: 40px;
    }
  }

  @media (max-width: 480px) {
    .performance-table {
      min-width: 600px;
    }

    .performance-table thead th,
    .performance-table tbody td {
      padding: 8px 6px;
      font-size: 11px;
    }
  }
`;

const OperatorPerformance = ({ data, hiddenColumns = [], allExpanded = true }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  // Check if column is visible
  const isColumnVisible = (columnKey) => !hiddenColumns.includes(columnKey);

  // State for collapsed operators (default: expanded)
  const [collapsedOperators, setCollapsedOperators] = useState(new Set());

  // State for expanded categories (default: collapsed)
  const [expandedCategories, setExpandedCategories] = useState(new Set());

  // State for loaded objection instances
  const [categoryInstances, setCategoryInstances] = useState({});
  const [loadingCategories, setLoadingCategories] = useState(new Set());

  // Get score color
  const getScoreColor = (score) => {
    if (score >= 80) return '#10b981';
    if (score >= 60) return '#f59e0b';
    return '#ef4444';
  };

  // Get operator initials
  const getInitials = (name) => {
    if (!name) return '?';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  // Group data by operator with aggregated stats
  const groupedByOperator = useMemo(() => {
    if (!data?.data) return {};

    const grouped = {};
    data.data.forEach(row => {
      if (!grouped[row.operator_name]) {
        grouped[row.operator_name] = {
          operator_name: row.operator_name,
          operator_id: row.operator_id,
          categories: [],
          // Aggregated stats
          total_objections: 0,
          total_score_sum: 0,
          total_success_sum: 0,
          total_ignored_sum: 0,
          total_questions_sum: 0
        };
      }
      grouped[row.operator_name].categories.push(row);
      grouped[row.operator_name].total_objections += row.objection_count;
      grouped[row.operator_name].total_score_sum += row.avg_handling_score * row.objection_count;
      grouped[row.operator_name].total_success_sum += row.success_rate * row.objection_count;
      grouped[row.operator_name].total_ignored_sum += row.ignored_rate * row.objection_count;
      grouped[row.operator_name].total_questions_sum += row.avg_clarifying_questions * row.objection_count;
    });

    // Calculate averages
    Object.values(grouped).forEach(op => {
      if (op.total_objections > 0) {
        op.avg_handling_score = Math.round(op.total_score_sum / op.total_objections * 10) / 10;
        op.avg_success_rate = Math.round(op.total_success_sum / op.total_objections * 10) / 10;
        op.avg_ignored_rate = Math.round(op.total_ignored_sum / op.total_objections * 10) / 10;
        op.avg_clarifying_questions = Math.round(op.total_questions_sum / op.total_objections * 10) / 10;
      }
    });

    return grouped;
  }, [data?.data]);

  // Sort operators by total objections
  const sortedOperators = useMemo(() => {
    return Object.values(groupedByOperator).sort((a, b) => b.total_objections - a.total_objections);
  }, [groupedByOperator]);

  // Effect to handle allExpanded prop changes
  useEffect(() => {
    if (allExpanded) {
      // Expand all - clear collapsed set
      setCollapsedOperators(new Set());
    } else {
      // Collapse all - add all operator names to collapsed set
      const allOperatorNames = Object.keys(groupedByOperator);
      setCollapsedOperators(new Set(allOperatorNames));
    }
  }, [allExpanded, groupedByOperator]);

  // Toggle operator collapse
  const toggleOperator = useCallback((operatorName) => {
    setCollapsedOperators(prev => {
      const next = new Set(prev);
      if (next.has(operatorName)) {
        next.delete(operatorName);
      } else {
        next.add(operatorName);
      }
      return next;
    });
  }, []);

  // Toggle category expand and load instances
  const toggleCategory = useCallback(async (operatorName, categoryName) => {
    const key = `${operatorName}:${categoryName}`;

    if (expandedCategories.has(key)) {
      // Collapse
      setExpandedCategories(prev => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    } else {
      // Expand and load data if not loaded
      setExpandedCategories(prev => new Set(prev).add(key));

      if (!categoryInstances[key]) {
        setLoadingCategories(prev => new Set(prev).add(key));
        try {
          const response = await getObjectionInstances({
            operator_name: operatorName,
            category: categoryName,
            limit: 20
          });
          setCategoryInstances(prev => ({
            ...prev,
            [key]: response.data || []
          }));
        } catch (error) {
          console.error('Error loading objection instances:', error);
          setCategoryInstances(prev => ({
            ...prev,
            [key]: []
          }));
        } finally {
          setLoadingCategories(prev => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        }
      }
    }
  }, [expandedCategories, categoryInstances]);

  // Navigate to call
  const goToCall = useCallback((dealId) => {
    navigate(`/calls?deal_id=${dealId}`);
  }, [navigate]);

  if (!data || !data.data || data.data.length === 0) {
    return (
      <div className="text-center py-5 text-muted">
        {t('objections.noData', 'Ma\'lumot topilmadi')}
      </div>
    );
  }

  return (
    <>
      <style>{styles}</style>
      <div className="operator-performance">
        <table className="performance-table">
          <thead>
            <tr>
              {isColumnVisible('operator_name') && <th style={{ width: '200px' }}>{t('objections.operator', 'Operator')}</th>}
              {isColumnVisible('category_name') && <th>{t('objections.category', 'Kategoriya')}</th>}
              {isColumnVisible('objection_count') && <th>{t('objections.count', 'E\'tirozlar')}</th>}
              {isColumnVisible('avg_handling_score') && <th>{t('objections.avgScore', 'O\'rt. sifat')}</th>}
              {isColumnVisible('success_rate') && <th>{t('objections.successRate', '% hal qildi')}</th>}
              {isColumnVisible('ignored_rate') && <th>{t('objections.ignoredRate', '% e\'tiborsiz')}</th>}
              {isColumnVisible('avg_clarifying_questions') && <th>{t('objections.clarifyingQuestions', 'O\'rt. savollar')}</th>}
            </tr>
          </thead>
          <tbody>
            {sortedOperators.map((operator) => {
              const isCollapsed = collapsedOperators.has(operator.operator_name);

              return (
                <React.Fragment key={operator.operator_name}>
                  {/* Operator row - shows aggregated stats when collapsed */}
                  {isCollapsed && (
                    <tr
                      className="operator-row collapsed"
                      onClick={() => toggleOperator(operator.operator_name)}
                    >
                      {isColumnVisible('operator_name') && (
                        <td>
                          <div className="operator-cell">
                            <IconifyIcon
                              icon="solar:alt-arrow-right-outline"
                              width={16}
                              className="chevron"
                            />
                            <div className="operator-avatar">
                              {getInitials(operator.operator_name)}
                            </div>
                            <span>{operator.operator_name}</span>
                          </div>
                        </td>
                      )}
                      {isColumnVisible('category_name') && (
                        <td>
                          <span style={{ color: '#787B84' }}>
                            {operator.categories.length} {t('objections.categories', 'kategoriya')}
                          </span>
                        </td>
                      )}
                      {isColumnVisible('objection_count') && (
                        <td>
                          <span className="count-cell">{operator.total_objections}</span>
                        </td>
                      )}
                      {isColumnVisible('avg_handling_score') && (
                        <td>
                          <div className="score-cell">
                            <div className="score-bar">
                              <div
                                className="score-bar-fill"
                                style={{
                                  width: `${operator.avg_handling_score}%`,
                                  backgroundColor: getScoreColor(operator.avg_handling_score)
                                }}
                              />
                            </div>
                            <span style={{ color: getScoreColor(operator.avg_handling_score), fontWeight: 600 }}>
                              {operator.avg_handling_score}
                            </span>
                          </div>
                        </td>
                      )}
                      {isColumnVisible('success_rate') && (
                        <td>
                          <span
                            className="percentage-badge"
                            style={{
                              backgroundColor: `${getScoreColor(operator.avg_success_rate)}20`,
                              color: getScoreColor(operator.avg_success_rate)
                            }}
                          >
                            {operator.avg_success_rate}%
                          </span>
                        </td>
                      )}
                      {isColumnVisible('ignored_rate') && (
                        <td>
                          <span
                            className="percentage-badge"
                            style={{
                              backgroundColor: operator.avg_ignored_rate > 20 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(120, 123, 132, 0.2)',
                              color: operator.avg_ignored_rate > 20 ? '#ef4444' : '#787B84'
                            }}
                          >
                            {operator.avg_ignored_rate}%
                          </span>
                        </td>
                      )}
                      {isColumnVisible('avg_clarifying_questions') && (
                        <td>
                          <div className="questions-cell">
                            <IconifyIcon icon="solar:chat-line-outline" width={16} />
                            <span>{operator.avg_clarifying_questions}</span>
                          </div>
                        </td>
                      )}
                    </tr>
                  )}

                  {/* Category rows (shown when operator is expanded) */}
                  {!isCollapsed && operator.categories.map((row, catIndex) => {
                    const categoryKey = `${operator.operator_name}:${row.category_name}`;
                    const isExpanded = expandedCategories.has(categoryKey);
                    const isLoading = loadingCategories.has(categoryKey);
                    const instances = categoryInstances[categoryKey] || [];
                    const isFirstCategory = catIndex === 0;

                    return (
                      <React.Fragment key={categoryKey}>
                        <tr
                          className="category-row"
                          onClick={() => toggleCategory(operator.operator_name, row.category_name)}
                        >
                          {/* Operator cell - only on first category, empty on others */}
                          {isColumnVisible('operator_name') && (
                            <td
                              style={{ cursor: 'pointer' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleOperator(operator.operator_name);
                              }}
                            >
                              {isFirstCategory ? (
                                <div className="operator-cell">
                                  <IconifyIcon
                                    icon="solar:alt-arrow-right-outline"
                                    width={16}
                                    className="chevron expanded"
                                  />
                                  <div className="operator-avatar">
                                    {getInitials(operator.operator_name)}
                                  </div>
                                  <span>{operator.operator_name}</span>
                                </div>
                              ) : null}
                            </td>
                          )}
                          {isColumnVisible('category_name') && (
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <IconifyIcon
                                  icon="solar:alt-arrow-right-outline"
                                  width={14}
                                  className={`chevron ${isExpanded ? 'expanded' : ''}`}
                                />
                                <div
                                  className="category-badge"
                                  style={{
                                    backgroundColor: `${row.color || '#6366f1'}20`,
                                    color: row.color || '#6366f1'
                                  }}
                                >
                                  {row.category_name_localized || row.category_name}
                                </div>
                              </div>
                            </td>
                          )}
                          {isColumnVisible('objection_count') && (
                            <td>
                              <span className="count-cell">{row.objection_count}</span>
                            </td>
                          )}
                          {isColumnVisible('avg_handling_score') && (
                            <td>
                              <div className="score-cell">
                                <div className="score-bar">
                                  <div
                                    className="score-bar-fill"
                                    style={{
                                      width: `${row.avg_handling_score}%`,
                                      backgroundColor: getScoreColor(row.avg_handling_score)
                                    }}
                                  />
                                </div>
                                <span style={{ color: getScoreColor(row.avg_handling_score), fontWeight: 600 }}>
                                  {row.avg_handling_score}
                                </span>
                              </div>
                            </td>
                          )}
                          {isColumnVisible('success_rate') && (
                            <td>
                              <span
                                className="percentage-badge"
                                style={{
                                  backgroundColor: `${getScoreColor(row.success_rate)}20`,
                                  color: getScoreColor(row.success_rate)
                                }}
                              >
                                {row.success_rate}%
                              </span>
                            </td>
                          )}
                          {isColumnVisible('ignored_rate') && (
                            <td>
                              <span
                                className="percentage-badge"
                                style={{
                                  backgroundColor: row.ignored_rate > 20 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(120, 123, 132, 0.2)',
                                  color: row.ignored_rate > 20 ? '#ef4444' : '#787B84'
                                }}
                              >
                                {row.ignored_rate}%
                              </span>
                            </td>
                          )}
                          {isColumnVisible('avg_clarifying_questions') && (
                            <td>
                              <div className="questions-cell">
                                <IconifyIcon icon="solar:chat-line-outline" width={16} />
                                <span>{row.avg_clarifying_questions}</span>
                              </div>
                            </td>
                          )}
                        </tr>

                        {/* Detail rows (shown when category is expanded) - table format */}
                        {isExpanded && (() => {
                          const visibleColCount = ['operator_name', 'category_name', 'objection_count', 'avg_handling_score', 'success_rate', 'ignored_rate', 'avg_clarifying_questions'].filter(isColumnVisible).length;

                          if (isLoading) {
                            return (
                              <tr className="loading-row">
                                {isColumnVisible('operator_name') && <td></td>}
                                <td colSpan={visibleColCount - (isColumnVisible('operator_name') ? 1 : 0)}>
                                  <IconifyIcon icon="solar:refresh-outline" width={16} className="me-2" />
                                  {t('common.loading', 'Yuklanmoqda...')}
                                </td>
                              </tr>
                            );
                          }

                          if (instances.length === 0) {
                            return (
                              <tr className="no-data-row">
                                {isColumnVisible('operator_name') && <td></td>}
                                <td colSpan={visibleColCount - (isColumnVisible('operator_name') ? 1 : 0)}>
                                  {t('objections.noInstances', 'E\'tirozlar topilmadi')}
                                </td>
                              </tr>
                            );
                          }

                          return instances.slice(0, 5).map((instance, idx) => (
                            <tr key={instance.id || idx} className="detail-row">
                              {isColumnVisible('operator_name') && <td></td>}
                              {isColumnVisible('category_name') && (
                                <td style={{ paddingLeft: '32px', maxWidth: '300px' }}>
                                  <span style={{
                                    color: '#c4c7cf',
                                    fontSize: '13px',
                                    display: 'block',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap'
                                  }}>
                                    {instance.objection_text?.substring(0, 60)}{instance.objection_text?.length > 60 ? '...' : ''}
                                  </span>
                                </td>
                              )}
                              {isColumnVisible('objection_count') && (
                                <td>
                                  {instance.call_id ? (
                                    <span
                                      className="call-link"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        goToCall(instance.call_id);
                                      }}
                                    >
                                      #{instance.call_id}
                                    </span>
                                  ) : '—'}
                                </td>
                              )}
                              {isColumnVisible('avg_handling_score') && (
                                <td>
                                  <div className="score-cell">
                                    <div className="score-bar">
                                      <div
                                        className="score-bar-fill"
                                        style={{
                                          width: `${instance.handling_score}%`,
                                          backgroundColor: getScoreColor(instance.handling_score)
                                        }}
                                      />
                                    </div>
                                    <span style={{ color: getScoreColor(instance.handling_score), fontWeight: 600 }}>
                                      {instance.handling_score}
                                    </span>
                                  </div>
                                </td>
                              )}
                              {isColumnVisible('success_rate') && (
                                <td>
                                  {instance.was_resolved ? (
                                    <span className="percentage-badge" style={{ backgroundColor: 'rgba(16, 185, 129, 0.2)', color: '#10b981' }}>
                                      ✓
                                    </span>
                                  ) : '—'}
                                </td>
                              )}
                              {isColumnVisible('ignored_rate') && (
                                <td>
                                  {instance.was_ignored ? (
                                    <span className="percentage-badge" style={{ backgroundColor: 'rgba(239, 68, 68, 0.2)', color: '#ef4444' }}>
                                      ✗
                                    </span>
                                  ) : '—'}
                                </td>
                              )}
                              {isColumnVisible('avg_clarifying_questions') && (
                                <td>
                                  <div className="questions-cell">
                                    <IconifyIcon icon="solar:chat-line-outline" width={16} />
                                    <span>{instance.clarifying_questions}</span>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ));
                        })()}
                      </React.Fragment>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>

        {/* Summary */}
        <div style={{
          marginTop: '20px',
          padding: '16px 20px',
          background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
          borderRadius: '12px',
          display: 'flex',
          gap: '24px',
          flexWrap: 'wrap',
          fontSize: '14px',
          color: '#787B84'
        }}>
          <span>
            {t('objections.operators', 'Operatorlar')}: <strong style={{ color: '#fff' }}>{sortedOperators.length}</strong>
          </span>
          <span>
            {t('objections.categories', 'Kategoriyalar')}: <strong style={{ color: '#fff' }}>{data.categories?.length || 0}</strong>
          </span>
        </div>
      </div>
    </>
  );
};

export default OperatorPerformance;
