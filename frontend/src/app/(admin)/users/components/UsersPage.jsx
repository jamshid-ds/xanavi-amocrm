import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, UserPlus } from 'lucide-react';
import useUserManagement from '../hooks/useUserManagement';
import StatsCards from './StatsCards';
import FilterBar from './FilterBar';
import UserTable from './UserTable';
import UserModal from './UserModal';
import DeleteModal from './DeleteModal';
import RoleHierarchyModal from './RoleHierarchyModal';

const UsersPage = () => {
  const { t } = useTranslation();
  const {
    users, stats, roleCounts, filters, sort,
    addUser, updateUser, deleteUser, toggleStatus,
    setFilter, resetFilters, toggleSort, loading,
  } = useUserManagement();

  // Modal state
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingUser, setDeletingUser] = useState(null);
  const [hierarchyOpen, setHierarchyOpen] = useState(false);

  const handleAdd = useCallback(() => {
    setEditingUser(null);
    setUserModalOpen(true);
  }, []);

  const handleEdit = useCallback((user) => {
    setEditingUser(user);
    setUserModalOpen(true);
  }, []);

  const handleDelete = useCallback((user) => {
    setDeletingUser(user);
    setDeleteModalOpen(true);
  }, []);

  const handleSaveUser = useCallback((formData) => {
    if (editingUser) {
      updateUser(editingUser.id, formData);
    } else {
      addUser(formData);
    }
    setUserModalOpen(false);
    setEditingUser(null);
  }, [editingUser, updateUser, addUser]);

  const handleConfirmDelete = useCallback(() => {
    if (deletingUser) {
      deleteUser(deletingUser.id);
    }
    setDeleteModalOpen(false);
    setDeletingUser(null);
  }, [deletingUser, deleteUser]);

  return (
    <div className="rau-page">
      {/* Header */}
      <div className="rau-header">
        <h1 className="rau-header__title">{t('users.pageTitle')}</h1>
        <p className="rau-header__subtitle">{t('users.pageSubtitle')}</p>
        <div className="rau-header__actions">
          <button className="rau-btn rau-btn--outline" onClick={() => setHierarchyOpen(true)}>
            <BarChart3 size={16} />
            <span>{t('users.roleHierarchy')}</span>
          </button>
          <button className="rau-btn rau-btn--primary" onClick={handleAdd}>
            <UserPlus size={16} />
            <span>{t('users.addUser')}</span>
          </button>
        </div>
      </div>

      {/* Stats */}
      <StatsCards stats={stats} />

      {/* Filters */}
      <FilterBar
        filters={filters}
        roleCounts={roleCounts}
        onFilterChange={setFilter}
        onReset={resetFilters}
        onSort={() => toggleSort('name')}
      />

      {/* Table */}
      <UserTable
        users={users}
        sort={sort}
        onSort={toggleSort}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onToggleStatus={toggleStatus}
        loading={loading}
      />

      {/* Footer */}
      {users.length > 0 && (
        <div className="rau-table-footer">
          {t('users.showingUsers')} {users.length} из {stats.total}
        </div>
      )}

      {/* Modals */}
      <UserModal
        isOpen={userModalOpen}
        user={editingUser}
        onClose={() => { setUserModalOpen(false); setEditingUser(null); }}
        onSave={handleSaveUser}
      />
      <DeleteModal
        isOpen={deleteModalOpen}
        user={deletingUser}
        onClose={() => { setDeleteModalOpen(false); setDeletingUser(null); }}
        onConfirm={handleConfirmDelete}
      />
      <RoleHierarchyModal
        isOpen={hierarchyOpen}
        onClose={() => setHierarchyOpen(false)}
      />
    </div>
  );
};

export default UsersPage;
