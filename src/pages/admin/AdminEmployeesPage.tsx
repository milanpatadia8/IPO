import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Shield,
  Plus,
  Edit2,
  Trash2,
  Search,
  CheckCircle2,
  AlertCircle,
  Lock,
  UserCheck,
  UserX,
  X,
  Save,
  RotateCcw,
  Crown,
} from 'lucide-react';
import { AdminUser } from '../../types/ipo';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { BOOTSTRAP_ADMIN_EMAIL } from '../../lib/firebase';
import {
  RBAC_MODULES,
  RBAC_ACTIONS,
  RBAC_MODULE_META,
  RBAC_ACTION_META,
  RBACRoleDefinition,
  RBACPermissionsMatrix,
  EmployeeAccount,
  EmployeeStatus,
  SUPER_ADMIN_ROLE_ID,
  createEmptyPermissionsMatrix,
  sanitizePermissionsMatrix,
  countRolePermissions,
  toEmployeeKey,
} from '../../lib/rbac';

interface AdminEmployeesPageProps {
  adminUser: AdminUser;
}

export const AdminEmployeesPage: React.FC<AdminEmployeesPageProps> = ({ adminUser }) => {
  const { isSuperAdmin, can, profile } = useAuth();
  const [subTab, setSubTab] = useState<'employees' | 'roles'>('employees');

  const [roles, setRoles] = useState<RBACRoleDefinition[]>([]);
  const [employees, setEmployees] = useState<EmployeeAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Employee Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | EmployeeStatus>('all');

  // Add / Edit Employee Modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeAccount | null>(null);
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empDept, setEmpDept] = useState('');
  const [empRoleId, setEmpRoleId] = useState('viewer');
  const [empStatus, setEmpStatus] = useState<EmployeeStatus>('active');
  const [empNotes, setEmpNotes] = useState('');
  const [empSaving, setEmpSaving] = useState(false);
  const [empFormError, setEmpFormError] = useState('');
  const [confirmDeleteEmpId, setConfirmDeleteEmpId] = useState<string | null>(null);
  const [busyEmpId, setBusyEmpId] = useState<string | null>(null);

  // Role Matrix Selection & Editing
  const [selectedRoleId, setSelectedRoleId] = useState<string>('admin');
  const [roleDraftName, setRoleDraftName] = useState('');
  const [roleDraftDesc, setRoleDraftDesc] = useState('');
  const [roleDraftPerms, setRoleDraftPerms] = useState<RBACPermissionsMatrix>(
    createEmptyPermissionsMatrix()
  );
  const [roleDirty, setRoleDirty] = useState(false);
  const [roleSaving, setRoleSaving] = useState(false);
  const [confirmDeleteRoleId, setConfirmDeleteRoleId] = useState<string | null>(null);

  // Create Custom Role Modal
  const [createRoleOpen, setCreateRoleOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRolePerms, setNewRolePerms] = useState<RBACPermissionsMatrix>(
    createEmptyPermissionsMatrix()
  );
  const [createRoleError, setCreateRoleError] = useState('');
  const [creatingRole, setCreatingRole] = useState(false);

  const canCreateEmp = can('employees', 'create') || can('employees', 'manage');
  const canEditEmp = can('employees', 'edit') || can('employees', 'manage');
  const canDeleteEmp = can('employees', 'delete') || can('employees', 'manage');
  const selfKey = toEmployeeKey(profile?.email || adminUser.email || '');

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [rolesList, empList] = await Promise.all([
        api.adminGetRBACRoles(),
        api.adminGetEmployees(),
      ]);
      setRoles(rolesList);
      setEmployees(empList);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to load employees and RBAC roles.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const rolesById = useMemo(() => {
    const map = new Map<string, RBACRoleDefinition>();
    roles.forEach((r) => map.set(r.id, r));
    return map;
  }, [roles]);

  const employeeCountsByRole = useMemo(() => {
    const counts: Record<string, number> = {};
    employees.forEach((e) => {
      counts[e.role_id] = (counts[e.role_id] || 0) + 1;
    });
    return counts;
  }, [employees]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) || roles[0] || null,
    [roles, selectedRoleId]
  );

  useEffect(() => {
    if (selectedRole) {
      setRoleDraftName(selectedRole.name);
      setRoleDraftDesc(selectedRole.description || '');
      setRoleDraftPerms(sanitizePermissionsMatrix(selectedRole.permissions));
      setRoleDirty(false);
    }
  }, [selectedRole]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (roleFilter !== 'all' && emp.role_id !== roleFilter) return false;
      if (statusFilter !== 'all' && emp.status !== statusFilter) return false;
      if (q) {
        const roleName = (rolesById.get(emp.role_id)?.name || emp.role_id).toLowerCase();
        const hit =
          emp.full_name.toLowerCase().includes(q) ||
          emp.email.toLowerCase().includes(q) ||
          (emp.department || '').toLowerCase().includes(q) ||
          roleName.includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [employees, roleFilter, statusFilter, searchQuery, rolesById]);

  const assignableRoles = useMemo(
    () =>
      roles.filter(
        (r) => isSuperAdmin || (r.id !== SUPER_ADMIN_ROLE_ID && r.is_super_admin !== true)
      ),
    [roles, isSuperAdmin]
  );

  // --- Employee CRUD Handlers ---
  const openCreateEmployeeModal = () => {
    setEditingEmp(null);
    setEmpName('');
    setEmpEmail('');
    setEmpDept('');
    setEmpRoleId('viewer');
    setEmpStatus('active');
    setEmpNotes('');
    setEmpFormError('');
    setEmpModalOpen(true);
  };

  const openAssignSuperAdminModal = () => {
    if (!isSuperAdmin) return;
    setEditingEmp(null);
    setEmpName('');
    setEmpEmail('');
    setEmpDept('Executive Governance');
    setEmpRoleId(SUPER_ADMIN_ROLE_ID);
    setEmpStatus('active');
    setEmpNotes('Assigned Super Admin privileges');
    setEmpFormError('');
    setEmpModalOpen(true);
  };

  const openEditEmployeeModal = (emp: EmployeeAccount) => {
    setEditingEmp(emp);
    setEmpName(emp.full_name);
    setEmpEmail(emp.email);
    setEmpDept(emp.department || '');
    setEmpRoleId(emp.role_id);
    setEmpStatus(emp.status);
    setEmpNotes(emp.notes || '');
    setEmpFormError('');
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmpFormError('');
    if (empName.trim().length < 2) {
      setEmpFormError('Employee full name must be at least 2 characters.');
      return;
    }
    if (!editingEmp && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empEmail.trim().toLowerCase())) {
      setEmpFormError('Please enter a valid work email address.');
      return;
    }

    setEmpSaving(true);
    try {
      if (editingEmp) {
        await api.adminUpdateEmployee(
          editingEmp.id,
          {
            full_name: empName.trim(),
            department: empDept.trim(),
            role_id: empRoleId,
            status: empStatus,
            notes: empNotes.trim(),
          },
          adminUser
        );
        showToast('success', `Updated employee profile and role for ${empName.trim()}.`);
      } else {
        await api.adminCreateEmployee(
          {
            email: empEmail.trim().toLowerCase(),
            full_name: empName.trim(),
            department: empDept.trim(),
            role_id: empRoleId,
            status: empStatus,
            notes: empNotes.trim(),
          },
          adminUser
        );
        showToast('success', `Added employee ${empName.trim()} (${empEmail.trim().toLowerCase()}).`);
      }
      setEmpModalOpen(false);
      await loadData();
    } catch (err) {
      setEmpFormError(err instanceof Error ? err.message : 'Unable to save employee.');
    } finally {
      setEmpSaving(false);
    }
  };

  const handleToggleEmployeeStatus = async (emp: EmployeeAccount) => {
    const nextStatus: EmployeeStatus = emp.status === 'active' ? 'inactive' : 'active';
    setBusyEmpId(emp.id);
    try {
      await api.adminUpdateEmployee(
        emp.id,
        {
          full_name: emp.full_name,
          department: emp.department || '',
          role_id: emp.role_id,
          status: nextStatus,
          notes: emp.notes || '',
        },
        adminUser
      );
      showToast(
        'success',
        `${emp.full_name} has been ${nextStatus === 'active' ? 'reactivated' : 'deactivated'}.`
      );
      await loadData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to change status.');
    } finally {
      setBusyEmpId(null);
    }
  };

  const handleToggleSuperAdminRole = async (emp: EmployeeAccount, promoteToSuper: boolean) => {
    if (!isSuperAdmin) return;
    const nextRoleId = promoteToSuper ? SUPER_ADMIN_ROLE_ID : 'admin';
    setBusyEmpId(emp.id);
    try {
      await api.adminUpdateEmployee(
        emp.id,
        {
          full_name: emp.full_name,
          department: emp.department || '',
          role_id: nextRoleId,
          status: emp.status,
          notes: emp.notes || '',
        },
        adminUser
      );
      showToast(
        'success',
        promoteToSuper
          ? `${emp.full_name} has been assigned Super Admin privileges.`
          : `Revoked Super Admin privileges from ${emp.full_name} (reassigned to Admin).`
      );
      await loadData();
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Unable to update Super Admin privileges.'
      );
    } finally {
      setBusyEmpId(null);
    }
  };

  const handleDeleteEmployee = async (emp: EmployeeAccount) => {
    setBusyEmpId(emp.id);
    try {
      await api.adminDeleteEmployee(emp.id, adminUser);
      setConfirmDeleteEmpId(null);
      showToast('success', `Removed employee account for ${emp.full_name}.`);
      await loadData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to remove employee.');
    } finally {
      setBusyEmpId(null);
    }
  };

  // --- Role Permissions Matrix Handlers ---
  const toggleDraftCell = (mod: (typeof RBAC_MODULES)[number], act: (typeof RBAC_ACTIONS)[number]) => {
    if (!isSuperAdmin || !selectedRole || selectedRole.id === SUPER_ADMIN_ROLE_ID) return;
    setRoleDraftPerms((prev) => {
      const next = sanitizePermissionsMatrix(prev);
      const nextVal = !next[mod][act];
      next[mod][act] = nextVal;
      // Granting any write action automatically enables View for that module for intuitive UX
      if (nextVal && act !== 'view') {
        next[mod].view = true;
      }
      return next;
    });
    setRoleDirty(true);
  };

  const toggleDraftRow = (mod: (typeof RBAC_MODULES)[number], enableAll: boolean) => {
    if (!isSuperAdmin || !selectedRole || selectedRole.id === SUPER_ADMIN_ROLE_ID) return;
    setRoleDraftPerms((prev) => {
      const next = sanitizePermissionsMatrix(prev);
      for (const act of RBAC_ACTIONS) {
        next[mod][act] = enableAll;
      }
      return next;
    });
    setRoleDirty(true);
  };

  const handleSaveRolePermissions = async () => {
    if (!selectedRole || !isSuperAdmin || selectedRole.id === SUPER_ADMIN_ROLE_ID) return;
    setRoleSaving(true);
    try {
      await api.adminUpdateRBACRole(
        selectedRole.id,
        {
          name: roleDraftName.trim() || selectedRole.name,
          description: roleDraftDesc.trim(),
          permissions: roleDraftPerms,
        },
        adminUser
      );
      setRoleDirty(false);
      showToast(
        'success',
        `Saved permissions for "${roleDraftName.trim() || selectedRole.name}". All assigned employees inherit these permissions immediately.`
      );
      await loadData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save role permissions.');
    } finally {
      setRoleSaving(false);
    }
  };

  const handleDeleteCustomRole = async (role: RBACRoleDefinition) => {
    setRoleSaving(true);
    try {
      await api.adminDeleteRBACRole(role.id, adminUser);
      setConfirmDeleteRoleId(null);
      setSelectedRoleId('admin');
      showToast('success', `Deleted custom role "${role.name}".`);
      await loadData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete custom role.');
    } finally {
      setRoleSaving(false);
    }
  };

  // --- Create Custom Role Handlers ---
  const openCreateRoleModal = () => {
    setNewRoleName('');
    setNewRoleDesc('');
    setNewRolePerms(createEmptyPermissionsMatrix());
    setCreateRoleError('');
    setCreateRoleOpen(true);
  };

  const toggleNewRoleCell = (mod: (typeof RBAC_MODULES)[number], act: (typeof RBAC_ACTIONS)[number]) => {
    setNewRolePerms((prev) => {
      const next = sanitizePermissionsMatrix(prev);
      const nextVal = !next[mod][act];
      next[mod][act] = nextVal;
      if (nextVal && act !== 'view') {
        next[mod].view = true;
      }
      return next;
    });
  };

  const handleCreateCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateRoleError('');
    if (newRoleName.trim().length < 2) {
      setCreateRoleError('Role name must be at least 2 characters.');
      return;
    }
    setCreatingRole(true);
    try {
      const created = await api.adminCreateRBACRole(
        {
          name: newRoleName.trim(),
          description: newRoleDesc.trim(),
          permissions: newRolePerms,
        },
        adminUser
      );
      setCreateRoleOpen(false);
      await loadData();
      setSelectedRoleId(created.id);
      setSubTab('roles');
      showToast('success', `Created custom role "${created.name}". You can now assign it to employees.`);
    } catch (err) {
      setCreateRoleError(err instanceof Error ? err.message : 'Failed to create custom role.');
    } finally {
      setCreatingRole(false);
    }
  };

  const activeCount = employees.filter((e) => e.status === 'active').length;
  const inactiveCount = employees.filter((e) => e.status === 'inactive').length;
  const superAdminCount = employees.filter((e) => {
    const r = rolesById.get(e.role_id);
    return (
      e.status === 'active' &&
      (e.role_id === SUPER_ADMIN_ROLE_ID || r?.is_super_admin === true)
    );
  }).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-[#1C1917] tracking-tight">
            Employees &amp; Role-Based Access Control
          </h1>
          <p className="text-sm text-[#57534E] mt-0.5">
            Manage employee accounts, assign roles or Super Admins, create custom roles, and configure granular module permissions enforced on backend and Firestore rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isSuperAdmin && (
            <>
              <button
                type="button"
                onClick={openAssignSuperAdminModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#FDF6E9] border border-[#E6CA9B] hover:bg-[#FAECD3] text-[#9A5B13] rounded-lg transition-colors"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Assign Super Admin</span>
              </button>
              <button
                type="button"
                onClick={openCreateRoleModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#DFD6C7] hover:border-[#14532D] text-[#1C1917] rounded-lg transition-colors"
              >
                <Shield className="w-3.5 h-3.5 text-[#9A5B13]" />
                <span>Create Custom Role</span>
              </button>
            </>
          )}
          {canCreateEmp && (
            <button
              type="button"
              onClick={openCreateEmployeeModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add Employee</span>
            </button>
          )}
        </div>
      </div>

      {/* Notice Banner */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center gap-2.5 ${
            notice.type === 'success'
              ? 'bg-[#EEF6F0] border-[#C6E2CE] text-[#14532D]'
              : 'bg-red-50 border-red-200 text-[#B91C1C]'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-4">
          <div className="text-xs text-[#78716C] font-medium">Total Employees</div>
          <div className="text-2xl font-display font-bold text-[#1C1917] tabular-nums mt-1">
            {employees.length}
          </div>
        </div>
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-4">
          <div className="text-xs text-[#78716C] font-medium">Active Super Admins</div>
          <div className="text-2xl font-display font-bold text-[#9A5B13] tabular-nums mt-1">
            {superAdminCount}
          </div>
        </div>
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-4">
          <div className="text-xs text-[#78716C] font-medium">Active Staff</div>
          <div className="text-2xl font-display font-bold text-[#14532D] tabular-nums mt-1">
            {activeCount}
          </div>
        </div>
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-4">
          <div className="text-xs text-[#78716C] font-medium">Deactivated</div>
          <div className="text-2xl font-display font-bold text-[#78716C] tabular-nums mt-1">
            {inactiveCount}
          </div>
        </div>
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-4">
          <div className="text-xs text-[#78716C] font-medium">Configured Roles</div>
          <div className="text-2xl font-display font-bold text-[#1C1917] tabular-nums mt-1">
            {roles.length}
          </div>
        </div>
      </div>

      {/* Sub-tab Switcher */}
      <div className="flex items-center gap-1 p-1 bg-[#EFE9DD] border border-[#E6DFD3] rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setSubTab('employees')}
          className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors inline-flex items-center gap-1.5 ${
            subTab === 'employees'
              ? 'bg-[#14532D] text-white shadow-2xs'
              : 'text-[#57534E] hover:text-[#1C1917]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Employees ({employees.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('roles')}
          className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors inline-flex items-center gap-1.5 ${
            subTab === 'roles'
              ? 'bg-[#14532D] text-white shadow-2xs'
              : 'text-[#57534E] hover:text-[#1C1917]'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>Roles &amp; Permissions ({roles.length})</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: EMPLOYEES DIRECTORY                                        */}
      {/* ================================================================= */}
      {subTab === 'employees' && (
        <div className="bg-white border border-[#E6DFD3] rounded-xl overflow-hidden">
          {/* Toolbar & Filters */}
          <div className="p-4 border-b border-[#EFE9DE] bg-[#FAF8F4] flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, email, department..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-[#1C1917]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter by role"
                className="h-9 px-2.5 text-xs font-medium bg-white border border-[#DFD6C7] rounded-lg text-[#1C1917]"
              >
                <option value="all">All Roles</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | EmployeeStatus)}
                aria-label="Filter by status"
                className="h-9 px-2.5 text-xs font-medium bg-white border border-[#DFD6C7] rounded-lg text-[#1C1917]"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Deactivated</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-[#78716C]">Loading employee directory...</div>
          ) : filteredEmployees.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-[#1C1917]">No matching employees found</p>
              <p className="text-xs text-[#57534E]">
                Add an employee account or adjust your role and status filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF6EE] border-b border-[#E6DFD3] text-[#57534E] font-semibold">
                  <tr>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Assigned Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2ECE1]">
                  {filteredEmployees.map((emp) => {
                    const roleDef = rolesById.get(emp.role_id);
                    const isPrimary = emp.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
                    const isSelf = emp.id === selfKey;
                    const targetIsSuper =
                      emp.role_id === SUPER_ADMIN_ROLE_ID || roleDef?.is_super_admin === true;
                    const lockedForActor = isPrimary || isSelf || (targetIsSuper && !isSuperAdmin);

                    return (
                      <tr key={emp.id} className="hover:bg-[#FCFBF8] transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-[#1C1917]">
                              {emp.full_name}
                            </span>
                            {isPrimary && (
                              <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 bg-[#FDF6E9] border border-[#E6CA9B] text-[#9A5B13]">
                                Owner
                              </span>
                            )}
                            {isSelf && !isPrimary && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 bg-[#F5F5F4] border border-[#E7E5E4] text-[#57534E]">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#78716C] font-mono mt-0.5">{emp.email}</div>
                        </td>

                        <td className="py-3.5 px-4 text-[#57534E]">
                          {emp.department || '—'}
                        </td>

                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRoleId(emp.role_id);
                              setSubTab('roles');
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border transition-colors ${
                              targetIsSuper
                                ? 'bg-[#FDF6E9] border-[#E6CA9B] text-[#9A5B13]'
                                : 'bg-[#F8F5EF] border-[#DFD6C7] text-[#1C1917] hover:border-[#14532D]'
                            }`}
                            title="Inspect permissions for this role"
                          >
                            <span>{roleDef?.name || emp.role_id}</span>
                          </button>
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border ${
                              emp.status === 'active'
                                ? 'bg-[#EEF6F0] border-[#C6E2CE] text-[#14532D]'
                                : 'bg-red-50 border-red-200 text-[#B91C1C]'
                            }`}
                          >
                            {emp.status === 'active' ? 'Active' : 'Deactivated'}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {lockedForActor ? (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] text-[#78716C]"
                              title={
                                isPrimary
                                  ? 'Primary Super Admin is permanently protected'
                                  : isSelf
                                  ? 'Self-elevation protection: cannot modify own account'
                                  : 'Only Super Admin can modify Super Admin accounts'
                              }
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>{isSelf ? 'Self-protected' : 'Protected'}</span>
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  disabled={busyEmpId === emp.id}
                                  onClick={() => handleToggleSuperAdminRole(emp, !targetIsSuper)}
                                  title={
                                    targetIsSuper
                                      ? 'Revoke Super Admin and reassign to Admin'
                                      : 'Promote this employee to Super Admin'
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors ${
                                    targetIsSuper
                                      ? 'bg-white border-[#E6CA9B] text-[#9A5B13] hover:bg-[#FDF6E9]'
                                      : 'bg-[#FDF6E9] border-[#E6CA9B] text-[#9A5B13] hover:bg-[#FAECD3]'
                                  }`}
                                >
                                  <Crown className="w-3.5 h-3.5" />
                                  <span>{targetIsSuper ? 'Revoke Super' : 'Make Super Admin'}</span>
                                </button>
                              )}

                              {canEditEmp && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyEmpId === emp.id}
                                    onClick={() => openEditEmployeeModal(emp)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#DFD6C7] hover:border-[#14532D] text-[#1C1917] rounded-lg"
                                  >
                                    <Edit2 className="w-3.5 h-3.5 text-[#14532D]" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyEmpId === emp.id}
                                    onClick={() => handleToggleEmployeeStatus(emp)}
                                    title={emp.status === 'active' ? 'Deactivate employee' : 'Reactivate employee'}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg ${
                                      emp.status === 'active'
                                        ? 'bg-white border-[#E6CA9B] text-[#9A5B13] hover:bg-[#FDF6E9]'
                                        : 'bg-[#EEF6F0] border-[#C6E2CE] text-[#14532D] hover:bg-[#E2F1E6]'
                                    }`}
                                  >
                                    {emp.status === 'active' ? (
                                      <>
                                        <UserX className="w-3.5 h-3.5" />
                                        <span>Deactivate</span>
                                      </>
                                    ) : (
                                      <>
                                        <UserCheck className="w-3.5 h-3.5" />
                                        <span>Activate</span>
                                      </>
                                    )}
                                  </button>
                                </>
                              )}

                              {canDeleteEmp && (
                                confirmDeleteEmpId === emp.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={busyEmpId === emp.id}
                                      onClick={() => handleDeleteEmployee(emp)}
                                      className="px-2.5 py-1.5 text-xs font-semibold bg-[#B91C1C] text-white rounded-lg"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteEmpId(null)}
                                      className="px-2 py-1.5 text-xs text-[#57534E]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteEmpId(emp.id)}
                                    title="Remove employee"
                                    className="p-1.5 text-[#B91C1C] hover:bg-red-50 rounded-lg border border-transparent hover:border-red-200"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="px-4 py-3 bg-[#FAF8F4] border-t border-[#EFE9DE] text-[11px] text-[#57534E] flex flex-wrap items-center justify-between gap-2">
            <span>
              Security safeguards: Employees cannot elevate their own permissions. Only Super Admin can assign Super Admin privileges or edit website pages.
            </span>
            <span className="font-mono text-[#78716C]">
              All changes are recorded in Audit Logs
            </span>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: ROLES & GRANULAR PERMISSION MATRIX                         */}
      {/* ================================================================= */}
      {subTab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Rail: Role Selector */}
          <div className="lg:col-span-4 bg-white border border-[#E6DFD3] rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[#EFE9DE] bg-[#FAF8F4] flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                Roles ({roles.length})
              </span>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={openCreateRoleModal}
                  className="text-xs font-medium text-[#14532D] hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Custom Role</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-[#F2ECE1]">
              {roles.map((role) => {
                const active = selectedRole?.id === role.id;
                const empCount = employeeCountsByRole[role.id] || 0;
                const permCount = countRolePermissions(role.permissions);

                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setSelectedRoleId(role.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors flex items-start justify-between gap-3 ${
                      active
                        ? 'bg-[#EEF6F0] border-l-2 border-[#14532D]'
                        : 'hover:bg-[#FAF8F4]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#1C1917] truncate">
                          {role.name}
                        </span>
                        {!role.is_system && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 bg-[#FDF6E9] border border-[#E6CA9B] text-[#9A5B13]">
                            Custom
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#57534E] line-clamp-2 mt-0.5">
                        {role.description || 'Custom access profile'}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-0.5">
                      <div className="text-[11px] font-mono tabular-nums text-[#14532D] font-semibold">
                        {permCount}/56
                      </div>
                      <div className="text-[10px] text-[#78716C] tabular-nums">
                        {empCount} staff
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Module x Action Permission Matrix */}
          {selectedRole && (
            <div className="lg:col-span-8 bg-white border border-[#E6DFD3] rounded-xl overflow-hidden">
              <div className="p-5 border-b border-[#EFE9DE] bg-[#FAF8F4] space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-display font-bold text-[#1C1917]">
                        {selectedRole.name}
                      </h2>
                      {selectedRole.id === SUPER_ADMIN_ROLE_ID && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 bg-[#FDF6E9] border border-[#E6CA9B] text-[#9A5B13]">
                          <Lock className="w-3 h-3" />
                          Locked Full Access
                        </span>
                      )}
                      {!selectedRole.is_system && (
                        <span className="text-[11px] font-medium px-2 py-0.5 bg-white border border-[#DFD6C7] text-[#57534E]">
                          Custom Role
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#57534E] mt-1">
                      Updating permissions here takes effect immediately for all{' '}
                      <span className="font-semibold text-[#1C1917]">
                        {employeeCountsByRole[selectedRole.id] || 0} employee(s)
                      </span>{' '}
                      assigned to this role without modifying their accounts.
                    </p>
                  </div>

                  {isSuperAdmin && selectedRole.id !== SUPER_ADMIN_ROLE_ID && (
                    <div className="flex items-center gap-2">
                      {!selectedRole.is_system && (
                        confirmDeleteRoleId === selectedRole.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={roleSaving}
                              onClick={() => handleDeleteCustomRole(selectedRole)}
                              className="px-3 py-1.5 text-xs font-semibold bg-[#B91C1C] text-white rounded-lg"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRoleId(null)}
                              className="px-2 py-1.5 text-xs text-[#57534E]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRoleId(selectedRole.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] border border-red-200 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete Role</span>
                          </button>
                        )
                      )}

                      {roleDirty && (
                        <button
                          type="button"
                          onClick={() => {
                            setRoleDraftName(selectedRole.name);
                            setRoleDraftDesc(selectedRole.description || '');
                            setRoleDraftPerms(sanitizePermissionsMatrix(selectedRole.permissions));
                            setRoleDirty(false);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#57534E] bg-white border border-[#DFD6C7] rounded-lg"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={roleSaving || !roleDirty}
                        onClick={handleSaveRolePermissions}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg disabled:opacity-45 transition-colors"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{roleSaving ? 'Saving...' : 'Save Permissions'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {!isSuperAdmin && (
                  <div className="text-xs text-[#9A5B13] bg-[#FDF6E9] border border-[#E6CA9B] px-3 py-2 rounded-lg">
                    Read-only view: only a Super Admin can create custom roles or modify module permissions.
                  </div>
                )}

                {isSuperAdmin && selectedRole.id !== SUPER_ADMIN_ROLE_ID && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                        Role Display Name
                      </label>
                      <input
                        type="text"
                        value={roleDraftName}
                        onChange={(e) => {
                          setRoleDraftName(e.target.value);
                          setRoleDirty(true);
                        }}
                        maxLength={80}
                        className="w-full h-8.5 px-2.5 text-xs bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                        Role Description
                      </label>
                      <input
                        type="text"
                        value={roleDraftDesc}
                        onChange={(e) => {
                          setRoleDraftDesc(e.target.value);
                          setRoleDirty(true);
                        }}
                        maxLength={320}
                        className="w-full h-8.5 px-2.5 text-xs bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 8 Modules x 7 Actions Matrix */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF6EE] border-b border-[#E6DFD3] text-[#57534E] font-semibold">
                    <tr>
                      <th className="py-3 px-4 min-w-[200px]">Module</th>
                      {RBAC_ACTION_META.map((act) => (
                        <th key={act.id} className="py-3 px-2 text-center">
                          {act.label}
                        </th>
                      ))}
                      {isSuperAdmin && selectedRole.id !== SUPER_ADMIN_ROLE_ID && (
                        <th className="py-3 px-3 text-right">Row</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2ECE1]">
                    {RBAC_MODULE_META.map((mod) => {
                      const rowPerms = roleDraftPerms[mod.id];
                      const allChecked = RBAC_ACTIONS.every((act) => rowPerms?.[act]);
                      const canToggle = isSuperAdmin && selectedRole.id !== SUPER_ADMIN_ROLE_ID;

                      return (
                        <tr key={mod.id} className="hover:bg-[#FCFBF8]">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#1C1917]">{mod.label}</div>
                            <div className="text-[11px] text-[#78716C] leading-snug mt-0.5">
                              {mod.description}
                            </div>
                          </td>
                          {RBAC_ACTION_META.map((act) => {
                            const checked = Boolean(rowPerms?.[act.id]);
                            return (
                              <td key={act.id} className="py-3 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!canToggle}
                                  onChange={() => toggleDraftCell(mod.id, act.id)}
                                  aria-label={`${mod.label} - ${act.label}`}
                                  className="w-4 h-4 accent-[#14532D] cursor-pointer disabled:cursor-default"
                                />
                              </td>
                            );
                          })}
                          {canToggle && (
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleDraftRow(mod.id, !allChecked)}
                                className="text-[11px] font-medium text-[#14532D] hover:underline"
                              >
                                {allChecked ? 'Clear' : 'All'}
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 bg-[#FAF8F4] border-t border-[#EFE9DE] text-[11px] text-[#57534E]">
                Note: Editing public website pages (<span className="font-medium text-[#1C1917]">Terms &amp; Page Content</span> and <span className="font-medium text-[#1C1917]">Our Founders</span>) is strictly reserved for <span className="font-semibold text-[#9A5B13]">Super Admin</span> regardless of other module flags.
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* ADD / EDIT EMPLOYEE MODAL                                         */}
      {/* ================================================================= */}
      {empModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setEmpModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl border border-[#E6DFD3] shadow-2xl max-w-lg w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#EFE9DE] pb-3">
              <div>
                <h3 className="text-base font-display font-semibold text-[#1C1917]">
                  {editingEmp ? `Edit Employee: ${editingEmp.full_name}` : 'Add New Employee'}
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5">
                  The employee signs in with Google or email/password using this email address and immediately receives their assigned role permissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="p-1 text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {empFormError && (
              <div className="p-3 bg-red-50 border border-red-200 text-[#B91C1C] text-xs rounded-lg">
                {empFormError}
              </div>
            )}

            <form onSubmit={handleSaveEmployee} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-[#1C1917] mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder="e.g. Priya Sharma"
                  className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                />
              </div>

              <div>
                <label className="block font-medium text-[#1C1917] mb-1">Work Email Address *</label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingEmp)}
                  value={empEmail}
                  onChange={(e) => setEmpEmail(e.target.value)}
                  placeholder="employee@company.com"
                  className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm disabled:bg-[#F5F2EB] disabled:text-[#78716C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">Assigned Role *</label>
                  <select
                    value={empRoleId}
                    onChange={(e) => setEmpRoleId(e.target.value)}
                    className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">Account Status</label>
                  <select
                    value={empStatus}
                    onChange={(e) => setEmpStatus(e.target.value as EmployeeStatus)}
                    className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Deactivated</option>
                  </select>
                </div>
              </div>

              {empRoleId === SUPER_ADMIN_ROLE_ID && (
                <div className="p-3 bg-[#FDF6E9] border border-[#E6CA9B] rounded-lg text-[11px] text-[#7C4A10] flex items-start gap-2">
                  <Crown className="w-4 h-4 text-[#9A5B13] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold block text-[#9A5B13]">
                      Super Admin Privilege Assignment
                    </span>
                    This account will receive unrestricted access to all website pages, RBAC roles, visitor analytics, settings, and the right to assign other Super Admins. The Primary Owner account remains permanently protected.
                  </div>
                </div>
              )}

              <div>
                <label className="block font-medium text-[#1C1917] mb-1">Department (Optional)</label>
                <input
                  type="text"
                  maxLength={100}
                  value={empDept}
                  onChange={(e) => setEmpDept(e.target.value)}
                  placeholder="e.g. Primary Markets Research, Editorial, Growth"
                  className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                />
              </div>

              <div>
                <label className="block font-medium text-[#1C1917] mb-1">Internal Notes (Optional)</label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={empNotes}
                  onChange={(e) => setEmpNotes(e.target.value)}
                  placeholder="Scope of responsibilities or onboarding note..."
                  className="w-full p-2.5 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#EFE9DE]">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#57534E] bg-white border border-[#DFD6C7] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={empSaving}
                  className="px-4 py-2 text-xs font-semibold bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg disabled:opacity-50"
                >
                  {empSaving
                    ? 'Saving...'
                    : editingEmp
                    ? 'Save Employee Changes'
                    : 'Create Employee Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* CREATE CUSTOM ROLE MODAL (SUPER ADMIN ONLY)                       */}
      {/* ================================================================= */}
      {createRoleOpen && isSuperAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setCreateRoleOpen(false)}
        >
          <div
            className="bg-white rounded-xl border border-[#E6DFD3] shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#EFE9DE] pb-3">
              <div>
                <h3 className="text-base font-display font-semibold text-[#1C1917]">
                  Create Custom RBAC Role
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5">
                  Define a tailored permission profile and assign it to any employee. Permissions can be modified later at any time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateRoleOpen(false)}
                className="p-1 text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createRoleError && (
              <div className="p-3 bg-red-50 border border-red-200 text-[#B91C1C] text-xs rounded-lg">
                {createRoleError}
              </div>
            )}

            <form onSubmit={handleCreateCustomRole} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">Role Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    placeholder="e.g. Compliance Auditor, SME Desk Lead"
                    className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">Description</label>
                  <input
                    type="text"
                    maxLength={320}
                    value={newRoleDesc}
                    onChange={(e) => setNewRoleDesc(e.target.value)}
                    placeholder="Short summary of what this role manages"
                    className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                  />
                </div>
              </div>

              <div className="border border-[#E6DFD3] rounded-lg overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF6EE] border-b border-[#E6DFD3] text-[#57534E] font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">Module</th>
                      {RBAC_ACTION_META.map((act) => (
                        <th key={act.id} className="py-2.5 px-2 text-center">
                          {act.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2ECE1]">
                    {RBAC_MODULE_META.map((mod) => (
                      <tr key={mod.id}>
                        <td className="py-2.5 px-3 font-medium text-[#1C1917]">{mod.label}</td>
                        {RBAC_ACTION_META.map((act) => (
                          <td key={act.id} className="py-2.5 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(newRolePerms[mod.id]?.[act.id])}
                              onChange={() => toggleNewRoleCell(mod.id, act.id)}
                              className="w-4 h-4 accent-[#14532D] cursor-pointer"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#EFE9DE]">
                <button
                  type="button"
                  onClick={() => setCreateRoleOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#57534E] bg-white border border-[#DFD6C7] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingRole}
                  className="px-4 py-2 text-xs font-semibold bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg disabled:opacity-50"
                >
                  {creatingRole ? 'Creating Role...' : 'Create Custom Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
