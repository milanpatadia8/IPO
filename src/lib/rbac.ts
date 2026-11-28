// =====================================================================
// Role-Based Access Control (RBAC) Engine: src/lib/rbac.ts
// Shared by Client UI, Firestore API Layer, and Express Backend Server.
// Defines 8 modules x 7 granular actions, 7 default roles, custom role
// validation, permission checks, and Admin Console tab gating.
// =====================================================================

export const RBAC_MODULES = [
  'ipo_management',
  'ipo_analysis',
  'subscription_data',
  'articles',
  'employees',
  'website_settings',
  'seo',
  'reports',
] as const;

export type RBACModule = (typeof RBAC_MODULES)[number];

export const RBAC_ACTIONS = [
  'view',
  'create',
  'edit',
  'delete',
  'publish',
  'approve',
  'manage',
] as const;

export type RBACAction = (typeof RBAC_ACTIONS)[number];

export type RBACModulePermissions = Record<RBACAction, boolean>;
export type RBACPermissionsMatrix = Record<RBACModule, RBACModulePermissions>;

export interface RBACRoleDefinition {
  id: string;
  name: string;
  description: string;
  is_system: boolean;
  is_super_admin?: boolean;
  permissions: RBACPermissionsMatrix;
  created_at: string;
  updated_at: string;
}

export type EmployeeStatus = 'active' | 'inactive';

export interface EmployeeAccount {
  id: string; // Deterministic sanitized lowercase email key
  email: string;
  full_name: string;
  department?: string;
  role_id: string;
  status: EmployeeStatus;
  notes?: string;
  added_by?: string;
  uid?: string;
  created_at: string;
  updated_at: string;
}

export interface RBACModuleMeta {
  id: RBACModule;
  label: string;
  shortLabel: string;
  description: string;
}

export const RBAC_MODULE_META: RBACModuleMeta[] = [
  {
    id: 'ipo_management',
    label: 'IPO Management',
    shortLabel: 'IPOs',
    description: 'IPO listings, dates, price bands, lot sizes, quotas, and API/CSV imports.',
  },
  {
    id: 'ipo_analysis',
    label: 'IPO Analysis',
    shortLabel: 'Analysis',
    description: 'Unlisted price desk, valuation snapshots, listing analytics, and research notes.',
  },
  {
    id: 'subscription_data',
    label: 'Subscription Data',
    shortLabel: 'Subscriptions',
    description: 'Live QIB, NII/HNI, Retail, and Employee subscription snapshots.',
  },
  {
    id: 'articles',
    label: 'Articles',
    shortLabel: 'Articles',
    description: 'Research articles, IPO reviews, blog posts, and editorial workflows.',
  },
  {
    id: 'employees',
    label: 'Employees',
    shortLabel: 'Employees',
    description: 'Employee accounts, activation status, and role assignments.',
  },
  {
    id: 'website_settings',
    label: 'Website Settings',
    shortLabel: 'Settings',
    description: 'Freshness thresholds, platform configuration, and governance settings.',
  },
  {
    id: 'seo',
    label: 'SEO',
    shortLabel: 'SEO',
    description: 'Meta titles, meta descriptions, keywords, and marketing copy.',
  },
  {
    id: 'reports',
    label: 'Reports',
    shortLabel: 'Reports',
    description: 'Overview dashboards, client fee ledgers, feed logs, and audit trail.',
  },
];

export const RBAC_ACTION_META: Array<{ id: RBACAction; label: string }> = [
  { id: 'view', label: 'View' },
  { id: 'create', label: 'Create' },
  { id: 'edit', label: 'Edit' },
  { id: 'delete', label: 'Delete' },
  { id: 'publish', label: 'Publish' },
  { id: 'approve', label: 'Approve' },
  { id: 'manage', label: 'Manage' },
];

export const SUPER_ADMIN_ROLE_ID = 'super_admin';

export const BUILTIN_ROLE_IDS = [
  'super_admin',
  'admin',
  'ipo_manager',
  'research_analyst',
  'content_manager',
  'marketing_manager',
  'viewer',
] as const;

export function createEmptyModulePermissions(): RBACModulePermissions {
  return {
    view: false,
    create: false,
    edit: false,
    delete: false,
    publish: false,
    approve: false,
    manage: false,
  };
}

export function createFullModulePermissions(): RBACModulePermissions {
  return {
    view: true,
    create: true,
    edit: true,
    delete: true,
    publish: true,
    approve: true,
    manage: true,
  };
}

export function createEmptyPermissionsMatrix(): RBACPermissionsMatrix {
  return {
    ipo_management: createEmptyModulePermissions(),
    ipo_analysis: createEmptyModulePermissions(),
    subscription_data: createEmptyModulePermissions(),
    articles: createEmptyModulePermissions(),
    employees: createEmptyModulePermissions(),
    website_settings: createEmptyModulePermissions(),
    seo: createEmptyModulePermissions(),
    reports: createEmptyModulePermissions(),
  };
}

export function createFullPermissionsMatrix(): RBACPermissionsMatrix {
  return {
    ipo_management: createFullModulePermissions(),
    ipo_analysis: createFullModulePermissions(),
    subscription_data: createFullModulePermissions(),
    articles: createFullModulePermissions(),
    employees: createFullModulePermissions(),
    website_settings: createFullModulePermissions(),
    seo: createFullModulePermissions(),
    reports: createFullModulePermissions(),
  };
}

function buildMatrix(
  overrides: Partial<Record<RBACModule, Partial<RBACModulePermissions>>>
): RBACPermissionsMatrix {
  const base = createEmptyPermissionsMatrix();
  for (const mod of RBAC_MODULES) {
    const patch = overrides[mod];
    if (patch) {
      for (const act of RBAC_ACTIONS) {
        if (typeof patch[act] === 'boolean') {
          base[mod][act] = patch[act] as boolean;
        }
      }
    }
  }
  return base;
}

export function sanitizePermissionsMatrix(raw: unknown): RBACPermissionsMatrix {
  const clean = createEmptyPermissionsMatrix();
  if (!raw || typeof raw !== 'object') return clean;
  const obj = raw as Record<string, unknown>;
  for (const mod of RBAC_MODULES) {
    const modRaw = obj[mod];
    if (modRaw && typeof modRaw === 'object') {
      const modObj = modRaw as Record<string, unknown>;
      for (const act of RBAC_ACTIONS) {
        clean[mod][act] = modObj[act] === true;
      }
    }
  }
  return clean;
}

const DEFAULT_TS = '2026-01-01T00:00:00.000Z';

export const DEFAULT_RBAC_ROLES: RBACRoleDefinition[] = [
  {
    id: 'super_admin',
    name: 'Super Admin',
    description:
      'Complete unrestricted access to all website features, all editable website pages, RBAC roles, employee privileges, and system settings.',
    is_system: true,
    is_super_admin: true,
    permissions: createFullPermissionsMatrix(),
    created_at: DEFAULT_TS,
    updated_at: DEFAULT_TS,
  },
  {
    id: 'admin',
    name: 'Admin',
    description:
      'Manage non-Super Admin employees, IPO operations, subscriptions, research content, and assigned administrative functions. Cannot edit website pages or modify Super Admin privileges.',
    is_system: true,
    is_super_admin: false,
    permissions: buildMatrix({
      ipo_management: { view: true, create: true, edit: true, delete: true, publish: true, approve: true, manage: true },
      ipo_analysis: { view: true, create: true, edit: true, delete: true, publish: true, approve: true, manage: true },
      subscription_data: { view: true, create: true, edit: true, delete: true, publish: true, approve: true, manage: true },
      articles: { view: true, create: true, edit: true, delete: true, publish: true, approve: true, manage: true },
      employees: { view: true, create: true, edit: true, delete: false, publish: false, approve: true, manage: true },
      website_settings: { view: true, create: false, edit: true, delete: false, publish: false, approve: false, manage: false },
      seo: { view: true, create: true, edit: true, delete: false, publish: true, approve: true, manage: false },
      reports: { view: true, create: true, edit: true, delete: false, publish: false, approve: true, manage: true },
    }),
    created_at: DEFAULT_TS,
    updated_at: DEFAULT_TS,
  },
  {
    id: 'ipo_manager',
    name: 'IPO Manager',
    description:
      'Manage IPO listings, price bands, issue dates, lot sizes, API/CSV imports, and daily subscription updates.',
    is_system: true,
    is_super_admin: false,
    permissions: buildMatrix({
      ipo_management: { view: true, create: true, edit: true, delete: true, publish: true, approve: true, manage: true },
      ipo_analysis: { view: true, create: false, edit: false, delete: false, publish: false, approve: false, manage: false },
      subscription_data: { view: true, create: true, edit: true, delete: false, publish: true, approve: false, manage: false },
      articles: { view: true },
      reports: { view: true },
    }),
    created_at: DEFAULT_TS,
    updated_at: DEFAULT_TS,
  },
  {
    id: 'research_analyst',
    name: 'Research Analyst',
    description:
      'Create and manage IPO research notes, unlisted price observations, valuation analysis, and subscription tracking.',
    is_system: true,
    is_super_admin: false,
    permissions: buildMatrix({
      ipo_management: { view: true },
      ipo_analysis: { view: true, create: true, edit: true, delete: false, publish: true, approve: false, manage: false },
      subscription_data: { view: true, create: true, edit: true, delete: false, publish: false, approve: false, manage: false },
      articles: { view: true, create: true, edit: true, delete: false, publish: false, approve: false, manage: false },
      reports: { view: true },
    }),
    created_at: DEFAULT_TS,
    updated_at: DEFAULT_TS,
  },
  {
    id: 'content_manager',
    name: 'Content Manager',
    description:
      'Create, edit, approve, and publish IPO articles, research blogs, and editorial content.',
    is_system: true,
    is_super_admin: false,
    permissions: buildMatrix({
      ipo_management: { view: true },
      ipo_analysis: { view: true },
      articles: { view: true, create: true, edit: true, delete: true, publish: true, approve: true, manage: true },
      seo: { view: true, edit: true },
    }),
    created_at: DEFAULT_TS,
    updated_at: DEFAULT_TS,
  },
  {
    id: 'marketing_manager',
    name: 'Marketing Manager',
    description:
      'Manage SEO metadata, keywords, search snippets, and marketing articles across IPO coverage.',
    is_system: true,
    is_super_admin: false,
    permissions: buildMatrix({
      ipo_management: { view: true },
      ipo_analysis: { view: true },
      articles: { view: true, create: true, edit: true, publish: true },
      seo: { view: true, create: true, edit: true, delete: false, publish: true, approve: true, manage: true },
      reports: { view: true },
    }),
    created_at: DEFAULT_TS,
    updated_at: DEFAULT_TS,
  },
  {
    id: 'viewer',
    name: 'Viewer',
    description:
      'Read-only access to permitted IPO listings, analysis, subscription data, articles, and reports.',
    is_system: true,
    is_super_admin: false,
    permissions: buildMatrix({
      ipo_management: { view: true },
      ipo_analysis: { view: true },
      subscription_data: { view: true },
      articles: { view: true },
      reports: { view: true },
    }),
    created_at: DEFAULT_TS,
    updated_at: DEFAULT_TS,
  },
];

export function cloneDefaultRBACRoles(): RBACRoleDefinition[] {
  return DEFAULT_RBAC_ROLES.map((r) => ({
    ...r,
    permissions: sanitizePermissionsMatrix(r.permissions),
  }));
}

export function getDefaultRoleById(roleId: string): RBACRoleDefinition | undefined {
  const found = DEFAULT_RBAC_ROLES.find((r) => r.id === roleId);
  if (!found) return undefined;
  return {
    ...found,
    permissions: sanitizePermissionsMatrix(found.permissions),
  };
}

export function toEmployeeKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export function slugifyRoleId(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return base || `custom_role_${Date.now()}`;
}

export interface EffectiveAccess {
  isStaff: boolean;
  isSuperAdmin: boolean;
  roleId: string;
  roleName: string;
  status: EmployeeStatus;
  permissions: RBACPermissionsMatrix;
}

export function buildUserAccess(): EffectiveAccess {
  return {
    isStaff: false,
    isSuperAdmin: false,
    roleId: 'user',
    roleName: 'End User',
    status: 'active',
    permissions: createEmptyPermissionsMatrix(),
  };
}

export function buildSuperAdminAccess(): EffectiveAccess {
  return {
    isStaff: true,
    isSuperAdmin: true,
    roleId: SUPER_ADMIN_ROLE_ID,
    roleName: 'Super Admin',
    status: 'active',
    permissions: createFullPermissionsMatrix(),
  };
}

export function buildRoleEffectiveAccess(
  role: RBACRoleDefinition,
  status: EmployeeStatus = 'active'
): EffectiveAccess {
  if (status !== 'active') {
    return {
      isStaff: false,
      isSuperAdmin: false,
      roleId: role.id,
      roleName: role.name,
      status: 'inactive',
      permissions: createEmptyPermissionsMatrix(),
    };
  }
  const isSuper = role.id === SUPER_ADMIN_ROLE_ID || role.is_super_admin === true;
  return {
    isStaff: true,
    isSuperAdmin: isSuper,
    roleId: role.id,
    roleName: role.name,
    status: 'active',
    permissions: isSuper ? createFullPermissionsMatrix() : sanitizePermissionsMatrix(role.permissions),
  };
}

export function hasPermission(
  access: EffectiveAccess | null | undefined,
  module: RBACModule,
  action: RBACAction
): boolean {
  if (!access || !access.isStaff || access.status !== 'active') return false;
  if (access.isSuperAdmin) return true;
  const modPerms = access.permissions[module];
  if (!modPerms) return false;
  return modPerms[action] === true;
}

export function hasAnyModuleView(
  access: EffectiveAccess | null | undefined,
  modules: RBACModule[]
): boolean {
  return modules.some((m) => hasPermission(access, m, 'view'));
}

export type AdminConsoleTabId =
  | 'overview'
  | 'analytics'
  | 'ipos'
  | 'gmp'
  | 'subscriptions'
  | 'articles'
  | 'clients'
  | 'employees'
  | 'founders'
  | 'policies'
  | 'imports'
  | 'audit'
  | 'settings';

/**
 * Authoritative access check for Admin Console tabs (used by Sidebar, direct URL routing,
 * and Admin page guards). Website pages (Terms & Page Content + Our Founders) are strictly
 * editable ONLY by Super Admin.
 */
export function canAccessAdminTab(
  access: EffectiveAccess | null | undefined,
  tabId: string
): boolean {
  if (!access || !access.isStaff || access.status !== 'active') return false;
  if (access.isSuperAdmin) return true;

  switch (tabId as AdminConsoleTabId) {
    case 'overview':
      return true; // Any active staff member sees their permitted overview summary
    case 'analytics':
      return hasPermission(access, 'reports', 'view');
    case 'ipos':
      return hasPermission(access, 'ipo_management', 'view');
    case 'gmp':
      return hasPermission(access, 'ipo_analysis', 'view');
    case 'subscriptions':
      return hasPermission(access, 'subscription_data', 'view');
    case 'articles':
      return hasPermission(access, 'articles', 'view') || hasPermission(access, 'seo', 'view');
    case 'clients':
      return hasPermission(access, 'reports', 'view');
    case 'employees':
      return hasPermission(access, 'employees', 'view');
    case 'imports':
      return (
        hasPermission(access, 'ipo_management', 'create') ||
        hasPermission(access, 'ipo_management', 'edit') ||
        hasPermission(access, 'ipo_management', 'manage')
      );
    case 'audit':
      return hasPermission(access, 'reports', 'view');
    case 'settings':
      return hasPermission(access, 'website_settings', 'view');
    // All website pages (Our Founders & Terms / Page Content) are strictly Super Admin ONLY
    case 'founders':
    case 'policies':
      return false;
    default:
      return false;
  }
}

export function countRolePermissions(permissions: RBACPermissionsMatrix): number {
  let count = 0;
  for (const mod of RBAC_MODULES) {
    for (const act of RBAC_ACTIONS) {
      if (permissions[mod]?.[act]) count += 1;
    }
  }
  return count;
}
