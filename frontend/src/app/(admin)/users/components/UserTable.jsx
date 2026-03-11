import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { MoreVertical, Edit, Ban, CheckCircle, Trash2, ArrowUpDown, UserX } from 'lucide-react';

// Row action dropdown
const RowActions = ({ user, onEdit, onDelete, onToggleStatus }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const { t } = useTranslation();

  return (
    <div ref={ref} className="rau-actions-cell">
      <button className="rau-actions-btn" onClick={() => setOpen(!open)}>
        <MoreVertical size={16} />
      </button>
      {open && (
        <div className="rau-dropdown">
          <button className="rau-dropdown__item" onClick={() => { onEdit(); setOpen(false); }}>
            <Edit size={14} />
            {t('users.edit')}
          </button>
          <button className="rau-dropdown__item" onClick={() => { onToggleStatus(); setOpen(false); }}>
            {user.is_active ? <Ban size={14} /> : <CheckCircle size={14} />}
            {t(user.is_active ? 'users.block' : 'users.unblock')}
          </button>
          <div className="rau-dropdown__divider" />
          <button className="rau-dropdown__item rau-dropdown__item--danger" onClick={() => { onDelete(); setOpen(false); }}>
            <Trash2 size={14} />
            {t('users.delete')}
          </button>
        </div>
      )}
    </div>
  );
};

// Sort header cell
const SortHeader = ({ label, field, sort, onSort }) => (
  <th onClick={() => onSort(field)}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      {label}
      <ArrowUpDown
        size={12}
        className={`rau-sort-icon ${sort.field === field ? 'rau-sort-icon--active' : ''}`}
      />
    </div>
  </th>
);

const UserTable = ({ users, sort, onSort, onEdit, onDelete, onToggleStatus, loading }) => {
  const { t } = useTranslation();

  const getInitials = (user) => {
    const first = (user.name || '')[0] || '';
    const last = (user.last_name || '')[0] || '';
    return (first + last).toUpperCase() || '?';
  };

  const formatDate = (timestamp) => {
    if (!timestamp) return '-';
    return new Date(timestamp * 1000).toLocaleDateString();
  };

  if (loading) {
    return (
      <div className="rau-table-wrap">
        <div className="rau-empty">
          <div className="rau-empty__title">...</div>
        </div>
      </div>
    );
  }

  if (!users.length) {
    return (
      <div className="rau-table-wrap">
        <div className="rau-empty">
          <div className="rau-empty__icon-wrap">
            <UserX size={28} />
          </div>
          <div className="rau-empty__title">{t('users.noUsers')}</div>
          <div className="rau-empty__text">{t('users.noUsersHint')}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="rau-table-wrap">
      <div className="rau-table-scroll">
        <table className="rau-table">
          <thead>
            <tr>
              <SortHeader label={t('users.user')} field="name" sort={sort} onSort={onSort} />
              <SortHeader label={t('users.role')} field="role" sort={sort} onSort={onSort} />
              <SortHeader label={t('users.status')} field="is_active" sort={sort} onSort={onSort} />
              <th>{t('users.phone')}</th>
              <SortHeader label={t('users.created')} field="created_at" sort={sort} onSort={onSort} />
              <th style={{ width: 48 }} />
            </tr>
          </thead>
          <tbody>
            {users.map(user => (
              <tr key={user.id}>
                {/* User cell */}
                <td>
                  <div className="rau-user-cell">
                    <div className="rau-avatar">{getInitials(user)}</div>
                    <div className="rau-user-info">
                      <span className="rau-user-info__name">
                        {user.name} {user.last_name || ''}
                      </span>
                      <span className="rau-user-info__email">{user.email || user.login}</span>
                    </div>
                  </div>
                </td>

                {/* Role */}
                <td>
                  <span className={`rau-badge rau-badge--${user.role}`}>
                    {t(`users.${user.role}`)}
                  </span>
                </td>

                {/* Status */}
                <td>
                  <div className={`rau-status rau-status--${user.is_active ? 'active' : 'blocked'}`}>
                    <span className="rau-status-dot" />
                    <span className="rau-status__label">
                      {t(user.is_active ? 'users.active' : 'users.blockedStatus')}
                    </span>
                  </div>
                </td>

                {/* Phone */}
                <td style={{ color: '#A0A0A0' }}>{user.phone || '-'}</td>

                {/* Created */}
                <td style={{ color: '#666666' }}>{formatDate(user.created_at)}</td>

                {/* Actions */}
                <td style={{ padding: '12px 8px' }}>
                  <RowActions
                    user={user}
                    onEdit={() => onEdit(user)}
                    onDelete={() => onDelete(user)}
                    onToggleStatus={() => onToggleStatus(user.id)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default UserTable;
