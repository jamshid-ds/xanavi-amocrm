import React, { useState, useMemo, useCallback } from 'react';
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

  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
`;

const OperatorPerformance = ({ data, hiddenColumns = [], allExpanded = false }) => {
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


  // State for expanded categories (default: collapsed)
  const [expandedCategories, setExpandedCategories] = useState(new Set());

  // State for loaded objection instances
  const [categoryInstances, setCategoryInstances] = useState({});
  const [loadingCategories, setLoadingCategories] = useState(new Set());

  // State for how many instances to show per category
  const [displayedCounts, setDisplayedCounts] = useState({});

  // State for global instances (when sorting is active)
  const [allInstancesLoaded, setAllInstancesLoaded] = useState(false);
  const [loadingAllInstances, setLoadingAllInstances] = useState(false);
  const [globalDisplayCount, setGlobalDisplayCount] = useState(20);

  // Track previous allExpanded state to prevent unnecessary fetches
  const prevAllExpandedRef = React.useRef(allExpanded);

  // Handle allExpanded prop - expand/collapse all categories
  React.useEffect(() => {
    if (!data?.data) return;

    // Only run when allExpanded actually changes
    if (prevAllExpandedRef.current === allExpanded) return;
    prevAllExpandedRef.current = allExpanded;

    if (allExpanded) {
      // Expand all categories
      const allKeys = new Set();
      data.data.forEach(row => {
        const key = `${row.operator_name}:${row.category_name}`;
        allKeys.add(key);
      });
      setExpandedCategories(allKeys);

      // Load all instances in parallel (similar to sorting logic)
      const loadAllInstances = async () => {
        const keysToLoad = data.data
          .map(row => ({
            key: `${row.operator_name}:${row.category_name}`,
            operator_name: row.operator_name,
            category_name: row.category_name
          }))
          .filter(({ key }) => !categoryInstances[key]);

        if (keysToLoad.length === 0) return;

        try {
          const promises = keysToLoad.map(({ key, operator_name, category_name }) =>
            getObjectionInstances({
              operator_name,
              category: category_name,
              limit: 50
            }).then(response => ({ key, data: Array.isArray(response?.data) ? response.data : [] }))
          );

          const results = await Promise.all(promises);
          const newInstances = {};
          results.forEach(({ key, data }) => {
            newInstances[key] = data;
          });

          setCategoryInstances(prev => ({ ...prev, ...newInstances }));
        } catch (error) {
          console.error('Error loading all instances:', error);
        }
      };

      loadAllInstances();
    } else {
      // Collapse all
      setExpandedCategories(new Set());
    }
  }, [allExpanded, data?.data]);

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
          total_questions_sum: 0
        };
      }
      grouped[row.operator_name].categories.push(row);
      grouped[row.operator_name].total_objections += row.objection_count;
      grouped[row.operator_name].total_score_sum += row.avg_handling_score * row.objection_count;
      grouped[row.operator_name].total_success_sum += row.success_rate * row.objection_count;
      grouped[row.operator_name].total_questions_sum += row.avg_clarifying_questions * row.objection_count;
    });

    // Calculate averages
    Object.values(grouped).forEach(op => {
      if (op.total_objections > 0) {
        op.avg_handling_score = Math.round(op.total_score_sum / op.total_objections * 10) / 10;
        op.avg_success_rate = Math.round(op.total_success_sum / op.total_objections * 10) / 10;
        op.avg_clarifying_questions = Math.round(op.total_questions_sum / op.total_objections * 10) / 10;
      }
    });

    return grouped;
  }, [data?.data]);

  // Check if sort is active (user clicked a column header)
  const isSortActive = !!sortField;

  // For DEFAULT view (no sort): group by operator, sort by total_objections
  const groupedRows = useMemo(() => {
    if (!data?.data || isSortActive) return [];

    // Group categories by operator
    const operators = Object.values(groupedByOperator);

    // Sort operators by total_objections desc
    operators.sort((a, b) => b.total_objections - a.total_objections);

    // Flatten with operator shown on first category
    const rows = [];
    operators.forEach(op => {
      // Sort categories within operator by objection_count desc
      const categories = Array.isArray(op.categories) ? op.categories : [];
      const sortedCategories = [...categories].sort((a, b) => b.objection_count - a.objection_count);

      sortedCategories.forEach((cat, idx) => {
        rows.push({
          ...cat,
          showOperator: idx === 0
        });
      });
    });

    return rows;
  }, [data?.data, groupedByOperator, isSortActive]);

  // For SORTED view: flatten and sort globally
  const sortedFlatRows = useMemo(() => {
    if (!data?.data || !isSortActive) return [];

    // Map sort field to category data field
    const categoryFieldMap = {
      'operator_name': 'operator_name',
      'category_name': 'category_name',
      'total_objections': 'objection_count',
      'avg_handling_score': 'avg_handling_score',
      'avg_success_rate': 'success_rate',
      'avg_clarifying_questions': 'avg_clarifying_questions'
    };

    const categoryField = categoryFieldMap[sortField] || 'objection_count';

    // Create flat list
    const dataArr = Array.isArray(data.data) ? data.data : [];
    const flatRows = [...dataArr];

    // Sort globally by selected field
    flatRows.sort((a, b) => {
      let aVal = a[categoryField];
      let bVal = b[categoryField];

      if (aVal === null || aVal === undefined) return 1;
      if (bVal === null || bVal === undefined) return -1;

      let comparison = 0;
      if (typeof aVal === 'number' && typeof bVal === 'number') {
        comparison = aVal - bVal;
      } else {
        comparison = String(aVal).localeCompare(String(bVal));
      }

      return sortOrder === 'asc' ? comparison : -comparison;
    });

    // Mark rows where operator changes from previous row
    let prevOperator = null;
    return flatRows.map(row => {
      const showOperator = row.operator_name !== prevOperator;
      prevOperator = row.operator_name;
      return {
        ...row,
        showOperator
      };
    });
  }, [data?.data, sortField, sortOrder, isSortActive]);

  // Use appropriate rows based on sort state
  const displayRows = isSortActive ? sortedFlatRows : groupedRows;
  console.log('displayRows:', displayRows);
  console.log('groupedRows:', groupedRows);
  console.log('groupedByOperator:', groupedByOperator);
  console.log('isSortActive:', isSortActive);

  // Fetch ALL instances when sorting becomes active
  React.useEffect(() => {
    if (!isSortActive || !data?.data || allInstancesLoaded || loadingAllInstances) return;

    const fetchAllInstances = async () => {
      setLoadingAllInstances(true);
      try {
        // Fetch instances for all categories in parallel
        const fetchPromises = data.data.map(row => {
          const key = `${row.operator_name}:${row.category_name}`;
          if (categoryInstances[key]) return Promise.resolve({ key, data: categoryInstances[key] });

          return getObjectionInstances({
            operator_name: row.operator_name,
            category: row.category_name,
            limit: 100
          }).then(response => ({ key, data: Array.isArray(response?.data) ? response.data : [], row }));
        });

        const results = await Promise.all(fetchPromises);

        // Update categoryInstances with all fetched data
        const newInstances = {};
        results.forEach(result => {
          if (result.data) {
            newInstances[result.key] = result.data;
          }
        });

        setCategoryInstances(prev => ({ ...prev, ...newInstances }));
        setAllInstancesLoaded(true);
      } catch (error) {
        console.error('Error loading all instances:', error);
      } finally {
        setLoadingAllInstances(false);
      }
    };

    fetchAllInstances();
  }, [isSortActive, data?.data, allInstancesLoaded, loadingAllInstances]);

  // Reset allInstancesLoaded when sorting is cleared
  React.useEffect(() => {
    if (!isSortActive) {
      setAllInstancesLoaded(false);
      setGlobalDisplayCount(20);
    }
  }, [isSortActive]);

  // Create globally sorted instances list
  const globalSortedInstances = useMemo(() => {
    if (!isSortActive || !allInstancesLoaded) return [];

    // Combine all instances with their category/operator info
    const allInstances = [];
    data?.data?.forEach(row => {
      const key = `${row.operator_name}:${row.category_name}`;
      const instances = categoryInstances[key] || [];
      instances.forEach(instance => {
        allInstances.push({
          ...instance,
          operator_name: row.operator_name,
          category_name: row.category_name,
          category_name_localized: row.category_name_localized,
          color: row.color
        });
      });
    });

    // Sort globally by the current sort field
    const instanceFieldMap = {
      'avg_handling_score': 'handling_score',
      'avg_success_rate': 'was_resolved',
      'avg_clarifying_questions': 'clarifying_questions',
      'total_objections': 'handling_score',
      'operator_name': 'operator_name',
      'category_name': 'category_name'
    };
    const sortFieldKey = instanceFieldMap[sortField] || 'handling_score';

    allInstances.sort((a, b) => {
      let aVal = a[sortFieldKey];
      let bVal = b[sortFieldKey];

      // Handle boolean (was_resolved)
      if (typeof aVal === 'boolean') aVal = aVal ? 1 : 0;
      if (typeof bVal === 'boolean') bVal = bVal ? 1 : 0;

      if (aVal === null || aVal === undefined) return 1;
      if (bVal === null || bVal === undefined) return -1;

      const comparison = typeof aVal === 'number' ? aVal - bVal : String(aVal).localeCompare(String(bVal));
      return sortOrder === 'asc' ? comparison : -comparison;
    });

    return allInstances;
  }, [isSortActive, allInstancesLoaded, data?.data, categoryInstances, sortField, sortOrder]);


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
            [key]: Array.isArray(response?.data) ? response.data : []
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

  // Navigate to call with optional AI question and objection context
  const goToCall = useCallback((dealId, objectionContext = null) => {
    let url = `/calls?deal_id=${dealId}`;
    if (objectionContext) {
      // Pass objection text as the question
      url += `&ask=${encodeURIComponent(objectionContext.text)}`;
      // Pass additional context for AI prompt
      const context = {
        category: objectionContext.category,
        score: objectionContext.score,
        resolved: objectionContext.resolved
      };
      url += `&objection_context=${encodeURIComponent(JSON.stringify(context))}`;
    }
    navigate(url);
  }, [navigate]);

  console.log('OperatorPerformance data:', data);
  console.log('OperatorPerformance data.data:', data?.data);
  console.log('OperatorPerformance data.data.length:', data?.data?.length);

  if (!data || !data.data || data.data.length === 0) {
    console.log('OperatorPerformance: showing no data message');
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
              {isColumnVisible('category_name') && (
                <th
                  className={`sortable ${sortField === 'category_name' ? 'sorted' : ''}`}
                  onClick={() => handleSort('category_name')}
                >
                  <div className="th-content">
                    <span>{t('objections.category', 'Kategoriya')}</span>
                    <span className="sort-indicator">
                      {sortField === 'category_name' ? (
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
            {/* GLOBAL SORTED VIEW - when sorting is active */}
            {isSortActive && allInstancesLoaded && globalSortedInstances.length > 0 && (
              <>
                {globalSortedInstances.slice(0, globalDisplayCount).map((instance, idx) => {
                  const prevInstance = idx > 0 ? globalSortedInstances[idx - 1] : null;
                  const showOperator = !prevInstance || prevInstance.operator_name !== instance.operator_name;

                  return (
                    <tr key={`${instance.id || idx}-global`} className="detail-row">
                      {isColumnVisible('operator_name') && (
                        <td>
                          {showOperator ? (
                            <div className="operator-cell">
                              <div className="operator-avatar">
                                {getInitials(instance.operator_name)}
                              </div>
                              <span>{instance.operator_name}</span>
                            </div>
                          ) : null}
                        </td>
                      )}
                      {isColumnVisible('category_name') && (
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <div
                              className="category-badge"
                              style={{
                                backgroundColor: `${instance.color || '#6366f1'}20`,
                                color: instance.color || '#6366f1',
                                fontSize: '11px',
                                padding: '2px 8px'
                              }}
                            >
                              {instance.category_name_localized || instance.category_name}
                            </div>
                            <span style={{
                              color: '#c4c7cf',
                              fontSize: '13px',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              maxWidth: '280px'
                            }}>
                              {instance.objection_text?.substring(0, 50)}{instance.objection_text?.length > 50 ? '...' : ''}
                            </span>
                          </div>
                        </td>
                      )}
                      {isColumnVisible('objection_count') && (
                        <td>
                          {instance.call_id ? (
                            <span
                              className="call-link"
                              onClick={(e) => {
                                e.stopPropagation();
                                goToCall(instance.call_id, {
                                  text: instance.objection_text,
                                  category: instance.category_name,
                                  score: instance.handling_score,
                                  resolved: instance.was_resolved
                                });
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
                      {isColumnVisible('avg_clarifying_questions') && (
                        <td>
                          <div className="questions-cell">
                            <IconifyIcon icon="solar:chat-line-outline" width={16} />
                            <span>{instance.clarifying_questions}</span>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {/* Show more button for global view */}
                {globalDisplayCount < globalSortedInstances.length && (
                  <tr className="detail-row">
                    <td colSpan={6}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', padding: '12px' }}>
                        <button
                          onClick={() => setGlobalDisplayCount(prev => Math.min(prev + 20, globalSortedInstances.length))}
                          style={{
                            background: 'rgba(99, 102, 241, 0.2)',
                            border: '1px solid rgba(99, 102, 241, 0.3)',
                            borderRadius: '8px',
                            padding: '8px 16px',
                            color: '#6366f1',
                            fontSize: '13px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <IconifyIcon icon="solar:add-circle-outline" width={16} />
                          {t('common.showMore', "Ko'proq ko'rsatish")} (+20)
                        </button>
                        <span style={{ color: '#787B84', fontSize: '13px' }}>
                          {globalDisplayCount} / {globalSortedInstances.length}
                        </span>
                      </div>
                    </td>
                  </tr>
                )}
              </>
            )}

            {/* Loading indicator for global instances */}
            {isSortActive && loadingAllInstances && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '40px' }}>
                  <IconifyIcon icon="solar:refresh-outline" width={24} className="me-2" style={{ animation: 'spin 1s linear infinite' }} />
                  {t('common.loading', 'Yuklanmoqda...')}
                </td>
              </tr>
            )}

            {/* GROUPED VIEW - when sorting is NOT active */}
            {!isSortActive && displayRows.map((row) => {
              const categoryKey = `${row.operator_name}:${row.category_name}`;
              const isExpanded = expandedCategories.has(categoryKey);
              const isLoading = loadingCategories.has(categoryKey);
              const rawInstances = categoryInstances[categoryKey];
              const instances = Array.isArray(rawInstances) ? rawInstances : [];

              return (
                <React.Fragment key={categoryKey}>
                  <tr
                    className="category-row"
                    onClick={() => toggleCategory(row.operator_name, row.category_name)}
                  >
                    {/* Operator cell - shown when operator changes from previous row */}
                    {isColumnVisible('operator_name') && (
                      <td>
                        {row.showOperator ? (
                          <div className="operator-cell">
                            <div className="operator-avatar">
                              {getInitials(row.operator_name)}
                            </div>
                            <span>{row.operator_name}</span>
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
                    {isColumnVisible('avg_clarifying_questions') && (
                      <td>
                        <div className="questions-cell">
                          <IconifyIcon icon="solar:chat-line-outline" width={16} />
                          <span>{row.avg_clarifying_questions}</span>
                        </div>
                      </td>
                    )}
                  </tr>

                  {/* Detail rows (shown when category is expanded) */}
                  {isExpanded && (() => {
                    const visibleColCount = ['operator_name', 'category_name', 'objection_count', 'avg_handling_score', 'success_rate', 'avg_clarifying_questions'].filter(isColumnVisible).length;
                    const displayCount = displayedCounts[categoryKey] || 10;

                    // Sort instances by current sort field
                    const instanceFieldMap = {
                      'avg_handling_score': 'handling_score',
                      'avg_success_rate': 'was_resolved',
                      'avg_clarifying_questions': 'clarifying_questions'
                    };
                    const instanceSortField = instanceFieldMap[sortField] || 'handling_score';
                    const sortedInstances = [...instances].sort((a, b) => {
                      let aVal = a[instanceSortField];
                      let bVal = b[instanceSortField];
                      if (aVal === null || aVal === undefined) return 1;
                      if (bVal === null || bVal === undefined) return -1;
                      const comparison = typeof aVal === 'number' ? aVal - bVal : String(aVal).localeCompare(String(bVal));
                      return sortOrder === 'asc' ? comparison : -comparison;
                    });

                    const totalCount = sortedInstances.length;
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

                    if (sortedInstances.length === 0) {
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
                        {sortedInstances.slice(0, displayCount).map((instance, idx) => (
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
                                      goToCall(instance.call_id, {
                                        text: instance.objection_text,
                                        category: row.category_name,
                                        score: instance.handling_score,
                                        resolved: instance.was_resolved
                                      });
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
            {t('objections.operators', 'Operatorlar')}: <strong style={{ color: '#fff' }}>{Object.keys(groupedByOperator).length}</strong>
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
