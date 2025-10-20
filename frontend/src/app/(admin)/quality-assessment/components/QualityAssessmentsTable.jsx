import { useState, useEffect, useRef } from 'react';
import { Grid, _ } from 'gridjs-react';
import { h } from 'gridjs';
import { Card, CardBody, CardHeader, CardTitle } from 'react-bootstrap';
import { getQualityAssessments } from '@/services/api';
import { useTranslation } from 'react-i18next';

const QualityAssessmentsTable = () => {
  const { t, i18n } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [assessments, setAssessments] = useState([]);
  const [totalAssessments, setTotalAssessments] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const gridRef = useRef(null);

  const pageSize = 50;

  // Fetch quality assessments
  const fetchAssessments = async (page = 1) => {
    try {
      setLoading(true);
      const data = await getQualityAssessments({
        page,
        limit: pageSize
      });
      setAssessments(data.data);
      setTotalAssessments(data.total);
      setCurrentPage(page);
    } catch (error) {
      console.error('Error fetching quality assessments:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssessments(1);
  }, []);

  // Utility function to get score color
  const getScoreColor = (score, maxScore) => {
    const percentage = (score / maxScore) * 100;
    if (percentage >= 80) return '#10b981'; // green
    if (percentage >= 60) return '#f59e0b'; // orange
    return '#ef4444'; // red
  };

  // Utility function to format score badge
  const formatScoreBadge = (score, maxScore) => {
    return h('span', {
      style: {
        backgroundColor: getScoreColor(score, maxScore),
        color: '#ffffff',
        padding: '4px 12px',
        borderRadius: '12px',
        fontSize: '13px',
        fontWeight: '600',
        display: 'inline-block'
      }
    }, `${score}/${maxScore}`);
  };

  // Grid columns
  const gridColumns = [
    {
      id: 'call_id',
      name: 'ID',
      width: '80px',
      formatter: (cell) => h('span', {
        style: {
          fontWeight: '500',
          color: 'var(--bs-primary)'
        }
      }, cell)
    },
    {
      id: 'phone_number',
      name: 'Телефон',
      width: '140px',
      formatter: (cell) => cell || '-'
    },
    {
      id: 'total_score',
      name: 'Общий балл',
      width: '120px',
      formatter: (cell) => formatScoreBadge(cell, 100)
    },
    {
      id: 'opening_score',
      name: 'Открытие',
      width: '100px',
      formatter: (cell) => formatScoreBadge(cell, 10)
    },
    {
      id: 'discovery_score',
      name: 'Диагностика',
      width: '120px',
      formatter: (cell) => formatScoreBadge(cell, 25)
    },
    {
      id: 'presentation_score',
      name: 'Презентация',
      width: '130px',
      formatter: (cell) => formatScoreBadge(cell, 30)
    },
    {
      id: 'objection_score',
      name: 'Возражения',
      width: '120px',
      formatter: (cell) => formatScoreBadge(cell, 20)
    },
    {
      id: 'closing_score',
      name: 'Закрытие',
      width: '110px',
      formatter: (cell) => formatScoreBadge(cell, 15)
    },
    {
      id: 'created_at',
      name: 'Дата',
      width: '160px',
      formatter: (cell) => {
        if (!cell) return '-';
        const date = new Date(cell);
        return date.toLocaleString('ru-RU', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        });
      }
    }
  ];

  // Grid data
  const gridData = assessments.map(assessment => [
    assessment.call_id,
    assessment.phone_number,
    assessment.total_score,
    assessment.opening_score,
    assessment.discovery_score,
    assessment.presentation_score,
    assessment.objection_score,
    assessment.closing_score,
    assessment.created_at
  ]);

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h5">
          Оценка качества звонков
          <span
            style={{
              marginLeft: '12px',
              fontSize: '14px',
              fontWeight: '400',
              opacity: 0.7
            }}
          >
            ({totalAssessments} звонков проанализировано)
          </span>
        </CardTitle>
      </CardHeader>
      <CardBody>
        {loading && assessments.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Загрузка...</span>
            </div>
          </div>
        ) : assessments.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 0', color: '#6c757d' }}>
            Нет данных для отображения
          </div>
        ) : (
          <Grid
            ref={gridRef}
            columns={gridColumns}
            data={gridData}
            pagination={{
              enabled: true,
              limit: pageSize
            }}
            search={false}
            sort={false}
            fixedHeader={true}
            style={{
              table: {
                'white-space': 'nowrap'
              }
            }}
            className={{
              table: 'table table-bordered table-hover mb-0',
              th: 'text-center',
              td: 'text-center'
            }}
          />
        )}
      </CardBody>
    </Card>
  );
};

export default QualityAssessmentsTable;
