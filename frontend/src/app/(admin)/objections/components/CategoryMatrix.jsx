import { useState, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import DataTable from '@/components/ui/DataTable';

const CategoryMatrix = ({ data, hiddenColumns = [] }) => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [expandedRows, setExpandedRows] = useState({});

  // Toggle row expansion
  const toggleRowExpand = useCallback((categoryId) => {
    setExpandedRows(prev => ({
      ...prev,
      [categoryId]: !prev[categoryId]
    }));
  }, []);

  // Get sort state from URL (null = no active sort, use default)
  const sortField = searchParams.get('cat_sort_by') || null;
  const sortOrder = searchParams.get('cat_sort_order') || 'desc';

  // Handle sort
  const handleSort = useCallback((field, order) => {
    const params = new URLSearchParams(searchParams);
    if (field) {
      params.set('cat_sort_by', field);
      params.set('cat_sort_order', order);
    } else {
      params.delete('cat_sort_by');
      params.delete('cat_sort_order');
    }
    setSearchParams(params);
  }, [searchParams, setSearchParams]);

  // Get localized category name
  const getCategoryName = useCallback((cat) => {
    const lang = i18n.language || 'uz';
    if (lang.startsWith('ru') && cat.category_name_ru) return cat.category_name_ru;
    if (lang.startsWith('en') && cat.category_name_en) return cat.category_name_en;
    if (cat.category_name_uz) return cat.category_name_uz;
    return cat.category_name;
  }, [i18n.language]);

  // Get localized description
  const getLocalizedDescription = useCallback((cat) => {
    const lang = i18n.language || 'uz';
    if (lang.startsWith('ru') && cat.description_ru) return cat.description_ru;
    if (lang.startsWith('en') && cat.description_en) return cat.description_en;
    return cat.description_uz || cat.description || '';
  }, [i18n.language]);

  // Get score color
  const getScoreColor = (score) => {
    if (score >= 80) return '#10b981';
    if (score >= 60) return '#f59e0b';
    return '#ef4444';
  };

  // Sort categories
  const sortedCategories = useMemo(() => {
    const categories = [...(data?.categories || [])];

    // Determine actual sort field (use total_count as default when no active sort)
    const actualSortField = sortField || 'total_count';
    const actualSortOrder = sortField ? sortOrder : 'desc';

    return categories.sort((a, b) => {
      let aVal = a[actualSortField];
      let bVal = b[actualSortField];

      // Handle category_name sorting with localization
      if (actualSortField === 'category_name') {
        aVal = getCategoryName(a);
        bVal = getCategoryName(b);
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
  }, [data?.categories, sortField, sortOrder, getCategoryName]);

  // Define columns
  const columns = useMemo(() => [
    {
      key: 'category_name',
      label: t('objections.category', 'Kategoriya'),
      sortable: true,
      render: (_, cat) => {
        const isExpanded = expandedRows[cat.category_id];
        const description = getLocalizedDescription(cat);
        return (
          <div className="cell-icon-text" style={{ cursor: 'pointer' }} onClick={() => toggleRowExpand(cat.category_id)}>
            <span className={`expand-icon ${isExpanded ? 'expanded' : ''}`}>
              <IconifyIcon
                icon={isExpanded ? 'solar:alt-arrow-down-bold' : 'solar:alt-arrow-right-bold'}
                width={14}
                style={{ color: isExpanded ? '#BEFF1D' : '#787B84' }}
              />
            </span>
            <div
              className="cell-icon"
              style={{ backgroundColor: `${cat.color}20` }}
            >
              <IconifyIcon
                icon={cat.icon || 'solar:chat-round-warning-outline'}
                width={20}
                style={{ color: cat.color }}
              />
            </div>
            <div className="cell-text-group">
              <span className="cell-text-primary">{getCategoryName(cat)}</span>
              {description && (
                <span
                  className="cell-text-secondary"
                  title={description}
                  style={isExpanded ? { whiteSpace: 'normal', maxWidth: 'none' } : {}}
                >
                  {isExpanded ? description : (description.length > 40 ? description.slice(0, 40) + '...' : description)}
                </span>
              )}
            </div>
          </div>
        );
      }
    },
    {
      key: 'total_count',
      label: t('objections.count', 'Soni'),
      sortable: true,
      render: (value) => (
        <div className="cell-badge">{value}</div>
      )
    },
    {
      key: 'percentage_of_all',
      label: t('objections.percentage', '% dan'),
      sortable: true,
      render: (value, cat) => (
        <div className="cell-progress">
          <div className="progress-bar">
            <div
              className="progress-bar-fill"
              style={{
                width: `${value}%`,
                backgroundColor: cat.color
              }}
            />
          </div>
          <span style={{ color: cat.color, fontWeight: 600 }}>{value}%</span>
        </div>
      )
    },
    {
      key: 'avg_handling_score',
      label: t('objections.avgScore', "O'rt. ball"),
      sortable: true,
      render: (value) => (
        <span
          className="cell-score"
          style={{
            backgroundColor: `${getScoreColor(value)}20`,
            color: getScoreColor(value)
          }}
        >
          {value}%
        </span>
      )
    },
    {
      key: 'success_rate',
      label: t('objections.successRate', 'Hal qilish'),
      sortable: true,
      render: (value) => (
        <div className="cell-progress">
          <div className="progress-bar">
            <div
              className="progress-bar-fill"
              style={{
                width: `${value}%`,
                backgroundColor: getScoreColor(value)
              }}
            />
          </div>
          <span style={{ color: getScoreColor(value), fontWeight: 600 }}>{value}%</span>
        </div>
      )
    },
  ], [t, getCategoryName, getLocalizedDescription, expandedRows, toggleRowExpand]);

  // Summary content
  const summary = data && (
    <>
      <span>
        {t('objections.totalObjections', "Jami e'tirozlar")}: <strong>{data.total_objections}</strong>
      </span>
      <span>
        {t('objections.callsWithObjections', "E'tirozli qo'ng'iroqlar")}: <strong>{data.total_calls_with_objections}</strong>
      </span>
      <span>
        {t('objections.avgPerCall', "O'rtacha/qo'ng'iroq")}: <strong>{data.avg_objections_per_call}</strong>
      </span>
    </>
  );

  return (
    <DataTable
      columns={columns}
      data={sortedCategories}
      hiddenColumns={hiddenColumns}
      sortable={true}
      sortField={sortField}
      sortOrder={sortOrder}
      onSort={handleSort}
      rowKey="category_id"
      summary={summary}
      emptyMessage={t('objections.noData', "Ma'lumot topilmadi")}
    />
  );
};

export default CategoryMatrix;
