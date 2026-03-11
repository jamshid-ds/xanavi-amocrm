import { useState, useEffect, useCallback, useMemo } from 'react';
import httpClient from '@/helpers/httpClient';

const useUserManagement = () => {
  const [allUsers, setAllUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [filters, setFilters] = useState({
    role: null,
    status: null,
    search: '',
  });

  // Sort
  const [sort, setSort] = useState({ field: 'name', dir: 'asc' });

  // ---------- Fetch ----------
  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (filters.role) params.role = filters.role;
      if (filters.status) params.status = filters.status;
      if (filters.search) params.search = filters.search;

      const res = await httpClient.get('/operators/list', { params });
      const data = Array.isArray(res) ? res : (res?.data || []);
      // Normalize: ensure role defaults to 'operator' (for pre-migration data)
      setAllUsers(data.map(u => ({ ...u, role: u.role || 'operator' })));
    } catch (err) {
      console.error('Failed to fetch users:', err);
    } finally {
      setLoading(false);
    }
  }, [filters.role, filters.status, filters.search]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // ---------- Stats — computed from allUsers (always accurate) ----------
  const stats = useMemo(() => {
    const total = allUsers.length;
    const active = allUsers.filter(u => u.is_active).length;
    const managers = allUsers.filter(u => u.role === 'admin' || u.role === 'rop').length;
    const blocked = total - active;
    return { total, active, managers, blocked };
  }, [allUsers]);

  // ---------- Sorted users ----------
  const users = useMemo(() => {
    const sorted = [...allUsers];
    sorted.sort((a, b) => {
      const aVal = String(a[sort.field] || '').toLowerCase();
      const bVal = String(b[sort.field] || '').toLowerCase();
      const cmp = aVal.localeCompare(bVal, 'ru');
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [allUsers, sort]);

  // ---------- Role counts ----------
  const roleCounts = useMemo(() => {
    const counts = { all: allUsers.length, admin: 0, rop: 0, operator: 0 };
    allUsers.forEach(u => {
      if (counts[u.role] !== undefined) counts[u.role]++;
    });
    return counts;
  }, [allUsers]);

  // ---------- CRUD ----------
  const addUser = useCallback(async (formData) => {
    await httpClient.post('/operators', formData);
    await fetchUsers();
  }, [fetchUsers]);

  const updateUser = useCallback(async (id, formData) => {
    await httpClient.patch(`/operators/${id}`, formData);
    await fetchUsers();
  }, [fetchUsers]);

  const deleteUser = useCallback(async (id) => {
    await httpClient.delete(`/operators/${id}`);
    await fetchUsers();
  }, [fetchUsers]);

  const toggleStatus = useCallback(async (id) => {
    await httpClient.patch(`/operators/${id}/toggle-status`);
    await fetchUsers();
  }, [fetchUsers]);

  // ---------- Filter / Sort ----------
  const setFilter = useCallback((key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters({ role: null, status: null, search: '' });
  }, []);

  const toggleSort = useCallback((field) => {
    setSort(prev => ({
      field,
      dir: prev.field === field && prev.dir === 'asc' ? 'desc' : 'asc',
    }));
  }, []);

  return {
    users, stats, roleCounts, filters, sort,
    addUser, updateUser, deleteUser, toggleStatus,
    setFilter, resetFilters, toggleSort, loading,
  };
};

export default useUserManagement;
