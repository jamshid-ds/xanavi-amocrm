import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .category-matrix {
    overflow-x: auto;
  }

  .matrix-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
  }

  .matrix-table thead th {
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

  .matrix-table thead th:first-child {
    border-top-left-radius: 16px;
    padding-left: 20px;
  }

  .matrix-table thead th:last-child {
    border-top-right-radius: 16px;
    padding-right: 20px;
  }

  .matrix-table tbody tr {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.6) 3.33%, rgba(26, 31, 44, 0.4) 100%);
    transition: all 0.2s ease;
  }

  .matrix-table tbody tr:hover {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.8) 3.33%, rgba(26, 31, 44, 0.6) 100%);
  }

  .matrix-table tbody td {
    padding: 16px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
    font-size: 14px;
    color: #fff;
    vertical-align: middle;
  }

  .matrix-table tbody td:first-child {
    padding-left: 20px;
  }

  .matrix-table tbody td:last-child {
    padding-right: 20px;
  }

  .matrix-table tbody tr:last-child td {
    border-bottom: none;
  }

  .matrix-table tbody tr:last-child td:first-child {
    border-bottom-left-radius: 16px;
  }

  .matrix-table tbody tr:last-child td:last-child {
    border-bottom-right-radius: 16px;
  }

  .category-cell {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .category-icon {
    width: 40px;
    height: 40px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .category-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .category-name {
    font-weight: 600;
    color: #fff;
  }

  .category-example {
    font-size: 12px;
    color: #787B84;
    max-width: 200px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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

  .count-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 6px 12px;
    background: rgba(255, 255, 255, 0.05);
    border-radius: 8px;
    font-weight: 600;
  }

  .recommendation-tooltip {
    max-width: 250px;
    font-size: 12px;
    line-height: 1.4;
  }

  @media (max-width: 768px) {
    .category-matrix {
      margin: 0 -12px;
      padding: 0 12px;
    }

    .matrix-table {
      min-width: 650px;
    }

    .matrix-table thead th,
    .matrix-table tbody td {
      padding: 10px 8px;
      font-size: 12px;
    }

    .category-icon {
      width: 28px;
      height: 28px;
    }

    .category-example {
      display: none;
    }

    .recommendation {
      max-width: 150px;
    }

    .score-bar {
      width: 40px;
    }
  }

  @media (max-width: 480px) {
    .matrix-table {
      min-width: 550px;
    }

    .matrix-table thead th,
    .matrix-table tbody td {
      padding: 8px 6px;
      font-size: 11px;
    }

    .category-icon {
      width: 24px;
      height: 24px;
    }
  }
`;

const CategoryMatrix = ({ data, hiddenColumns = [] }) => {
  const { t, i18n } = useTranslation();

  // Check if column is visible
  const isColumnVisible = (columnKey) => !hiddenColumns.includes(columnKey);

  // Get localized category name
  const getCategoryName = (cat) => {
    const lang = i18n.language || 'uz';
    if (lang.startsWith('ru') && cat.category_name_ru) return cat.category_name_ru;
    if (lang.startsWith('en') && cat.category_name_en) return cat.category_name_en;
    if (cat.category_name_uz) return cat.category_name_uz;
    return cat.category_name;
  };

  // Get score color
  const getScoreColor = (score) => {
    if (score >= 80) return '#10b981';
    if (score >= 60) return '#f59e0b';
    return '#ef4444';
  };

  // Sort categories by total_count
  const sortedCategories = useMemo(() => {
    return [...(data?.categories || [])].sort((a, b) => b.total_count - a.total_count);
  }, [data?.categories]);

  if (!data || !sortedCategories.length) {
    return (
      <div className="text-center py-5 text-muted">
        {t('objections.noData', 'Ma\'lumot topilmadi')}
      </div>
    );
  }

  return (
    <>
      <style>{styles}</style>
      <div className="category-matrix">
        <table className="matrix-table">
          <thead>
            <tr>
              {isColumnVisible('category_name') && <th>{t('objections.category', 'Kategoriya')}</th>}
              {isColumnVisible('total_count') && <th>{t('objections.count', 'Soni')}</th>}
              {isColumnVisible('percentage_of_all') && <th>{t('objections.percentage', '% dan')}</th>}
              {isColumnVisible('avg_handling_score') && <th>{t('objections.avgScore', 'O\'rt. ball')}</th>}
              {isColumnVisible('success_rate') && <th>{t('objections.successRate', 'Hal qilish')}</th>}
              {isColumnVisible('recommendation') && <th>{t('objections.recommendation', 'Tavsiya')}</th>}
            </tr>
          </thead>
          <tbody>
            {sortedCategories.map((cat) => (
              <tr key={cat.category_id}>
                {/* Category */}
                {isColumnVisible('category_name') && (
                  <td>
                    <div className="category-cell">
                      <div
                        className="category-icon"
                        style={{ backgroundColor: `${cat.color}20` }}
                      >
                        <IconifyIcon
                          icon={cat.icon || 'solar:chat-round-warning-outline'}
                          width={20}
                          style={{ color: cat.color }}
                        />
                      </div>
                      <div className="category-info">
                        <span className="category-name">{getCategoryName(cat)}</span>
                        {cat.example_phrase && (
                          <span className="category-example" title={cat.example_phrase}>
                            "{cat.example_phrase}"
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                )}

                {/* Count */}
                {isColumnVisible('total_count') && (
                  <td>
                    <div className="count-badge">
                      {cat.total_count}
                    </div>
                  </td>
                )}

                {/* Percentage of all */}
                {isColumnVisible('percentage_of_all') && (
                  <td>
                    <div className="score-cell">
                      <div className="score-bar">
                        <div
                          className="score-bar-fill"
                          style={{
                            width: `${cat.percentage_of_all}%`,
                            backgroundColor: cat.color
                          }}
                        />
                      </div>
                      <span style={{ color: cat.color, fontWeight: 600 }}>
                        {cat.percentage_of_all}%
                      </span>
                    </div>
                  </td>
                )}

                {/* Average handling score */}
                {isColumnVisible('avg_handling_score') && (
                  <td>
                    <span
                      className="percentage-badge"
                      style={{
                        backgroundColor: `${getScoreColor(cat.avg_handling_score)}20`,
                        color: getScoreColor(cat.avg_handling_score)
                      }}
                    >
                      {cat.avg_handling_score}%
                    </span>
                  </td>
                )}

                {/* Success rate */}
                {isColumnVisible('success_rate') && (
                  <td>
                    <div className="score-cell">
                      <div className="score-bar">
                        <div
                          className="score-bar-fill"
                          style={{
                            width: `${cat.success_rate}%`,
                            backgroundColor: getScoreColor(cat.success_rate)
                          }}
                        />
                      </div>
                      <span style={{ color: getScoreColor(cat.success_rate), fontWeight: 600 }}>
                        {cat.success_rate}%
                      </span>
                    </div>
                  </td>
                )}

                {/* Recommendation */}
                {isColumnVisible('recommendation') && (
                  <td>
                    {cat.recommendation && (
                      <div
                        className="recommendation-tooltip"
                        style={{ color: '#787B84' }}
                        title={cat.recommendation}
                      >
                        {cat.recommendation.length > 50
                          ? cat.recommendation.slice(0, 50) + '...'
                          : cat.recommendation}
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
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
            {t('objections.totalObjections', 'Jami e\'tirozlar')}: <strong style={{ color: '#fff' }}>{data.total_objections}</strong>
          </span>
          <span>
            {t('objections.callsWithObjections', 'E\'tirozli qo\'ng\'iroqlar')}: <strong style={{ color: '#fff' }}>{data.total_calls_with_objections}</strong>
          </span>
          <span>
            {t('objections.avgPerCall', 'O\'rtacha/qo\'ng\'iroq')}: <strong style={{ color: '#fff' }}>{data.avg_objections_per_call}</strong>
          </span>
        </div>
      </div>
    </>
  );
};

export default CategoryMatrix;
