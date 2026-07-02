import { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getTeamOperators,
  createTeamOperator,
  updateTeamOperator,
  exportTeamCSV,
  getTeamTrainings,
  assignTraining,
} from '../../api/rop';
import { Icon } from '@iconify/react';
import { toast } from 'react-toastify';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import './OperatorsManagement.scss';

/* ── Helpers ── */
const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #6366f1, #818cf8)',
  'linear-gradient(135deg, #ec4899, #f472b6)',
  'linear-gradient(135deg, #14b8a6, #2dd4bf)',
  'linear-gradient(135deg, #f59e0b, #fbbf24)',
  'linear-gradient(135deg, #3b82f6, #60a5fa)',
  'linear-gradient(135deg, #ef4444, #f87171)',
  'linear-gradient(135deg, #8b5cf6, #a78bfa)',
  'linear-gradient(135deg, #10b981, #34d399)',
];

const STATUS_ORDER = { kritichny: 0, snizhen: 1, norma: 2, no_data: 3 };

function hashName(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = str.charCodeAt(i) + ((h << 5) - h);
  return Math.abs(h);
}

function getInitials(name, lastName) {
  const n = (name || '').trim();
  const l = (lastName || '').trim();
  return ((n[0] || '') + (l[0] || '')).toUpperCase() || '?';
}

function avatarGradient(name, lastName) {
  return AVATAR_GRADIENTS[hashName((name || '') + (lastName || '')) % AVATAR_GRADIENTS.length];
}

function coeffColor(score) {
  if (score == null) return '#9ca3af';
  if (score >= 60) return '#15803d';
  if (score >= 40) return '#d97706';
  return '#dc2626';
}

function generateLogin() {
  const adj = ['fast', 'cool', 'smart', 'bright', 'keen', 'swift', 'bold'];
  const noun = ['agent', 'star', 'ace', 'pro', 'ops', 'hero', 'lead'];
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  return `${pick(adj)}_${pick(noun)}_${Math.floor(100 + Math.random() * 900)}`;
}

function generatePassword() {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$';
  let pw = '';
  for (let i = 0; i < 12; i++) pw += chars[Math.floor(Math.random() * chars.length)];
  return pw;
}

function formatSalaryImpact(val) {
  if (val == null) return '0%';
  if (val > 0) return `+${val}%`;
  return `${val}%`;
}

function salaryClass(val) {
  if (val > 0) return 'positive';
  if (val < 0) return 'negative';
  return 'neutral';
}

const DATE_LOCALE_MAP = { uz: 'uz-UZ', ru: 'ru-RU', en: 'en-US' };

const COLUMNS = [
  { key: 'name',              label: 'name' },
  { key: 'avg_score',         label: 'coefficient' },
  { key: 'status',            label: 'status' },
  { key: 'assigned_courses',  label: 'courses' },
  { key: 'completed_courses', label: 'progress' },
  { key: 'last_training',     label: 'last_training' },
  { key: 'salary_impact',     label: 'salary_impact' },
];

const STATUS_KEYS = {
  norma: 'norma',
  snizhen: 'snizhen',
  kritichny: 'kritichny',
  no_data: 'no_data_status',
};

const COEFF_FILTERS = [
  { value: 'all',  label: 'all_statuses' },
  { value: 'high', label: '60+' },
  { value: 'mid',  label: '40-59' },
  { value: 'low',  label: '<40' },
];

/* ── Component ── */
export default function OperatorsManagement() {
  const { t, i18n } = useTranslation();

  const formatDate = (d) => {
    if (!d) return '--';
    const locale = DATE_LOCALE_MAP[i18n.language] || 'en-US';
    return new Date(d).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  /* Data */
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);

  /* Filters */
  const [statusFilter, setStatusFilter] = useState('all');
  const [coeffFilter, setCoeffFilter] = useState('all');
  const [search, setSearch] = useState('');

  /* Sort */
  const [sortKey, setSortKey] = useState('name');
  const [sortDir, setSortDir] = useState('asc');

  /* Create modal */
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', last_name: '', login: '', password: '', email: '', phone: '' });

  /* Assign modal */
  const [assignTarget, setAssignTarget] = useState(null);
  const [trainings, setTrainings] = useState([]);
  const [trainingsLoading, setTrainingsLoading] = useState(false);
  const [selectedCourses, setSelectedCourses] = useState([]);
  const [assignDeadline, setAssignDeadline] = useState('');
  const [assignPriority, setAssignPriority] = useState('normal');
  const [assignSubmitting, setAssignSubmitting] = useState(false);

  /* ── Load ── */
  const load = useCallback(() => {
    setLoading(true);
    getTeamOperators()
      .then((d) => setOperators(d.operators || []))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  /* ── Sort handler ── */
  const handleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  /* ── Filtered + sorted ── */
  const displayed = useMemo(() => {
    let list = [...operators];

    if (statusFilter !== 'all') list = list.filter(op => op.status === statusFilter);

    if (coeffFilter !== 'all') {
      list = list.filter(op => {
        const s = op.avg_score;
        if (coeffFilter === 'high') return s != null && s >= 60;
        if (coeffFilter === 'mid')  return s != null && s >= 40 && s < 60;
        if (coeffFilter === 'low')  return s != null && s < 40;
        return true;
      });
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(op =>
        `${op.name || ''} ${op.last_name || ''} ${op.login || ''}`.toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => {
      let av, bv;
      switch (sortKey) {
        case 'name':
          av = `${a.name || ''} ${a.last_name || ''}`.toLowerCase();
          bv = `${b.name || ''} ${b.last_name || ''}`.toLowerCase();
          return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
        case 'status':
          av = STATUS_ORDER[a.status] ?? 4;
          bv = STATUS_ORDER[b.status] ?? 4;
          break;
        default:
          av = a[sortKey] ?? -Infinity;
          bv = b[sortKey] ?? -Infinity;
      }
      if (sortKey !== 'name') return sortDir === 'asc' ? av - bv : bv - av;
      return 0;
    });
    return list;
  }, [operators, statusFilter, coeffFilter, search, sortKey, sortDir]);

  /* ── Create ── */
  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await createTeamOperator(form);
      toast.success(t('operator_created'));
      setShowCreate(false);
      setForm({ name: '', last_name: '', login: '', password: '', email: '', phone: '' });
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || t('error'));
    }
  };

  /* ── Toggle active ── */
  const toggleStatus = async (op) => {
    try {
      await updateTeamOperator(op.id, { is_active: !op.is_active });
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || t('error'));
    }
  };

  /* ── CSV Export ── */
  const handleExportCSV = async () => {
    try {
      const blob = await exportTeamCSV();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `operators_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(t('csv_exported'));
    } catch {
      toast.error(t('export_failed'));
    }
  };

  /* ── Assign course modal ── */
  const openAssignModal = (op) => {
    setAssignTarget(op);
    setSelectedCourses([]);
    setAssignDeadline('');
    setAssignPriority('normal');
    setTrainingsLoading(true);
    getTeamTrainings()
      .then(d => setTrainings(d.trainings || []))
      .catch(() => toast.error(t('failed_load_courses')))
      .finally(() => setTrainingsLoading(false));
  };

  const toggleCourse = (id) => {
    setSelectedCourses(prev => prev.includes(id) ? prev.filter(c => c !== id) : [...prev, id]);
  };

  const handleAssignCourses = async (e) => {
    e.preventDefault();
    if (!selectedCourses.length) return;
    setAssignSubmitting(true);
    try {
      for (const courseId of selectedCourses) {
        await assignTraining({
          training_type_id: courseId,
          operator_id: assignTarget.id,
          due_date: assignDeadline || null,
          priority: assignPriority,
        });
      }
      toast.success(t('courses_assigned', { count: selectedCourses.length }));
      setAssignTarget(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || t('assignment_failed'));
    } finally {
      setAssignSubmitting(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="op-page">
      {/* ── Header ── */}
      <div className="op-page__header">
        <h1 className="page-title">{t('operators')}</h1>
        <div className="op-page__actions">
          <button className="btn btn-secondary btn-sm" onClick={handleExportCSV}>
            <Icon icon="solar:download-minimalistic-bold" width={15} />
            {t('export_csv')}
          </button>
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <Icon icon="solar:add-circle-bold" width={18} />
            {t('create')}
          </button>
        </div>
      </div>

      {/* ── Filter Bar ── */}
      <div className="filter-bar">
        <select
          className="filter-select"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
        >
          <option value="all">{t('all_statuses')}</option>
          <option value="norma">{t('norma')}</option>
          <option value="snizhen">{t('snizhen')}</option>
          <option value="kritichny">{t('kritichny')}</option>
          <option value="no_data">{t('no_data_status')}</option>
        </select>

        <select
          className="filter-select"
          value={coeffFilter}
          onChange={e => setCoeffFilter(e.target.value)}
        >
          {COEFF_FILTERS.map(f => (
            <option key={f.value} value={f.value}>
              {t('coefficient')}: {f.value === 'all' ? t('all_statuses') : f.label}
            </option>
          ))}
        </select>

        <input
          className="filter-search"
          placeholder={t('search')}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {/* ── Table ── */}
      <div className="op-table-wrap">
        <table className="table op-table">
          <thead>
            <tr>
              {COLUMNS.map(col => (
                <th
                  key={col.key}
                  onClick={() => handleSort(col.key)}
                  className={sortKey === col.key ? 'sorted' : ''}
                >
                  {t(col.label)}
                  {sortKey === col.key && (
                    <span className="sort-arrow">{sortDir === 'asc' ? '\u2191' : '\u2193'}</span>
                  )}
                </th>
              ))}
              <th>{t('actions')}</th>
            </tr>
          </thead>
          <tbody>
            {displayed.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length + 1} className="op-table__empty">
                  {t('no_data')}
                </td>
              </tr>
            )}
            {displayed.map(op => {
              const fullName = `${op.name || ''} ${op.last_name || ''}`.trim();
              const cColor = coeffColor(op.avg_score);
              const courseTags = op.course_names || [];

              return (
                <tr key={op.id} className={!op.is_active ? 'row-inactive' : ''}>
                  {/* Seller */}
                  <td className="op-table__name-cell">
                    <div className="op-table__name-wrap">
                      <div className="avatar md" style={{ background: avatarGradient(op.name, op.last_name) }}>
                        {getInitials(op.name, op.last_name)}
                      </div>
                      <div className="op-table__name-info">
                        <a
                          className="op-table__fullname op-table__fullname--link"
                          href={op.responsible_user_id ? `https://xanavi-ai.uz/calls?view=calls&operator_id=${op.responsible_user_id}` : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {fullName} {op.responsible_user_id ? '↗' : ''}
                        </a>
                        <span className="op-table__role-sub">{t(op.role || 'operator')}</span>
                      </div>
                    </div>
                  </td>

                  {/* Coefficient */}
                  <td>
                    <div className="op-table__coeff">
                      <div className="op-table__coeff-top">
                        <span className="op-table__coeff-num" style={{ color: cColor }}>
                          {op.avg_score != null ? op.avg_score : '--'}
                        </span>
                        {op.trend != null && op.trend !== 0 && (
                          <span className={`trend-arrow ${op.trend > 0 ? 'up' : 'down'}`}>
                            {op.trend > 0 ? '\u2191' : '\u2193'}
                          </span>
                        )}
                        {(op.trend == null || op.trend === 0) && op.avg_score != null && (
                          <span className="trend-arrow flat">--</span>
                        )}
                      </div>
                      <div className="coeff-bar">
                        <div
                          className={`coeff-fill ${op.avg_score >= 60 ? 'green' : op.avg_score >= 40 ? 'yellow' : 'red'}`}
                          style={{ width: `${Math.min(op.avg_score || 0, 100)}%` }}
                        />
                      </div>
                    </div>
                  </td>

                  {/* Status */}
                  <td>
                    <span className={`status-badge ${op.status || 'no_data'}`}>
                      {t(STATUS_KEYS[op.status] || 'no_data_status')}
                    </span>
                  </td>

                  {/* Assigned Courses */}
                  <td>
                    <div className="op-table__course-tags">
                      {courseTags.length > 0 ? courseTags.map((c, i) => (
                        <span key={i} className="course-tag">{c}</span>
                      )) : (
                        <span className="op-table__muted">{op.total_assigned_courses || 0}</span>
                      )}
                    </div>
                  </td>

                  {/* Progress */}
                  <td className="op-table__progress">
                    <span className="op-table__progress-frac">
                      {op.completed_courses ?? 0} / {op.total_assigned_courses ?? 0}
                    </span>
                  </td>

                  {/* Last Training */}
                  <td className="op-table__date">{formatDate(op.last_training_date)}</td>

                  {/* Salary Impact */}
                  <td>
                    <span className={`op-table__salary ${salaryClass(op.salary_impact)}`}>
                      {formatSalaryImpact(op.salary_impact)}
                    </span>
                  </td>

                  {/* Actions */}
                  <td>
                    <div className="op-table__act-row">
                      <button
                        className="action-btn accent"
                        title={t('assign_course')}
                        onClick={() => openAssignModal(op)}
                      >
                        <Icon icon="solar:add-circle-linear" width={16} />
                      </button>
                      <button
                        className={`action-btn ${op.is_active ? 'danger' : 'accent'}`}
                        title={op.is_active ? t('block') : t('activate')}
                        onClick={() => toggleStatus(op)}
                      >
                        <Icon icon={op.is_active ? 'solar:lock-bold' : 'solar:check-circle-bold'} width={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ── Create Operator Modal ── */}
      {showCreate && (
        <div className="modal-overlay" onClick={() => setShowCreate(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('create')} {t('operator').toLowerCase()}</h2>
              <button className="close-btn" onClick={() => setShowCreate(false)}>
                <Icon icon="solar:close-circle-linear" width={20} />
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="modal-body">
                <div className="form-row-2">
                  <div className="form-group">
                    <label className="form-label">{t('name')}</label>
                    <input
                      className="form-control"
                      value={form.name}
                      onChange={e => setForm({ ...form, name: e.target.value })}
                      required
                      placeholder={t('name')}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">{t('last_name')}</label>
                    <input
                      className="form-control"
                      value={form.last_name}
                      onChange={e => setForm({ ...form, last_name: e.target.value })}
                      placeholder={t('last_name')}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">{t('login')}</label>
                  <div className="input-row">
                    <input
                      className="form-control"
                      value={form.login}
                      onChange={e => setForm({ ...form, login: e.target.value })}
                      required
                      placeholder={t('login')}
                    />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm({ ...form, login: generateLogin() })}>
                      <Icon icon="solar:refresh-bold" width={13} />
                      {t('generate')}
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">{t('password')}</label>
                  <div className="input-row">
                    <input
                      className="form-control"
                      type="text"
                      value={form.password}
                      onChange={e => setForm({ ...form, password: e.target.value })}
                      required
                      placeholder={t('password')}
                    />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm({ ...form, password: generatePassword() })}>
                      <Icon icon="solar:refresh-bold" width={13} />
                      {t('generate')}
                    </button>
                  </div>
                </div>

                <div className="form-row-2">
                  <div className="form-group">
                    <label className="form-label">{t('email')}</label>
                    <input
                      className="form-control"
                      type="email"
                      value={form.email}
                      onChange={e => setForm({ ...form, email: e.target.value })}
                      placeholder={t('email')}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">{t('phone')}</label>
                    <input
                      className="form-control"
                      value={form.phone}
                      onChange={e => setForm({ ...form, phone: e.target.value })}
                      placeholder={t('phone')}
                    />
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>
                  {t('cancel')}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t('create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Assign Course Modal ── */}
      {assignTarget && (
        <div className="modal-overlay" onClick={() => setAssignTarget(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                <Icon icon="solar:clipboard-add-bold-duotone" width={22} />
                {t('assign_course')}
              </h2>
              <button className="close-btn" onClick={() => setAssignTarget(null)}>
                <Icon icon="solar:close-circle-linear" width={20} />
              </button>
            </div>

            <form onSubmit={handleAssignCourses}>
              <div className="modal-body">
                {/* Operator info */}
                <div className="assign-operator-info">
                  <div className="avatar md" style={{ background: avatarGradient(assignTarget.name, assignTarget.last_name) }}>
                    {getInitials(assignTarget.name, assignTarget.last_name)}
                  </div>
                  <div>
                    <div className="assign-operator-name">{assignTarget.name} {assignTarget.last_name || ''}</div>
                    <div className="assign-operator-role">{t(assignTarget.role || 'operator')}</div>
                  </div>
                </div>

                {/* Course checkboxes */}
                <label className="form-label" style={{ marginTop: 16 }}>
                  {t('select_courses')}
                </label>
                {trainingsLoading ? (
                  <div className="assign-loading">
                    <Icon icon="svg-spinners:ring-resize" width={20} />
                    {t('loading')}
                  </div>
                ) : (
                  <div className="assign-courses-list">
                    {trainings.map(tr => (
                      <label
                        key={tr.id}
                        className={`assign-course-item ${selectedCourses.includes(tr.id) ? 'checked' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedCourses.includes(tr.id)}
                          onChange={() => toggleCourse(tr.id)}
                        />
                        <div className="assign-course-info">
                          <span className="assign-course-name">{tr.training_name || tr.name}</span>
                          {tr.description && <span className="assign-course-desc">{tr.description}</span>}
                          {tr.duration_minutes && (
                            <span className="assign-course-dur">
                              <Icon icon="solar:clock-circle-line-duotone" width={12} />
                              {tr.duration_minutes} {t('min')}
                            </span>
                          )}
                        </div>
                      </label>
                    ))}
                    {trainings.length === 0 && (
                      <div className="op-table__muted" style={{ padding: 20, textAlign: 'center' }}>
                        {t('no_courses_available')}
                      </div>
                    )}
                  </div>
                )}

                {/* Deadline */}
                <div className="form-group" style={{ marginTop: 16 }}>
                  <label className="form-label">{t('deadline')}</label>
                  <input
                    type="date"
                    className="form-control"
                    value={assignDeadline}
                    onChange={e => setAssignDeadline(e.target.value)}
                  />
                </div>

                {/* Priority */}
                <div className="form-group">
                  <label className="form-label">{t('priority')}</label>
                  <div className="assign-priority-row">
                    {['low', 'normal', 'high'].map(p => (
                      <button
                        key={p}
                        type="button"
                        className={`assign-priority-btn ${assignPriority === p ? 'active' : ''} ${p}`}
                        onClick={() => setAssignPriority(p)}
                      >
                        {t(`priority_${p}`)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAssignTarget(null)}>
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={assignSubmitting || selectedCourses.length === 0}
                >
                  {assignSubmitting ? (
                    <>
                      <Icon icon="svg-spinners:ring-resize" width={16} />
                      {t('assigning')}...
                    </>
                  ) : (
                    <>
                      <Icon icon="solar:check-circle-bold" width={16} />
                      {t('assign')} ({selectedCourses.length})
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
