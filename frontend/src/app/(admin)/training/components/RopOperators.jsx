import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import {
  getRopTeamOperators,
  createRopOperator,
  updateRopOperator,
  exportRopTeamCSV,
  assignRopTraining,
  getRopTrainingTypes
} from '@/services/api';

const styles = `
  .rop-operators-container {
    padding: 0 20px;
    margin-top: 20px;
  }

  .rop-operators-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24px;
    flex-wrap: wrap;
    gap: 16px;
  }

  .rop-operators-title {
    font-size: 24px;
    font-weight: 700;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .rop-header-actions {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .rop-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s ease;
    border: none;
    white-space: nowrap;
  }

  .rop-btn-primary {
    background: #BEFF1D;
    color: #1a1f2c;
  }

  .rop-btn-primary:hover {
    background: #d4ff5c;
    transform: translateY(-1px);
  }

  .rop-btn-primary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    transform: none;
  }

  .rop-btn-secondary {
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
    border: 1px solid rgba(255, 255, 255, 0.08);
  }

  .rop-btn-secondary:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.15);
  }

  .rop-btn-secondary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .rop-btn-sm {
    padding: 6px 14px;
    font-size: 13px;
    border-radius: 8px;
  }

  .rop-btn-danger {
    background: rgba(239, 68, 68, 0.15);
    color: #ef4444;
    border: 1px solid rgba(239, 68, 68, 0.3);
  }

  .rop-btn-danger:hover {
    background: rgba(239, 68, 68, 0.25);
  }

  .rop-filter-bar {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 20px;
    flex-wrap: wrap;
  }

  .rop-filter-select,
  .rop-filter-input {
    padding: 10px 16px;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
    color: #fff;
    font-size: 13px;
    outline: none;
    transition: border-color 0.2s ease;
    min-width: 160px;
  }

  .rop-filter-select:focus,
  .rop-filter-input:focus {
    border-color: rgba(190, 255, 29, 0.4);
  }

  .rop-filter-select option {
    background: #1a1f2c;
    color: #fff;
  }

  .rop-filter-input {
    min-width: 220px;
  }

  .rop-filter-input::placeholder {
    color: #787B84;
  }

  .rop-table-card {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 16px;
    overflow: hidden;
  }

  .rop-table-wrapper {
    overflow-x: auto;
  }

  .rop-table {
    width: 100%;
    border-collapse: collapse;
  }

  .rop-table th {
    padding: 14px 16px;
    text-align: left;
    font-size: 12px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    cursor: pointer;
    user-select: none;
    white-space: nowrap;
    transition: color 0.2s ease;
  }

  .rop-table th:hover {
    color: #BEFF1D;
  }

  .rop-table th.active-sort {
    color: #BEFF1D;
  }

  .rop-sort-icon {
    display: inline-flex;
    margin-left: 4px;
    vertical-align: middle;
    opacity: 0.6;
  }

  .rop-table th.active-sort .rop-sort-icon {
    opacity: 1;
  }

  .rop-table td {
    padding: 14px 16px;
    font-size: 14px;
    color: #fff;
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
    vertical-align: middle;
  }

  .rop-table tr:last-child td {
    border-bottom: none;
  }

  .rop-table tr:hover td {
    background: rgba(255, 255, 255, 0.02);
  }

  .rop-operator-name-cell {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .rop-operator-avatar {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: linear-gradient(135deg, #BEFF1D 0%, #7acc00 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    font-weight: 700;
    color: #1a1f2c;
    flex-shrink: 0;
  }

  .rop-operator-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .rop-operator-fullname {
    font-weight: 600;
    font-size: 14px;
    color: #fff;
  }

  .rop-operator-role {
    font-size: 12px;
    color: #787B84;
  }

  .rop-coeff-cell {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .rop-coeff-score {
    font-size: 18px;
    font-weight: 700;
    min-width: 36px;
  }

  .rop-coeff-trend-up {
    color: #22c55e;
  }

  .rop-coeff-trend-down {
    color: #ef4444;
  }

  .rop-coeff-trend-flat {
    color: #787B84;
  }

  .rop-progress-bar {
    width: 60px;
    height: 6px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }

  .rop-progress-fill {
    height: 100%;
    border-radius: 3px;
    transition: width 0.3s ease;
  }

  .rop-status-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 12px;
    border-radius: 20px;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }

  .rop-status-norma {
    background: rgba(34, 197, 94, 0.15);
    color: #22c55e;
    border: 1px solid rgba(34, 197, 94, 0.3);
  }

  .rop-status-snizhen {
    background: rgba(234, 179, 8, 0.15);
    color: #eab308;
    border: 1px solid rgba(234, 179, 8, 0.3);
  }

  .rop-status-kritichny {
    background: rgba(239, 68, 68, 0.15);
    color: #ef4444;
    border: 1px solid rgba(239, 68, 68, 0.3);
  }

  .rop-status-no_data {
    background: rgba(120, 123, 132, 0.15);
    color: #787B84;
    border: 1px solid rgba(120, 123, 132, 0.3);
  }

  .rop-courses-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .rop-course-tag {
    display: inline-flex;
    align-items: center;
    padding: 3px 10px;
    border-radius: 12px;
    font-size: 11px;
    font-weight: 500;
    background: rgba(190, 255, 29, 0.1);
    color: #BEFF1D;
    border: 1px solid rgba(190, 255, 29, 0.2);
    white-space: nowrap;
  }

  .rop-course-count {
    font-size: 12px;
    color: #787B84;
  }

  .rop-progress-fraction {
    font-size: 14px;
    font-weight: 500;
  }

  .rop-last-training-date {
    font-size: 13px;
    color: #787B84;
  }

  .rop-salary-impact {
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
  }

  .rop-salary-positive {
    color: #22c55e;
  }

  .rop-salary-neutral {
    color: #787B84;
  }

  .rop-salary-negative {
    color: #ef4444;
  }

  .rop-salary-warning {
    color: #eab308;
  }

  .rop-actions-cell {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .rop-empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 60px 20px;
    text-align: center;
  }

  .rop-empty-icon {
    width: 72px;
    height: 72px;
    border-radius: 50%;
    background: rgba(190, 255, 29, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 20px;
  }

  .rop-empty-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 8px;
  }

  .rop-empty-desc {
    font-size: 14px;
    color: #787B84;
    max-width: 360px;
  }

  .rop-loading {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 60px;
    color: #787B84;
    font-size: 14px;
    gap: 10px;
  }

  .rop-error-banner {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 16px;
    background: rgba(239, 68, 68, 0.1);
    border: 1px solid rgba(239, 68, 68, 0.3);
    border-radius: 10px;
    color: #ef4444;
    font-size: 13px;
    margin-bottom: 16px;
  }

  .rop-error-banner button {
    margin-left: auto;
    background: none;
    border: none;
    color: #ef4444;
    cursor: pointer;
    padding: 4px;
    display: flex;
  }

  /* Modal styles */
  .rop-modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
  }

  .rop-modal-content {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.95) 0%, rgba(20, 24, 35, 0.98) 100%);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 16px;
    max-width: 560px;
    width: 90%;
    max-height: 85vh;
    overflow-y: auto;
    padding: 32px;
  }

  .rop-modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24px;
  }

  .rop-modal-title {
    font-size: 20px;
    font-weight: 700;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .rop-modal-close {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 8px;
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    color: #787B84;
    transition: all 0.2s ease;
  }

  .rop-modal-close:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.1);
  }

  .rop-form-group {
    margin-bottom: 18px;
  }

  .rop-form-label {
    display: block;
    font-size: 13px;
    font-weight: 500;
    color: #787B84;
    margin-bottom: 6px;
  }

  .rop-form-input {
    width: 100%;
    padding: 10px 14px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
    color: #fff;
    font-size: 14px;
    outline: none;
    transition: border-color 0.2s ease;
    box-sizing: border-box;
  }

  .rop-form-input:focus {
    border-color: rgba(190, 255, 29, 0.4);
  }

  .rop-form-input::placeholder {
    color: #787B84;
  }

  .rop-form-row {
    display: flex;
    gap: 12px;
  }

  .rop-form-row .rop-form-group {
    flex: 1;
  }

  .rop-input-with-btn {
    display: flex;
    gap: 8px;
  }

  .rop-input-with-btn .rop-form-input {
    flex: 1;
  }

  .rop-input-with-btn .rop-btn-sm {
    flex-shrink: 0;
  }

  .rop-modal-footer {
    display: flex;
    justify-content: flex-end;
    gap: 12px;
    margin-top: 28px;
    padding-top: 20px;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }

  /* Assign course modal specifics */
  .rop-assign-operator-info {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 12px;
    margin-bottom: 24px;
  }

  .rop-assign-avatar {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: linear-gradient(135deg, #BEFF1D 0%, #7acc00 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    font-weight: 700;
    color: #1a1f2c;
    flex-shrink: 0;
  }

  .rop-assign-name {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
  }

  .rop-assign-meta {
    font-size: 12px;
    color: #787B84;
    margin-top: 2px;
  }

  .rop-checkbox-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 220px;
    overflow-y: auto;
    padding: 4px 0;
  }

  .rop-checkbox-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    background: rgba(255, 255, 255, 0.02);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 10px;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .rop-checkbox-item:hover {
    background: rgba(255, 255, 255, 0.04);
    border-color: rgba(255, 255, 255, 0.1);
  }

  .rop-checkbox-item.checked {
    border-color: rgba(190, 255, 29, 0.3);
    background: rgba(190, 255, 29, 0.05);
  }

  .rop-checkbox {
    width: 18px;
    height: 18px;
    border-radius: 4px;
    border: 2px solid rgba(255, 255, 255, 0.2);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: all 0.2s ease;
  }

  .rop-checkbox.checked {
    background: #BEFF1D;
    border-color: #BEFF1D;
  }

  .rop-checkbox-label {
    font-size: 14px;
    color: #fff;
    flex: 1;
  }

  .rop-priority-selector {
    display: flex;
    gap: 8px;
  }

  .rop-priority-option {
    flex: 1;
    padding: 10px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    background: rgba(255, 255, 255, 0.03);
    color: #787B84;
    font-size: 13px;
    font-weight: 500;
    text-align: center;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .rop-priority-option:hover {
    border-color: rgba(255, 255, 255, 0.15);
    color: #fff;
  }

  .rop-priority-option.selected {
    border-color: rgba(190, 255, 29, 0.4);
    background: rgba(190, 255, 29, 0.08);
    color: #BEFF1D;
  }

  .rop-table-count {
    font-size: 13px;
    color: #787B84;
    margin-bottom: 12px;
  }

  @keyframes rop-spin {
    to { transform: rotate(360deg); }
  }

  .rop-spinner {
    animation: rop-spin 1s linear infinite;
  }
`;

// ---- Helper functions ----

const ADJECTIVES = ['fast', 'smart', 'cool', 'brave', 'calm', 'keen', 'bold', 'wise', 'kind', 'fair'];
const NOUNS = ['tiger', 'eagle', 'wolf', 'shark', 'falcon', 'lion', 'bear', 'hawk', 'fox', 'lynx'];

function generateLogin() {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${adj}_${noun}_${num}`;
}

function generatePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
  let result = '';
  for (let i = 0; i < 12; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function deriveStatus(avgScore) {
  if (avgScore == null || avgScore === undefined) return 'no_data';
  if (avgScore >= 60) return 'norma';
  if (avgScore >= 40) return 'snizhen';
  return 'kritichny';
}

function getStatusLabel(status, t) {
  switch (status) {
    case 'norma': return t('rop.status.norma', 'Norma');
    case 'snizhen': return t('rop.status.snizhen', 'Snizhen');
    case 'kritichny': return t('rop.status.kritichny', 'Kritichny');
    default: return t('rop.status.noData', 'No Data');
  }
}

function formatSalaryImpact(impact) {
  if (impact == null) return { text: '0%', cls: 'rop-salary-neutral' };
  if (impact > 0) return { text: `+${impact}%`, cls: 'rop-salary-positive' };
  if (impact >= -5) return { text: `${impact}%`, cls: 'rop-salary-warning' };
  return { text: `${impact}%`, cls: 'rop-salary-negative' };
}

function formatDate(dateStr) {
  if (!dateStr) return '---';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return dateStr;
  }
}

function getInitials(name, lastName) {
  const first = name ? name.charAt(0).toUpperCase() : '';
  const last = lastName ? lastName.charAt(0).toUpperCase() : '';
  return first + last || '?';
}

function getCoeffColor(score) {
  if (score == null) return '#787B84';
  if (score >= 60) return '#22c55e';
  if (score >= 40) return '#eab308';
  return '#ef4444';
}

// ---- Main Component ----

export default function RopOperators({ selectedTeam }) {
  const { t } = useTranslation();

  // Data
  const [operators, setOperators] = useState([]);
  const [trainingTypes, setTrainingTypes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [coeffFilter, setCoeffFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Sorting
  const [sortField, setSortField] = useState('name');
  const [sortDir, setSortDir] = useState('asc');

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState(null);

  // Create form
  const [createForm, setCreateForm] = useState({
    name: '',
    last_name: '',
    login: '',
    password: '',
    email: '',
    phone: ''
  });
  const [creating, setCreating] = useState(false);

  // Assign form
  const [selectedTrainings, setSelectedTrainings] = useState([]);
  const [assignDeadline, setAssignDeadline] = useState('');
  const [assignPriority, setAssignPriority] = useState('normal');
  const [assigning, setAssigning] = useState(false);

  // CSV export loading
  const [exporting, setExporting] = useState(false);

  // ---- Data loading ----

  const loadOperators = useCallback(async () => {
    if (!selectedTeam?.id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getRopTeamOperators(selectedTeam.id);
      setOperators(res.operators || []);
    } catch (err) {
      console.error('[RopOperators] Failed to load operators:', err);
      setError(err?.message || t('rop.errors.loadFailed', 'Failed to load operators'));
      setOperators([]);
    } finally {
      setLoading(false);
    }
  }, [selectedTeam?.id, t]);

  const loadTrainingTypes = useCallback(async () => {
    try {
      const res = await getRopTrainingTypes();
      setTrainingTypes(res.training_types || []);
    } catch (err) {
      console.error('[RopOperators] Failed to load training types:', err);
      setTrainingTypes([]);
    }
  }, []);

  useEffect(() => {
    loadOperators();
    loadTrainingTypes();
  }, [loadOperators, loadTrainingTypes]);

  // ---- Filtering ----

  const filteredAndSorted = useMemo(() => {
    let result = [...operators];

    // Status filter
    if (statusFilter !== 'all') {
      result = result.filter(op => {
        const status = op.status || deriveStatus(op.avg_score);
        return status === statusFilter;
      });
    }

    // Coefficient filter
    if (coeffFilter !== 'all') {
      result = result.filter(op => {
        const score = op.avg_score ?? op.coefficient;
        if (score == null) return false;
        if (coeffFilter === '60+') return score >= 60;
        if (coeffFilter === '40-59') return score >= 40 && score < 60;
        if (coeffFilter === '<40') return score < 40;
        return true;
      });
    }

    // Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(op => {
        const fullName = `${op.name || ''} ${op.last_name || ''}`.toLowerCase();
        const login = (op.login || '').toLowerCase();
        const email = (op.email || '').toLowerCase();
        return fullName.includes(q) || login.includes(q) || email.includes(q);
      });
    }

    // Sorting
    result.sort((a, b) => {
      let aVal, bVal;
      switch (sortField) {
        case 'name':
          aVal = `${a.name || ''} ${a.last_name || ''}`.toLowerCase();
          bVal = `${b.name || ''} ${b.last_name || ''}`.toLowerCase();
          break;
        case 'coefficient':
          aVal = a.avg_score ?? a.coefficient ?? -1;
          bVal = b.avg_score ?? b.coefficient ?? -1;
          break;
        case 'status':
          aVal = a.status || deriveStatus(a.avg_score);
          bVal = b.status || deriveStatus(b.avg_score);
          break;
        case 'progress':
          aVal = a.completed_trainings ?? 0;
          bVal = b.completed_trainings ?? 0;
          break;
        case 'last_training':
          aVal = a.last_training_at || '';
          bVal = b.last_training_at || '';
          break;
        case 'salary_impact':
          aVal = a.salary_impact ?? 0;
          bVal = b.salary_impact ?? 0;
          break;
        default:
          aVal = '';
          bVal = '';
      }

      if (typeof aVal === 'string') {
        const cmp = aVal.localeCompare(bVal);
        return sortDir === 'asc' ? cmp : -cmp;
      }
      return sortDir === 'asc' ? aVal - bVal : bVal - aVal;
    });

    return result;
  }, [operators, statusFilter, coeffFilter, searchQuery, sortField, sortDir]);

  // ---- Sort handler ----

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (field) => {
    if (sortField !== field) {
      return (
        <span className="rop-sort-icon">
          <IconifyIcon icon="mdi:unfold-more-horizontal" width={14} />
        </span>
      );
    }
    return (
      <span className="rop-sort-icon">
        <IconifyIcon
          icon={sortDir === 'asc' ? 'mdi:arrow-up' : 'mdi:arrow-down'}
          width={14}
        />
      </span>
    );
  };

  // ---- CSV Export ----

  const handleExportCSV = async () => {
    if (!selectedTeam?.id) return;
    setExporting(true);
    try {
      const res = await exportRopTeamCSV(selectedTeam.id);
      const blob = res instanceof Blob ? res : new Blob([res], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `operators_${selectedTeam.name || selectedTeam.id}_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('[RopOperators] Failed to export CSV:', err);
      setError(err?.message || t('rop.errors.exportFailed', 'Failed to export CSV'));
    } finally {
      setExporting(false);
    }
  };

  // ---- Create Operator ----

  const openCreateModal = () => {
    setCreateForm({
      name: '',
      last_name: '',
      login: generateLogin(),
      password: generatePassword(),
      email: '',
      phone: ''
    });
    setCreateModalOpen(true);
  };

  const handleCreateFormChange = (field, value) => {
    setCreateForm(prev => ({ ...prev, [field]: value }));
  };

  const handleCreateOperator = async () => {
    if (!createForm.name.trim() || !createForm.last_name.trim()) {
      alert(t('rop.errors.nameRequired', 'Name and last name are required'));
      return;
    }
    if (!createForm.login.trim()) {
      alert(t('rop.errors.loginRequired', 'Login is required'));
      return;
    }
    setCreating(true);
    try {
      await createRopOperator(selectedTeam.id, createForm);
      setCreateModalOpen(false);
      await loadOperators();
    } catch (err) {
      console.error('[RopOperators] Failed to create operator:', err);
      alert(err?.message || t('rop.errors.createFailed', 'Failed to create operator'));
    } finally {
      setCreating(false);
    }
  };

  // ---- Assign Course ----

  const openAssignModal = (operator) => {
    setAssignTarget(operator);
    setSelectedTrainings([]);
    setAssignDeadline('');
    setAssignPriority('normal');
    setAssignModalOpen(true);
  };

  const toggleTrainingSelection = (typeId) => {
    setSelectedTrainings(prev =>
      prev.includes(typeId)
        ? prev.filter(id => id !== typeId)
        : [...prev, typeId]
    );
  };

  const handleAssignCourse = async () => {
    if (selectedTrainings.length === 0) {
      alert(t('rop.errors.selectTraining', 'Please select at least one training'));
      return;
    }
    setAssigning(true);
    try {
      await assignRopTraining(selectedTeam.id, {
        operator_id: assignTarget.id,
        training_type_ids: selectedTrainings.map(id => Number(id)),
        deadline: assignDeadline || null,
        priority: assignPriority
      });
      setAssignModalOpen(false);
      await loadOperators();
    } catch (err) {
      console.error('[RopOperators] Failed to assign training:', err);
      alert(err?.message || t('rop.errors.assignFailed', 'Failed to assign training'));
    } finally {
      setAssigning(false);
    }
  };

  // ---- Block/Activate ----

  const handleToggleStatus = async (operator) => {
    try {
      await updateRopOperator(selectedTeam.id, operator.id, { is_active: !operator.is_active });
      await loadOperators();
    } catch (err) {
      console.error('[RopOperators] Failed to toggle operator status:', err);
      setError(err?.message || t('rop.errors.updateFailed', 'Failed to update operator'));
    }
  };

  // ---- No team selected ----

  if (!selectedTeam) {
    return (
      <div className="rop-operators-container">
        <style>{styles}</style>
        <div className="rop-table-card">
          <div className="rop-empty-state">
            <div className="rop-empty-icon">
              <IconifyIcon icon="mdi:account-group-outline" width={36} color="#BEFF1D" />
            </div>
            <div className="rop-empty-title">{t('rop.selectTeamFirst', 'Select a Team')}</div>
            <div className="rop-empty-desc">{t('rop.selectTeamDesc', 'Choose a team from the selector above to manage its operators.')}</div>
          </div>
        </div>
      </div>
    );
  }

  // ---- Render ----

  return (
    <div className="rop-operators-container">
      <style>{styles}</style>

      {/* Error banner */}
      {error && (
        <div className="rop-error-banner">
          <IconifyIcon icon="mdi:alert-circle-outline" width={18} />
          {error}
          <button onClick={() => setError(null)}>
            <IconifyIcon icon="mdi:close" width={16} />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="rop-operators-header">
        <div className="rop-operators-title">
          <IconifyIcon icon="mdi:account-group" width={28} color="#BEFF1D" />
          {t('rop.operators', 'Operators')}
        </div>
        <div className="rop-header-actions">
          <button
            className="rop-btn rop-btn-secondary"
            onClick={handleExportCSV}
            disabled={exporting || operators.length === 0}
          >
            {exporting ? (
              <IconifyIcon icon="mdi:loading" width={16} className="rop-spinner" />
            ) : (
              <IconifyIcon icon="mdi:file-export-outline" width={16} />
            )}
            {t('rop.exportCSV', 'Export CSV')}
          </button>
          <button className="rop-btn rop-btn-primary" onClick={openCreateModal}>
            <IconifyIcon icon="mdi:plus" width={16} />
            {t('rop.createOperator', 'Create Operator')}
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="rop-filter-bar">
        <select
          className="rop-filter-select"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
        >
          <option value="all">{t('rop.filter.allStatuses', 'All Statuses')}</option>
          <option value="norma">{t('rop.status.norma', 'Norma')}</option>
          <option value="snizhen">{t('rop.status.snizhen', 'Snizhen')}</option>
          <option value="kritichny">{t('rop.status.kritichny', 'Kritichny')}</option>
          <option value="no_data">{t('rop.status.noData', 'No Data')}</option>
        </select>

        <select
          className="rop-filter-select"
          value={coeffFilter}
          onChange={e => setCoeffFilter(e.target.value)}
        >
          <option value="all">{t('rop.filter.allCoeff', 'All Coefficients')}</option>
          <option value="60+">60+</option>
          <option value="40-59">40 - 59</option>
          <option value="<40">&lt; 40</option>
        </select>

        <input
          type="text"
          className="rop-filter-input"
          placeholder={t('rop.filter.search', 'Search by name, login, email...')}
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
        />
      </div>

      {/* Table count */}
      {!loading && (
        <div className="rop-table-count">
          {t('rop.showingCount', 'Showing {{count}} of {{total}} operators', {
            count: filteredAndSorted.length,
            total: operators.length
          })}
        </div>
      )}

      {/* Table */}
      <div className="rop-table-card">
        {loading ? (
          <div className="rop-loading">
            <IconifyIcon icon="mdi:loading" width={20} className="rop-spinner" />
            {t('rop.loading', 'Loading operators...')}
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div className="rop-empty-state">
            <div className="rop-empty-icon">
              <IconifyIcon icon="mdi:account-search-outline" width={36} color="#BEFF1D" />
            </div>
            <div className="rop-empty-title">
              {operators.length === 0
                ? t('rop.noOperators', 'No Operators Yet')
                : t('rop.noResults', 'No Results')}
            </div>
            <div className="rop-empty-desc">
              {operators.length === 0
                ? t('rop.noOperatorsDesc', 'Create your first operator to get started.')
                : t('rop.noResultsDesc', 'Try adjusting your filters or search query.')}
            </div>
          </div>
        ) : (
          <div className="rop-table-wrapper">
            <table className="rop-table">
              <thead>
                <tr>
                  <th
                    className={sortField === 'name' ? 'active-sort' : ''}
                    onClick={() => handleSort('name')}
                  >
                    {t('rop.col.name', 'Name')}
                    {renderSortIcon('name')}
                  </th>
                  <th
                    className={sortField === 'coefficient' ? 'active-sort' : ''}
                    onClick={() => handleSort('coefficient')}
                  >
                    {t('rop.col.coefficient', 'Coefficient')}
                    {renderSortIcon('coefficient')}
                  </th>
                  <th
                    className={sortField === 'status' ? 'active-sort' : ''}
                    onClick={() => handleSort('status')}
                  >
                    {t('rop.col.status', 'Status')}
                    {renderSortIcon('status')}
                  </th>
                  <th>{t('rop.col.courses', 'Courses')}</th>
                  <th
                    className={sortField === 'progress' ? 'active-sort' : ''}
                    onClick={() => handleSort('progress')}
                  >
                    {t('rop.col.progress', 'Progress')}
                    {renderSortIcon('progress')}
                  </th>
                  <th
                    className={sortField === 'last_training' ? 'active-sort' : ''}
                    onClick={() => handleSort('last_training')}
                  >
                    {t('rop.col.lastTraining', 'Last Training')}
                    {renderSortIcon('last_training')}
                  </th>
                  <th
                    className={sortField === 'salary_impact' ? 'active-sort' : ''}
                    onClick={() => handleSort('salary_impact')}
                  >
                    {t('rop.col.salaryImpact', 'Salary Impact')}
                    {renderSortIcon('salary_impact')}
                  </th>
                  <th>{t('rop.col.actions', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSorted.map(op => {
                  const status = op.status || deriveStatus(op.avg_score);
                  const score = op.avg_score ?? op.coefficient;
                  const salary = formatSalaryImpact(op.salary_impact);
                  const completed = op.completed_trainings ?? 0;
                  const total = op.total_trainings ?? 0;
                  const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;
                  const courses = op.courses || op.assigned_trainings || [];
                  const trend = op.trend ?? 0;

                  return (
                    <tr key={op.id}>
                      {/* Name */}
                      <td>
                        <div className="rop-operator-name-cell">
                          <div className="rop-operator-avatar">
                            {getInitials(op.name, op.last_name)}
                          </div>
                          <div className="rop-operator-info">
                            <div className="rop-operator-fullname">
                              {op.name}{op.last_name ? ` ${op.last_name}` : ''}
                            </div>
                            <div className="rop-operator-role">
                              {op.role || t('rop.role.operator', 'Operator')}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Coefficient */}
                      <td>
                        <div className="rop-coeff-cell">
                          <span
                            className="rop-coeff-score"
                            style={{ color: getCoeffColor(score) }}
                          >
                            {score != null ? score : '---'}
                          </span>
                          {score != null && (
                            <span
                              className={
                                trend > 0
                                  ? 'rop-coeff-trend-up'
                                  : trend < 0
                                  ? 'rop-coeff-trend-down'
                                  : 'rop-coeff-trend-flat'
                              }
                            >
                              <IconifyIcon
                                icon={
                                  trend > 0
                                    ? 'mdi:trending-up'
                                    : trend < 0
                                    ? 'mdi:trending-down'
                                    : 'mdi:trending-neutral'
                                }
                                width={18}
                              />
                            </span>
                          )}
                          <div className="rop-progress-bar">
                            <div
                              className="rop-progress-fill"
                              style={{
                                width: `${Math.min(score ?? 0, 100)}%`,
                                background: getCoeffColor(score)
                              }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Status */}
                      <td>
                        <span className={`rop-status-badge rop-status-${status}`}>
                          {getStatusLabel(status, t)}
                        </span>
                      </td>

                      {/* Courses */}
                      <td>
                        {courses.length > 0 ? (
                          <div className="rop-courses-tags">
                            {courses.length <= 2 ? (
                              courses.map((c, i) => (
                                <span key={i} className="rop-course-tag">
                                  {c.name || c.title || c}
                                </span>
                              ))
                            ) : (
                              <>
                                <span className="rop-course-tag">
                                  {courses[0].name || courses[0].title || courses[0]}
                                </span>
                                <span className="rop-course-count">
                                  +{courses.length - 1}
                                </span>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="rop-course-count">---</span>
                        )}
                      </td>

                      {/* Progress */}
                      <td>
                        <span className="rop-progress-fraction">
                          {completed}/{total}
                        </span>
                        {total > 0 && (
                          <div className="rop-progress-bar" style={{ marginTop: 4 }}>
                            <div
                              className="rop-progress-fill"
                              style={{
                                width: `${progressPct}%`,
                                background: progressPct === 100 ? '#22c55e' : '#BEFF1D'
                              }}
                            />
                          </div>
                        )}
                      </td>

                      {/* Last Training */}
                      <td>
                        <span className="rop-last-training-date">
                          {formatDate(op.last_training_at)}
                        </span>
                      </td>

                      {/* Salary Impact */}
                      <td>
                        <span className={`rop-salary-impact ${salary.cls}`}>
                          {salary.text}
                        </span>
                      </td>

                      {/* Actions */}
                      <td>
                        <div className="rop-actions-cell">
                          <button
                            className="rop-btn rop-btn-secondary rop-btn-sm"
                            onClick={() => openAssignModal(op)}
                            title={t('rop.assignCourse', 'Assign Course')}
                          >
                            <IconifyIcon icon="mdi:book-plus-outline" width={14} />
                            {t('rop.assign', 'Assign')}
                          </button>
                          <button
                            className={`rop-btn rop-btn-sm ${op.is_active ? 'rop-btn-danger' : 'rop-btn-primary'}`}
                            onClick={() => handleToggleStatus(op)}
                            title={op.is_active
                              ? t('rop.block', 'Block')
                              : t('rop.activate', 'Activate')}
                          >
                            <IconifyIcon
                              icon={op.is_active ? 'mdi:account-cancel-outline' : 'mdi:account-check-outline'}
                              width={14}
                            />
                            {op.is_active
                              ? t('rop.block', 'Block')
                              : t('rop.activate', 'Activate')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Operator Modal */}
      {createModalOpen && (
        <div className="rop-modal-overlay" onClick={() => setCreateModalOpen(false)}>
          <div className="rop-modal-content" onClick={e => e.stopPropagation()}>
            <div className="rop-modal-header">
              <div className="rop-modal-title">
                <IconifyIcon icon="mdi:account-plus" width={22} color="#BEFF1D" />
                {t('rop.createOperator', 'Create Operator')}
              </div>
              <button className="rop-modal-close" onClick={() => setCreateModalOpen(false)}>
                <IconifyIcon icon="mdi:close" width={18} />
              </button>
            </div>

            <div className="rop-form-row">
              <div className="rop-form-group">
                <label className="rop-form-label">{t('rop.form.name', 'Name')} *</label>
                <input
                  type="text"
                  className="rop-form-input"
                  placeholder={t('rop.form.namePlaceholder', 'First name')}
                  value={createForm.name}
                  onChange={e => handleCreateFormChange('name', e.target.value)}
                />
              </div>
              <div className="rop-form-group">
                <label className="rop-form-label">{t('rop.form.lastName', 'Last Name')} *</label>
                <input
                  type="text"
                  className="rop-form-input"
                  placeholder={t('rop.form.lastNamePlaceholder', 'Last name')}
                  value={createForm.last_name}
                  onChange={e => handleCreateFormChange('last_name', e.target.value)}
                />
              </div>
            </div>

            <div className="rop-form-group">
              <label className="rop-form-label">{t('rop.form.login', 'Login')}</label>
              <div className="rop-input-with-btn">
                <input
                  type="text"
                  className="rop-form-input"
                  value={createForm.login}
                  onChange={e => handleCreateFormChange('login', e.target.value)}
                />
                <button
                  className="rop-btn rop-btn-secondary rop-btn-sm"
                  onClick={() => handleCreateFormChange('login', generateLogin())}
                  type="button"
                >
                  <IconifyIcon icon="mdi:refresh" width={14} />
                </button>
              </div>
            </div>

            <div className="rop-form-group">
              <label className="rop-form-label">{t('rop.form.password', 'Password')}</label>
              <div className="rop-input-with-btn">
                <input
                  type="text"
                  className="rop-form-input"
                  value={createForm.password}
                  onChange={e => handleCreateFormChange('password', e.target.value)}
                />
                <button
                  className="rop-btn rop-btn-secondary rop-btn-sm"
                  onClick={() => handleCreateFormChange('password', generatePassword())}
                  type="button"
                >
                  <IconifyIcon icon="mdi:refresh" width={14} />
                </button>
              </div>
            </div>

            <div className="rop-form-row">
              <div className="rop-form-group">
                <label className="rop-form-label">{t('rop.form.email', 'Email')}</label>
                <input
                  type="email"
                  className="rop-form-input"
                  placeholder="email@example.com"
                  value={createForm.email}
                  onChange={e => handleCreateFormChange('email', e.target.value)}
                />
              </div>
              <div className="rop-form-group">
                <label className="rop-form-label">{t('rop.form.phone', 'Phone')}</label>
                <input
                  type="tel"
                  className="rop-form-input"
                  placeholder="+998 90 123 45 67"
                  value={createForm.phone}
                  onChange={e => handleCreateFormChange('phone', e.target.value)}
                />
              </div>
            </div>

            <div className="rop-modal-footer">
              <button
                className="rop-btn rop-btn-secondary"
                onClick={() => setCreateModalOpen(false)}
                disabled={creating}
              >
                {t('rop.cancel', 'Cancel')}
              </button>
              <button
                className="rop-btn rop-btn-primary"
                onClick={handleCreateOperator}
                disabled={creating}
              >
                {creating ? (
                  <IconifyIcon icon="mdi:loading" width={16} className="rop-spinner" />
                ) : (
                  <IconifyIcon icon="mdi:check" width={16} />
                )}
                {creating
                  ? t('rop.creating', 'Creating...')
                  : t('rop.create', 'Create')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Course Modal */}
      {assignModalOpen && assignTarget && (
        <div className="rop-modal-overlay" onClick={() => setAssignModalOpen(false)}>
          <div className="rop-modal-content" onClick={e => e.stopPropagation()}>
            <div className="rop-modal-header">
              <div className="rop-modal-title">
                <IconifyIcon icon="mdi:book-plus" width={22} color="#BEFF1D" />
                {t('rop.assignCourse', 'Assign Course')}
              </div>
              <button className="rop-modal-close" onClick={() => setAssignModalOpen(false)}>
                <IconifyIcon icon="mdi:close" width={18} />
              </button>
            </div>

            {/* Operator info card */}
            <div className="rop-assign-operator-info">
              <div className="rop-assign-avatar">
                {getInitials(assignTarget.name, assignTarget.last_name)}
              </div>
              <div>
                <div className="rop-assign-name">
                  {assignTarget.name}{assignTarget.last_name ? ` ${assignTarget.last_name}` : ''}
                </div>
                <div className="rop-assign-meta">
                  {assignTarget.role || t('rop.role.operator', 'Operator')}
                  {assignTarget.avg_score != null && ` \u00B7 ${t('rop.coefficient', 'Coefficient')}: ${assignTarget.avg_score}`}
                </div>
              </div>
            </div>

            {/* Training type checkboxes */}
            <div className="rop-form-group">
              <label className="rop-form-label">
                {t('rop.form.selectTrainings', 'Select Trainings')} *
              </label>
              <div className="rop-checkbox-list">
                {trainingTypes.length === 0 ? (
                  <div style={{ color: '#787B84', fontSize: 13, padding: '10px 0' }}>
                    {t('rop.noTrainingTypes', 'No training types available')}
                  </div>
                ) : (
                  trainingTypes.map(tt => {
                    const isChecked = selectedTrainings.includes(tt.id);
                    return (
                      <div
                        key={tt.id}
                        className={`rop-checkbox-item ${isChecked ? 'checked' : ''}`}
                        onClick={() => toggleTrainingSelection(tt.id)}
                      >
                        <div className={`rop-checkbox ${isChecked ? 'checked' : ''}`}>
                          {isChecked && (
                            <IconifyIcon icon="mdi:check" width={14} color="#1a1f2c" />
                          )}
                        </div>
                        <span className="rop-checkbox-label">
                          {tt.name || tt.title}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Deadline */}
            <div className="rop-form-group">
              <label className="rop-form-label">{t('rop.form.deadline', 'Deadline')}</label>
              <input
                type="date"
                className="rop-form-input"
                value={assignDeadline}
                onChange={e => setAssignDeadline(e.target.value)}
              />
            </div>

            {/* Priority */}
            <div className="rop-form-group">
              <label className="rop-form-label">{t('rop.form.priority', 'Priority')}</label>
              <div className="rop-priority-selector">
                {['low', 'normal', 'high'].map(p => (
                  <div
                    key={p}
                    className={`rop-priority-option ${assignPriority === p ? 'selected' : ''}`}
                    onClick={() => setAssignPriority(p)}
                  >
                    {t(`rop.priority.${p}`, p.charAt(0).toUpperCase() + p.slice(1))}
                  </div>
                ))}
              </div>
            </div>

            <div className="rop-modal-footer">
              <button
                className="rop-btn rop-btn-secondary"
                onClick={() => setAssignModalOpen(false)}
                disabled={assigning}
              >
                {t('rop.cancel', 'Cancel')}
              </button>
              <button
                className="rop-btn rop-btn-primary"
                onClick={handleAssignCourse}
                disabled={assigning || selectedTrainings.length === 0}
              >
                {assigning ? (
                  <IconifyIcon icon="mdi:loading" width={16} className="rop-spinner" />
                ) : (
                  <IconifyIcon icon="mdi:check" width={16} />
                )}
                {assigning
                  ? t('rop.assigning', 'Assigning...')
                  : t('rop.assignSelected', 'Assign Selected')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
