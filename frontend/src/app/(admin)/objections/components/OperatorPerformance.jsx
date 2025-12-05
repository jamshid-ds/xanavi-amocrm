import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getObjectionInstances } from '@/services/api';

const styles = `
  .operator-performance {
    overflow-x: auto;
    border-radius: 32.5px;
  }

  .performance-table {
    width: 100%;
    border-collapse: collapse;
    border-spacing: 0;
  }

  /* Header - glassmorphic style matching Calls page */
  .performance-table thead tr {
    box-shadow: -1px 1px 2px 0 #000 inset, 0 0 25px 0 rgba(0, 0, 0, 0.25);
  }

  .performance-table thead th {
    position: sticky;
    top: 0;
    z-index: 20;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(2.5px);
    padding: 14px 16px;
    text-align: left;
    font-size: 12px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    white-space: nowrap;
    border: none;
    border-bottom: 16px solid transparent;
  }

  .performance-table thead th:first-child {
    border-top-left-radius: 32.5px;
    border-bottom-left-radius: 32.5px;
    padding-left: 24px;
  }

  .performance-table thead th:last-child {
    border-top-right-radius: 32.5px;
    border-bottom-right-radius: 32.5px;
    padding-right: 24px;
  }

  .performance-table thead th.sortable {
    cursor: pointer;
    user-select: none;
    transition: all 0.2s ease;
  }

  .performance-table thead th.sortable:hover {
    color: #BEFF1D;
  }

  .performance-table thead th.sorted {
    color: #BEFF1D;
  }

  .th-content {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .sort-indicator {
    display: inline-flex;
    align-items: center;
  }

  /* Body rows */
  .performance-table tbody tr {
    background: transparent;
    transition: all 0.2s ease;
  }

  .performance-table tbody tr:hover {
    background: rgba(255, 255, 255, 0.02);
  }

  .performance-table tbody td {
    background: rgba(26, 31, 44, 0.6);
    border: 1px solid rgba(255, 255, 255, 0.05);
    padding: 14px 16px;
    font-size: 14px;
    color: #fff;
    vertical-align: middle;
  }

  .performance-table tbody td:first-child {
    padding-left: 24px;
  }

  .performance-table tbody td:last-child {
    padding-right: 24px;
  }

  /* First row top corners */
  .performance-table tbody tr:first-child td:first-child {
    border-top-left-radius: 32.5px;
  }

  .performance-table tbody tr:first-child td:last-child {
    border-top-right-radius: 32.5px;
  }

  /* Last row bottom corners */
  .performance-table tbody tr:last-child td:first-child {
    border-bottom-left-radius: 32.5px;
  }

  .performance-table tbody tr:last-child td:last-child {
    border-bottom-right-radius: 32.5px;
  }

  .performance-table tbody tr.operator-row {
    cursor: pointer;
  }

  .performance-table tbody tr.operator-row.collapsed td {
    background: rgba(26, 31, 44, 0.7);
  }

  .performance-table tbody tr.category-row {
    cursor: pointer;
  }

  .performance-table tbody tr.category-row:hover td {
    background: rgba(99, 102, 241, 0.1);
  }

  .performance-table tbody tr.detail-row td {
    background: rgba(26, 31, 44, 0.4);
    padding: 10px 16px;
    font-size: 13px;
  }

  .performance-table tbody tr.detail-row:hover td {
    background: rgba(26, 31, 44, 0.55);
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
      border-radius: 20px;
    }

    .performance-table {
      min-width: 700px;
    }

    .performance-table thead th,
    .performance-table tbody td {
      padding: 10px 12px;
      font-size: 12px;
    }

    .performance-table thead th:first-child,
    .performance-table tbody td:first-child {
      padding-left: 16px;
    }

    .performance-table thead th:last-child,
    .performance-table tbody td:last-child {
      padding-right: 16px;
    }

    .performance-table thead th:first-child {
      border-top-left-radius: 20px;
      border-bottom-left-radius: 20px;
    }

    .performance-table thead th:last-child {
      border-top-right-radius: 20px;
      border-bottom-right-radius: 20px;
    }

    .performance-table tbody tr:first-child td:first-child {
      border-top-left-radius: 20px;
    }

    .performance-table tbody tr:first-child td:last-child {
      border-top-right-radius: 20px;
    }

    .performance-table tbody tr:last-child td:first-child {
      border-bottom-left-radius: 20px;
    }

    .performance-table tbody tr:last-child td:last-child {
      border-bottom-right-radius: 20px;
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
      padding: 8px 10px;
      font-size: 11px;
    }
  }
`;

const OperatorPerformance = ({ data, hiddenColumns = [], allExpanded = true }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Get sort state from URL (null = no active sort, use default)
  const sortField = searchParams.get('op_sort_by') || null;
  const sortOrder = searchParams.get('op_sort_order') || 'desc';

  // Handle sort
  const handleSort = useCallback((field) => {
    const params = new URLSearchParams(searchParams);

    if (sortField === field) {
      if (sortOrder === 'desc') {
        params.set('op_sort_by', field);
        params.set('op_sort_order', 'asc');
      } else {
        // Third click - reset
        params.delete('op_sort_by');
        params.delete('op_sort_order');
      }
    } else {
      params.set('op_sort_by', field);
      params.set('op_sort_order', 'desc');
    }

    setSearchParams(params);
  }, [searchParams, setSearchParams, sortField, sortOrder]);

  // Check if column is visible
  const isColumnVisible = (columnKey) => !hiddenColumns.includes(columnKey);

  // State for collapsed operators (default: expanded)
  const [collapsedOperators, setCollapsedOperators] = useState(new Set());

  // State for expanded categories (default: collapsed)
  const [expandedCategories, setExpandedCategories] = useState(new Set());

  // State for loaded objection instances
  const [categoryInstances, setCategoryInstances] = useState({});
  const [loadingCategories, setLoadingCategories] = useState(new Set());

  // State for how many instances to show per category
  const [displayedCounts, setDisplayedCounts] = useState({});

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

  // Sort operators
  const sortedOperators = useMemo(() => {
    const operators = Object.values(groupedByOperator);

    // Determine actual sort field (use total_objections as default when no active sort)
    const actualSortField = sortField || 'total_objections';
    const actualSortOrder = sortField ? sortOrder : 'desc';

    return operators.sort((a, b) => {
      let aVal, bVal;

      switch (actualSortField) {
        case 'operator_name':
          aVal = a.operator_name || '';
          bVal = b.operator_name || '';
          break;
        case 'total_objections':
          aVal = a.total_objections;
          bVal = b.total_objections;
          break;
        case 'avg_handling_score':
          aVal = a.avg_handling_score;
          bVal = b.avg_handling_score;
          break;
        case 'avg_success_rate':
          aVal = a.avg_success_rate;
          bVal = b.avg_success_rate;
          break;
        case 'avg_ignored_rate':
          aVal = a.avg_ignored_rate;
          bVal = b.avg_ignored_rate;
          break;
        case 'avg_clarifying_questions':
          aVal = a.avg_clarifying_questions;
          bVal = b.avg_clarifying_questions;
          break;
        default:
          aVal = a.total_objections;
          bVal = b.total_objections;
      }

      if (aVal === null || aVal === undefined) return 1;
      if (bVal === null || bVal === undefined) return -1;

      let comparison = 0;
      if (typeof aVal === 'number' && typeof bVal === 'number') {
        comparison = aVal - bVal;
      } else {
        comparison = String(aVal).localeCompare(String(bVal));
      }

      return actualSortOrder === 'asc' ? comparison : -comparison;
    });
  }, [groupedByOperator, sortField, sortOrder]);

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
        // Initialize displayed count to 10
        setDisplayedCounts(prev => ({ ...prev, [key]: 10 }));
        try {
          const response = await getObjectionInstances({
            operator_name: operatorName,
            category: categoryName,
            limit: 50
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
      } else {
        // Reset display count when reopening
        setDisplayedCounts(prev => ({ ...prev, [key]: 10 }));
      }
    }
  }, [expandedCategories, categoryInstances]);

  // Show more instances
  const showMoreInstances = useCallback((key, total) => {
    setDisplayedCounts(prev => {
      const current = prev[key] || 10;
      return { ...prev, [key]: Math.min(current + 10, total, 50) };
    });
  }, []);

  // Navigate to call with optional AI question
  const goToCall = useCallback((dealId, askQuestion = null) => {
    let url = `/calls?deal_id=${dealId}`;
    if (askQuestion) {
      url += `&ask=${encodeURIComponent(askQuestion)}`;
    }
    navigate(url);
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
              {isColumnVisible('operator_name') && (
                <th
                  style={{ width: '200px' }}
                  className={`sortable ${sortField === 'operator_name' ? 'sorted' : ''}`}
                  onClick={() => handleSort('operator_name')}
                >
                  <div className="th-content">
                    <span>{t('objections.operator', 'Operator')}</span>
                    <span className="sort-indicator">
                      {sortField === 'operator_name' ? (
                        <IconifyIcon
                          icon={sortOrder === 'asc' ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'}
                          width={14}
                          style={{ color: '#BEFF1D' }}
                        />
                      ) : (
                        <IconifyIcon icon="solar:sort-vertical-linear" width={14} style={{ opacity: 0.3 }} />
                      )}
                    </span>
                  </div>
                </th>
              )}
              {isColumnVisible('category_name') && <th>{t('objections.category', 'Kategoriya')}</th>}
              {isColumnVisible('objection_count') && (
                <th
                  className={`sortable ${sortField === 'total_objections' ? 'sorted' : ''}`}
                  onClick={() => handleSort('total_objections')}
                >
                  <div className="th-content">
                    <span>{t('objections.count', "E'tirozlar")}</span>
                    <span className="sort-indicator">
                      {sortField === 'total_objections' ? (
                        <IconifyIcon
                          icon={sortOrder === 'asc' ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'}
                          width={14}
                          style={{ color: '#BEFF1D' }}
                        />
                      ) : (
                        <IconifyIcon icon="solar:sort-vertical-linear" width={14} style={{ opacity: 0.3 }} />
                      )}
                    </span>
                  </div>
                </th>
              )}
              {isColumnVisible('avg_handling_score') && (
                <th
                  className={`sortable ${sortField === 'avg_handling_score' ? 'sorted' : ''}`}
                  onClick={() => handleSort('avg_handling_score')}
                >
                  <div className="th-content">
                    <span>{t('objections.avgScore', "O'rt. sifat")}</span>
                    <span className="sort-indicator">
                      {sortField === 'avg_handling_score' ? (
                        <IconifyIcon
                          icon={sortOrder === 'asc' ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'}
                          width={14}
                          style={{ color: '#BEFF1D' }}
                        />
                      ) : (
                        <IconifyIcon icon="solar:sort-vertical-linear" width={14} style={{ opacity: 0.3 }} />
                      )}
                    </span>
                  </div>
                </th>
              )}
              {isColumnVisible('success_rate') && (
                <th
                  className={`sortable ${sortField === 'avg_success_rate' ? 'sorted' : ''}`}
                  onClick={() => handleSort('avg_success_rate')}
                >
                  <div className="th-content">
                    <span>{t('objections.successRate', '% hal qildi')}</span>
                    <span className="sort-indicator">
                      {sortField === 'avg_success_rate' ? (
                        <IconifyIcon
                          icon={sortOrder === 'asc' ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'}
                          width={14}
                          style={{ color: '#BEFF1D' }}
                        />
                      ) : (
                        <IconifyIcon icon="solar:sort-vertical-linear" width={14} style={{ opacity: 0.3 }} />
                      )}
                    </span>
                  </div>
                </th>
              )}
              {isColumnVisible('ignored_rate') && (
                <th
                  className={`sortable ${sortField === 'avg_ignored_rate' ? 'sorted' : ''}`}
                  onClick={() => handleSort('avg_ignored_rate')}
                >
                  <div className="th-content">
                    <span>{t('objections.ignoredRate', "% e'tiborsiz")}</span>
                    <span className="sort-indicator">
                      {sortField === 'avg_ignored_rate' ? (
                        <IconifyIcon
                          icon={sortOrder === 'asc' ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'}
                          width={14}
                          style={{ color: '#BEFF1D' }}
                        />
                      ) : (
                        <IconifyIcon icon="solar:sort-vertical-linear" width={14} style={{ opacity: 0.3 }} />
                      )}
                    </span>
                  </div>
                </th>
              )}
              {isColumnVisible('avg_clarifying_questions') && (
                <th
                  className={`sortable ${sortField === 'avg_clarifying_questions' ? 'sorted' : ''}`}
                  onClick={() => handleSort('avg_clarifying_questions')}
                >
                  <div className="th-content">
                    <span>{t('objections.clarifyingQuestions', "O'rt. savollar")}</span>
                    <span className="sort-indicator">
                      {sortField === 'avg_clarifying_questions' ? (
                        <IconifyIcon
                          icon={sortOrder === 'asc' ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'}
                          width={14}
                          style={{ color: '#BEFF1D' }}
                        />
                      ) : (
                        <IconifyIcon icon="solar:sort-vertical-linear" width={14} style={{ opacity: 0.3 }} />
                      )}
                    </span>
                  </div>
                </th>
              )}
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
                          const displayCount = displayedCounts[categoryKey] || 10;
                          const totalCount = instances.length;
                          const hasMore = displayCount < totalCount && displayCount < 50;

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

                          return (
                            <>
                              {instances.slice(0, displayCount).map((instance, idx) => (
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
                                            goToCall(instance.call_id, instance.objection_text);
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
                              ))}
                              {/* Show more button */}
                              {hasMore && (
                                <tr className="detail-row">
                                  {isColumnVisible('operator_name') && <td></td>}
                                  <td colSpan={visibleColCount - (isColumnVisible('operator_name') ? 1 : 0)}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', paddingLeft: '16px' }}>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          showMoreInstances(categoryKey, totalCount);
                                        }}
                                        style={{
                                          background: 'rgba(99, 102, 241, 0.2)',
                                          border: '1px solid rgba(99, 102, 241, 0.3)',
                                          borderRadius: '8px',
                                          padding: '6px 12px',
                                          color: '#6366f1',
                                          fontSize: '12px',
                                          fontWeight: 600,
                                          cursor: 'pointer',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '6px',
                                          transition: 'all 0.2s ease'
                                        }}
                                        onMouseOver={(e) => e.target.style.background = 'rgba(99, 102, 241, 0.3)'}
                                        onMouseOut={(e) => e.target.style.background = 'rgba(99, 102, 241, 0.2)'}
                                      >
                                        <IconifyIcon icon="solar:add-circle-outline" width={14} />
                                        {t('common.showMore', "Ko'proq ko'rsatish")} (+10)
                                      </button>
                                      <span style={{ color: '#787B84', fontSize: '12px' }}>
                                        {displayCount} / {totalCount}
                                      </span>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </>
                          );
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
