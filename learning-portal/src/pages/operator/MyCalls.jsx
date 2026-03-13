import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getMyCalls } from '../../api/operator';
import ScoreCircle from '../../components/common/ScoreCircle';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import { Icon } from '@iconify/react';
import './MyCalls.scss';

function formatDate(ts) {
  if (!ts) return '\u2014';
  const d = new Date(ts * 1000);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function scoreColor(score) {
  if (score >= 70) return '#4ade80';
  if (score >= 40) return '#fbbf24';
  return '#ff4757';
}

export default function MyCalls() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [data, setData] = useState({ calls: [], total: 0, pages: 1 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getMyCalls({ page, per_page: 20 })
      .then(setData)
      .finally(() => setLoading(false));
  }, [page]);

  if (loading && page === 1) return <LoadingSpinner />;

  const filteredCalls = search
    ? data.calls.filter(c => (c.phone_number || '').includes(search))
    : data.calls;

  return (
    <div className="calls-page">
      <h1 className="page-title">{t('my_calls')} <span className="calls-count">{data.total}</span></h1>

      <div className="filter-bar">
        <input
          className="filter-search"
          type="text"
          placeholder={t('search') || 'Search...'}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {filteredCalls.length === 0 ? (
        <EmptyState icon="solar:phone-calling-line-duotone" />
      ) : (
        <>
          <div className="calls-table-wrap glass-card">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('date')}</th>
                  <th>{t('phone')}</th>
                  <th>{t('call_direction') || 'Type'}</th>
                  <th>{t('score')}</th>
                  <th>{t('transcription')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filteredCalls.map(call => (
                  <tr key={call.id} onClick={() => navigate(`/my-calls/${call.id}`)} style={{ cursor: 'pointer' }}>
                    <td className="cell-date">{formatDate(call.call_created_at)}</td>
                    <td className="cell-phone">{call.phone_number || '\u2014'}</td>
                    <td>
                      <Icon
                        icon={call.call_direction === 'inbound' ? 'solar:incoming-call-bold' : 'solar:outgoing-call-bold'}
                        width={16}
                        style={{ color: call.call_direction === 'inbound' ? '#4ade80' : '#00e5ff' }}
                      />
                    </td>
                    <td>
                      {call.total_score != null ? (
                        <span className="score-inline" style={{ color: scoreColor(call.total_score) }}>
                          {Math.round(call.total_score)}
                        </span>
                      ) : '\u2014'}
                    </td>
                    <td>
                      {call.transcription ? (
                        <Icon icon="solar:check-circle-bold" width={16} style={{ color: '#4ade80' }} />
                      ) : (
                        <Icon icon="solar:close-circle-bold" width={16} style={{ color: 'rgba(255,255,255,0.15)' }} />
                      )}
                    </td>
                    <td>
                      <Icon icon="solar:arrow-right-bold" width={14} style={{ color: 'rgba(255,255,255,0.2)' }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.pages > 1 && (
            <div className="pagination">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                <Icon icon="solar:arrow-left-bold" width={16} />
              </button>
              <span>{page} / {data.pages}</span>
              <button disabled={page >= data.pages} onClick={() => setPage(p => p + 1)}>
                <Icon icon="solar:arrow-right-bold" width={16} />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
