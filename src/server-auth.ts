// =====================================================================
// Server-Side Authentication & Role-Based Access Control (RBAC)
// Uses Node crypto.scrypt password hashing, HMAC-SHA256 Bearer tokens,
// dynamic RBAC role & employee permission enforcement, automatic
// Super Admin recognition for primary owner, and Firebase ID verification.
// =====================================================================

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import type { AuthorizedAdminEntry } from './types/ipo';
import {
  RBACModule,
  RBACAction,
  RBACRoleDefinition,
  EmployeeAccount,
  EmployeeStatus,
  EffectiveAccess,
  SUPER_ADMIN_ROLE_ID,
  cloneDefaultRBACRoles,
  getDefaultRoleById,
  sanitizePermissionsMatrix,
  toEmployeeKey,
  slugifyRoleId,
  buildUserAccess,
  buildSuperAdminAccess,
  buildRoleEffectiveAccess,
  hasPermission,
} from './lib/rbac';

export const PRIMARY_ADMIN_EMAIL = 'milanpatadia8@gmail.com';
const MOBILE_AUTH_DOMAIN = 'mobile.ipoinsiders.app';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// Ephemeral in-memory fallback secret when SESSION_SECRET env var is unset
const SESSION_SIGNING_KEY =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString('hex');

export interface ServerUserRecord {
  id: string;
  email: string;
  phone?: string;
  displayContact: string;
  displayName: string;
  photoURL: string;
  role: 'user' | 'admin';
  isActive: boolean;
  passwordHash?: string;
  authProvider: 'password' | 'google';
  createdAt: string;
}

export interface PublicUserDTO {
  uid: string;
  email: string;
  phone?: string;
  displayContact: string;
  displayName: string;
  photoURL: string;
  role: 'user' | 'admin';
  isActive: boolean;
  createdAt: string;
  rbacRoleId: string;
  roleName: string;
  isSuperAdmin: boolean;
  access: EffectiveAccess;
}

export interface AuthenticatedRequest extends Request {
  authUser?: ServerUserRecord;
  authAccess?: EffectiveAccess;
  authJti?: string;
}

const usersById = new Map<string, ServerUserRecord>();
const usersByEmail = new Map<string, ServerUserRecord>();
const revokedJtis = new Set<string>();

// Admin-authorized email allowlist (legacy backwards-compatibility map)
const authorizedAdminEmails = new Map<
  string,
  { email: string; addedBy: string; addedAt: string }
>();

// RBAC Role & Employee stores
const rbacRolesById = new Map<string, RBACRoleDefinition>();
const employeesByKey = new Map<string, EmployeeAccount>();

function ensureDefaultRBACSeeded(): void {
  if (rbacRolesById.size === 0) {
    for (const role of cloneDefaultRBACRoles()) {
      rbacRolesById.set(role.id, role);
    }
  }
  const primaryKey = toEmployeeKey(PRIMARY_ADMIN_EMAIL);
  if (!employeesByKey.has(primaryKey)) {
    const now = '2026-01-01T00:00:00.000Z';
    employeesByKey.set(primaryKey, {
      id: primaryKey,
      email: PRIMARY_ADMIN_EMAIL,
      full_name: 'Primary Super Admin',
      department: 'Executive & Governance',
      role_id: SUPER_ADMIN_ROLE_ID,
      status: 'active',
      notes: 'Primary platform owner with permanent Super Admin access.',
      added_by: 'System Owner',
      created_at: now,
      updated_at: now,
    });
  }
}

ensureDefaultRBACSeeded();

interface FirebaseAppletConfig {
  apiKey: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

function readFirebaseConfig(): FirebaseAppletConfig | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      apiKey?: string;
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    if (typeof raw.apiKey !== 'string' || !raw.apiKey.trim()) return null;
    return {
      apiKey: raw.apiKey.trim(),
      projectId: typeof raw.projectId === 'string' ? raw.projectId.trim() : undefined,
      firestoreDatabaseId:
        typeof raw.firestoreDatabaseId === 'string' ? raw.firestoreDatabaseId.trim() : undefined,
    };
  } catch {
    return null;
  }
}

function readFirebaseApiKey(): string | null {
  return readFirebaseConfig()?.apiKey ?? null;
}

function toAuthorizedAdminKey(email: string): string {
  return toEmployeeKey(email);
}

export function normalizeEmailStrict(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Please enter a valid email address.');
  }
  const email = raw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error('Please enter a valid email address.');
  }
  return email;
}

export function normalizeServerIdentifier(raw: unknown): {
  authEmail: string;
  phone?: string;
  displayContact: string;
  isMobile: boolean;
} {
  if (typeof raw !== 'string') {
    throw new Error('Please enter your email address or mobile number.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Please enter your email address or mobile number.');
  }

  if (trimmed.includes('@')) {
    const email = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new Error('Please enter a valid email address.');
    }
    return {
      authEmail: email,
      displayContact: email,
      isMobile: false,
    };
  }

  let digits = trimmed.replace(/[\s\-()+]/g, '');
  if (!/^\d+$/.test(digits)) {
    throw new Error('Please enter a valid email address or 10-digit mobile number.');
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  if (digits.length < 10 || digits.length > 15) {
    throw new Error('Please enter a valid mobile number (10 to 15 digits).');
  }

  return {
    authEmail: `m${digits}@${MOBILE_AUTH_DOMAIN}`,
    phone: digits,
    displayContact: digits.length === 10 ? `+91 ${digits}` : `+${digits}`,
    isMobile: true,
  };
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function verifyEnvAdminPassword(candidate: string): boolean {
  const envPass = process.env.ADMIN_PASSWORD;
  if (!envPass || !envPass.trim()) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(envPass).digest();
  return crypto.timingSafeEqual(a, b);
}

export function isEnvAdminPasswordConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

export function isAdminAccountClaimed(): boolean {
  if (isEnvAdminPasswordConfigured()) return true;
  const adminRec = usersByEmail.get(PRIMARY_ADMIN_EMAIL);
  return Boolean(adminRec && adminRec.passwordHash);
}

export function isAuthorizedAdminEmail(email: string): boolean {
  ensureDefaultRBACSeeded();
  const normalized = email.trim().toLowerCase();
  if (normalized === PRIMARY_ADMIN_EMAIL) return true;
  const emp = employeesByKey.get(toEmployeeKey(normalized));
  if (emp) {
    return emp.status === 'active';
  }
  return authorizedAdminEmails.has(normalized);
}

/**
 * Dynamically resolves a user's live RBAC effective permissions on every request.
 * Updating permissions on an RBAC role takes effect immediately for all assigned
 * employees without touching their employee records or forcing re-login.
 */
export function resolveServerUserAccess(user: Pick<ServerUserRecord, 'email' | 'role' | 'isActive'>): EffectiveAccess {
  ensureDefaultRBACSeeded();
  const emailLower = (user.email || '').trim().toLowerCase();

  if (emailLower === PRIMARY_ADMIN_EMAIL) {
    return buildSuperAdminAccess();
  }

  if (!user.isActive) {
    return {
      ...buildUserAccess(),
      status: 'inactive',
    };
  }

  const emp = employeesByKey.get(toEmployeeKey(emailLower));
  if (emp) {
    if (emp.status !== 'active') {
      const inactiveRole = rbacRolesById.get(emp.role_id) || getDefaultRoleById(emp.role_id);
      return {
        isStaff: false,
        isSuperAdmin: false,
        roleId: emp.role_id,
        roleName: inactiveRole?.name || emp.role_id,
        status: 'inactive',
        permissions: buildUserAccess().permissions,
      };
    }
    const roleDef = rbacRolesById.get(emp.role_id) || getDefaultRoleById(emp.role_id);
    if (roleDef) {
      return buildRoleEffectiveAccess(roleDef, 'active');
    }
    return buildUserAccess();
  }

  // Legacy backwards compatibility: pre-existing /authorized_admins or admin user records
  // map to the non-Super Admin 'admin' role (cannot edit website pages or elevate to Super Admin).
  if (user.role === 'admin' || authorizedAdminEmails.has(emailLower)) {
    const adminRole = rbacRolesById.get('admin') || getDefaultRoleById('admin')!;
    return buildRoleEffectiveAccess(adminRole, 'active');
  }

  return buildUserAccess();
}

// =====================================================================
// RBAC Role Management (Super Admin Only for Mutations)
// =====================================================================

export function listServerRBACRoles(): RBACRoleDefinition[] {
  ensureDefaultRBACSeeded();
  return Array.from(rbacRolesById.values())
    .map((r) => ({
      ...r,
      permissions: sanitizePermissionsMatrix(r.permissions),
    }))
    .sort((a, b) => {
      if (a.id === SUPER_ADMIN_ROLE_ID) return -1;
      if (b.id === SUPER_ADMIN_ROLE_ID) return 1;
      if (a.is_system !== b.is_system) return a.is_system ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

export function getServerRBACRole(roleId: string): RBACRoleDefinition | undefined {
  ensureDefaultRBACSeeded();
  const found = rbacRolesById.get(roleId);
  if (!found) return undefined;
  return {
    ...found,
    permissions: sanitizePermissionsMatrix(found.permissions),
  };
}

export function createServerRBACRole(
  input: {
    id?: unknown;
    name: unknown;
    description?: unknown;
    permissions: unknown;
  },
  actor: ServerUserRecord
): RBACRoleDefinition {
  ensureDefaultRBACSeeded();
  const actorAccess = resolveServerUserAccess(actor);
  if (!actorAccess.isSuperAdmin) {
    throw new Error('Only Super Admin can create custom RBAC roles.');
  }

  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '';
  if (name.length < 2) {
    throw new Error('Role name must be at least 2 characters.');
  }
  const description =
    typeof input.description === 'string' ? input.description.trim().slice(0, 320) : '';

  const requestedId =
    typeof input.id === 'string' && input.id.trim().length > 0
      ? slugifyRoleId(input.id)
      : slugifyRoleId(name);

  if (requestedId === SUPER_ADMIN_ROLE_ID || requestedId === 'user') {
    throw new Error('This role identifier is reserved.');
  }
  if (rbacRolesById.has(requestedId)) {
    throw new Error(`A role with ID "${requestedId}" already exists.`);
  }

  const now = new Date().toISOString();
  const created: RBACRoleDefinition = {
    id: requestedId,
    name,
    description,
    is_system: false,
    is_super_admin: false,
    permissions: sanitizePermissionsMatrix(input.permissions),
    created_at: now,
    updated_at: now,
  };
  rbacRolesById.set(created.id, created);
  return {
    ...created,
    permissions: sanitizePermissionsMatrix(created.permissions),
  };
}

export function updateServerRBACRole(
  roleId: string,
  patch: {
    name?: unknown;
    description?: unknown;
    permissions?: unknown;
  },
  actor: ServerUserRecord
): RBACRoleDefinition {
  ensureDefaultRBACSeeded();
  const actorAccess = resolveServerUserAccess(actor);
  if (!actorAccess.isSuperAdmin) {
    throw new Error('Only Super Admin can modify role permissions.');
  }

  const existing = rbacRolesById.get(roleId);
  if (!existing) {
    throw new Error('RBAC role not found.');
  }
  if (existing.id === SUPER_ADMIN_ROLE_ID || existing.is_super_admin) {
    throw new Error('Super Admin role permissions are locked to complete system access.');
  }

  const nextName =
    patch.name !== undefined
      ? typeof patch.name === 'string'
        ? patch.name.trim().slice(0, 80)
        : ''
      : existing.name;
  if (nextName.length < 2) {
    throw new Error('Role name must be at least 2 characters.');
  }

  const nextDescription =
    patch.description !== undefined
      ? typeof patch.description === 'string'
        ? patch.description.trim().slice(0, 320)
        : ''
      : existing.description;

  const nextPermissions =
    patch.permissions !== undefined
      ? sanitizePermissionsMatrix(patch.permissions)
      : sanitizePermissionsMatrix(existing.permissions);

  const updated: RBACRoleDefinition = {
    ...existing,
    name: nextName,
    description: nextDescription,
    permissions: nextPermissions,
    updated_at: new Date().toISOString(),
  };

  rbacRolesById.set(roleId, updated);
  return {
    ...updated,
    permissions: sanitizePermissionsMatrix(updated.permissions),
  };
}

export function deleteServerRBACRole(roleId: string, actor: ServerUserRecord): void {
  ensureDefaultRBACSeeded();
  const actorAccess = resolveServerUserAccess(actor);
  if (!actorAccess.isSuperAdmin) {
    throw new Error('Only Super Admin can delete custom roles.');
  }

  const existing = rbacRolesById.get(roleId);
  if (!existing) {
    throw new Error('RBAC role not found.');
  }
  if (existing.is_system || existing.id === SUPER_ADMIN_ROLE_ID) {
    throw new Error('Built-in system roles cannot be deleted.');
  }

  const assignedCount = Array.from(employeesByKey.values()).filter(
    (e) => e.role_id === roleId
  ).length;
  if (assignedCount > 0) {
    throw new Error(
      `Cannot delete role "${existing.name}" because ${assignedCount} employee(s) are currently assigned to it. Reassign them first.`
    );
  }

  rbacRolesById.delete(roleId);
}

// =====================================================================
// Employee Account Management (RBAC-Protected)
// =====================================================================

export function listServerEmployees(): EmployeeAccount[] {
  ensureDefaultRBACSeeded();
  return Array.from(employeesByKey.values())
    .map((emp) => ({ ...emp }))
    .sort((a, b) => {
      if (a.email === PRIMARY_ADMIN_EMAIL) return -1;
      if (b.email === PRIMARY_ADMIN_EMAIL) return 1;
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      return a.full_name.localeCompare(b.full_name);
    });
}

export function createServerEmployee(
  input: {
    email: unknown;
    full_name: unknown;
    department?: unknown;
    role_id: unknown;
    status?: unknown;
    notes?: unknown;
  },
  actor: ServerUserRecord
): EmployeeAccount {
  ensureDefaultRBACSeeded();
  const actorAccess = resolveServerUserAccess(actor);
  if (
    !hasPermission(actorAccess, 'employees', 'create') &&
    !hasPermission(actorAccess, 'employees', 'manage')
  ) {
    throw new Error('You do not have permission to create employee accounts.');
  }

  const email = normalizeEmailStrict(input.email);
  const key = toEmployeeKey(email);
  if (email === PRIMARY_ADMIN_EMAIL) {
    throw new Error('Primary Super Admin account is already managed by the system.');
  }
  if (key === toEmployeeKey(actor.email)) {
    throw new Error('You cannot modify your own employee privileges.');
  }
  if (employeesByKey.has(key)) {
    throw new Error(`An employee account for ${email} already exists.`);
  }

  const fullName =
    typeof input.full_name === 'string' ? input.full_name.trim().slice(0, 120) : '';
  if (fullName.length < 2) {
    throw new Error('Employee full name must be at least 2 characters.');
  }

  const roleId = typeof input.role_id === 'string' ? input.role_id.trim() : '';
  const roleDef = rbacRolesById.get(roleId);
  if (!roleDef) {
    throw new Error('Selected role does not exist.');
  }
  if ((roleDef.id === SUPER_ADMIN_ROLE_ID || roleDef.is_super_admin) && !actorAccess.isSuperAdmin) {
    throw new Error('Only Super Admin can assign Super Admin privileges.');
  }

  const status: EmployeeStatus = input.status === 'inactive' ? 'inactive' : 'active';
  const department =
    typeof input.department === 'string' ? input.department.trim().slice(0, 100) : '';
  const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 500) : '';
  const now = new Date().toISOString();

  const existingUser = usersByEmail.get(email);
  const employee: EmployeeAccount = {
    id: key,
    email,
    full_name: fullName,
    department,
    role_id: roleDef.id,
    status,
    notes,
    added_by: actor.displayContact || actor.email,
    uid: existingUser?.id,
    created_at: now,
    updated_at: now,
  };

  employeesByKey.set(key, employee);
  if (existingUser) {
    existingUser.role = status === 'active' ? 'admin' : 'user';
  }
  return { ...employee };
}

export function updateServerEmployee(
  employeeId: string,
  patch: {
    full_name?: unknown;
    department?: unknown;
    role_id?: unknown;
    status?: unknown;
    notes?: unknown;
  },
  actor: ServerUserRecord
): EmployeeAccount {
  ensureDefaultRBACSeeded();
  const actorAccess = resolveServerUserAccess(actor);
  if (
    !hasPermission(actorAccess, 'employees', 'edit') &&
    !hasPermission(actorAccess, 'employees', 'manage')
  ) {
    throw new Error('You do not have permission to edit employee accounts.');
  }

  const existing = employeesByKey.get(employeeId);
  if (!existing) {
    throw new Error('Employee account not found.');
  }
  if (existing.email === PRIMARY_ADMIN_EMAIL) {
    throw new Error('Primary Super Admin account cannot be modified or deactivated.');
  }
  // Prevent self-elevation or self-modification of employee permissions
  if (existing.id === toEmployeeKey(actor.email)) {
    throw new Error('You cannot modify or elevate your own employee permissions.');
  }

  const existingRole = rbacRolesById.get(existing.role_id);
  const existingIsSuper =
    existing.role_id === SUPER_ADMIN_ROLE_ID || existingRole?.is_super_admin === true;
  if (existingIsSuper && !actorAccess.isSuperAdmin) {
    throw new Error('Only Super Admin can modify another Super Admin account.');
  }

  let nextRoleId = existing.role_id;
  if (patch.role_id !== undefined) {
    const candidate = typeof patch.role_id === 'string' ? patch.role_id.trim() : '';
    const targetRole = rbacRolesById.get(candidate);
    if (!targetRole) {
      throw new Error('Selected role does not exist.');
    }
    const targetIsSuper =
      targetRole.id === SUPER_ADMIN_ROLE_ID || targetRole.is_super_admin === true;
    if (targetIsSuper && !actorAccess.isSuperAdmin) {
      throw new Error('Only Super Admin can assign Super Admin privileges.');
    }
    nextRoleId = targetRole.id;
  }

  const nextName =
    patch.full_name !== undefined
      ? typeof patch.full_name === 'string'
        ? patch.full_name.trim().slice(0, 120)
        : ''
      : existing.full_name;
  if (nextName.length < 2) {
    throw new Error('Employee full name must be at least 2 characters.');
  }

  const nextStatus: EmployeeStatus =
    patch.status === 'inactive'
      ? 'inactive'
      : patch.status === 'active'
      ? 'active'
      : existing.status;

  const nextDepartment =
    patch.department !== undefined
      ? typeof patch.department === 'string'
        ? patch.department.trim().slice(0, 100)
        : ''
      : existing.department || '';

  const nextNotes =
    patch.notes !== undefined
      ? typeof patch.notes === 'string'
        ? patch.notes.trim().slice(0, 500)
        : ''
      : existing.notes || '';

  const updated: EmployeeAccount = {
    ...existing,
    full_name: nextName,
    department: nextDepartment,
    role_id: nextRoleId,
    status: nextStatus,
    notes: nextNotes,
    updated_at: new Date().toISOString(),
  };

  employeesByKey.set(employeeId, updated);
  const existingUser = usersByEmail.get(existing.email);
  if (existingUser) {
    existingUser.role = nextStatus === 'active' ? 'admin' : 'user';
  }
  return { ...updated };
}

export function deleteServerEmployee(employeeId: string, actor: ServerUserRecord): EmployeeAccount {
  ensureDefaultRBACSeeded();
  const actorAccess = resolveServerUserAccess(actor);
  if (
    !hasPermission(actorAccess, 'employees', 'delete') &&
    !hasPermission(actorAccess, 'employees', 'manage')
  ) {
    throw new Error('You do not have permission to remove employee accounts.');
  }

  const existing = employeesByKey.get(employeeId);
  if (!existing) {
    throw new Error('Employee account not found.');
  }
  if (existing.email === PRIMARY_ADMIN_EMAIL) {
    throw new Error('Primary Super Admin account cannot be deleted.');
  }
  if (existing.id === toEmployeeKey(actor.email)) {
    throw new Error('You cannot delete your own employee account.');
  }

  const existingRole = rbacRolesById.get(existing.role_id);
  if (
    (existing.role_id === SUPER_ADMIN_ROLE_ID || existingRole?.is_super_admin) &&
    !actorAccess.isSuperAdmin
  ) {
    throw new Error('Only Super Admin can remove a Super Admin account.');
  }

  employeesByKey.delete(employeeId);
  authorizedAdminEmails.delete(existing.email);
  const existingUser = usersByEmail.get(existing.email);
  if (existingUser) {
    existingUser.role = 'user';
  }
  return existing;
}

// =====================================================================
// Legacy Authorized Admins Compatibility Layer
// =====================================================================

export function listAuthorizedAdminEmails(): AuthorizedAdminEntry[] {
  const primaryUser = usersByEmail.get(PRIMARY_ADMIN_EMAIL);
  const entries: AuthorizedAdminEntry[] = [
    {
      email: PRIMARY_ADMIN_EMAIL,
      is_primary: true,
      added_by: 'System Owner',
      added_at: primaryUser?.createdAt || new Date().toISOString(),
      has_account: Boolean(primaryUser),
      user_name: primaryUser?.displayName,
    },
  ];

  Array.from(authorizedAdminEmails.values())
    .sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime())
    .forEach((item) => {
      const existingUser = usersByEmail.get(item.email);
      entries.push({
        email: item.email,
        is_primary: false,
        added_by: item.addedBy,
        added_at: item.addedAt,
        has_account: Boolean(existingUser),
        user_name: existingUser?.displayName,
      });
    });

  return entries;
}

export function authorizeAdminEmail(
  rawEmail: unknown,
  actor: ServerUserRecord
): AuthorizedAdminEntry {
  const actorAccess = resolveServerUserAccess(actor);
  if (!actorAccess.isSuperAdmin) {
    throw new Error('Only Super Admin can authorize admin emails.');
  }

  const email = normalizeEmailStrict(rawEmail);
  if (email === PRIMARY_ADMIN_EMAIL) {
    throw new Error('This email already has Primary Admin access.');
  }

  const now = new Date().toISOString();
  if (!authorizedAdminEmails.has(email)) {
    authorizedAdminEmails.set(email, {
      email,
      addedBy: actor.displayContact || actor.email,
      addedAt: now,
    });
  }

  // Also ensure an active 'admin' employee record exists if not already present
  const empKey = toEmployeeKey(email);
  if (!employeesByKey.has(empKey)) {
    const existingUser = usersByEmail.get(email);
    employeesByKey.set(empKey, {
      id: empKey,
      email,
      full_name: existingUser?.displayName || email.split('@')[0],
      department: 'Administration',
      role_id: 'admin',
      status: 'active',
      notes: 'Authorized via Legacy Admin Emails',
      added_by: actor.displayContact || actor.email,
      uid: existingUser?.id,
      created_at: now,
      updated_at: now,
    });
  }

  // Immediately upgrade existing account if this user already registered
  const existingUser = usersByEmail.get(email);
  if (existingUser) {
    existingUser.role = 'admin';
  }

  const saved = authorizedAdminEmails.get(email)!;
  return {
    email: saved.email,
    is_primary: false,
    added_by: saved.addedBy,
    added_at: saved.addedAt,
    has_account: Boolean(existingUser),
    user_name: existingUser?.displayName,
  };
}

export function revokeAdminEmail(rawEmail: unknown, actor: ServerUserRecord): void {
  const actorAccess = resolveServerUserAccess(actor);
  if (!actorAccess.isSuperAdmin) {
    throw new Error('Only Super Admin can revoke admin emails.');
  }

  const email = normalizeEmailStrict(rawEmail);
  if (email === PRIMARY_ADMIN_EMAIL) {
    throw new Error('Primary Admin access cannot be revoked.');
  }
  if (email === actor.email.toLowerCase()) {
    throw new Error('You cannot revoke your own Admin access.');
  }

  authorizedAdminEmails.delete(email);
  employeesByKey.delete(toEmployeeKey(email));

  const existingUser = usersByEmail.get(email);
  if (existingUser && existingUser.role === 'admin') {
    existingUser.role = 'user';
  }
}

export function toPublicUserDTO(user: ServerUserRecord): PublicUserDTO {
  const access = resolveServerUserAccess(user);
  return {
    uid: user.id,
    email: user.email,
    phone: user.phone,
    displayContact: user.displayContact,
    displayName: user.displayName,
    photoURL: user.photoURL,
    role: access.isStaff ? 'admin' : 'user',
    isActive: user.isActive && access.status !== 'inactive',
    createdAt: user.createdAt,
    rbacRoleId: access.roleId,
    roleName: access.roleName,
    isSuperAdmin: access.isSuperAdmin,
    access,
  };
}

export function createSessionToken(user: ServerUserRecord): string {
  const payload = {
    sub: user.id,
    jti: crypto.randomBytes(16).toString('hex'),
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(
  token: string
): { user: ServerUserRecord; jti: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payloadB64)
    .digest('base64url');
  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      jti?: string;
      exp?: number;
    };
    if (!decoded.sub || !decoded.jti || !decoded.exp) return null;
    if (decoded.exp < Date.now()) return null;
    if (revokedJtis.has(decoded.jti)) return null;

    const user = usersById.get(decoded.sub);
    if (!user || !user.isActive) return null;
    return { user, jti: decoded.jti };
  } catch {
    return null;
  }
}

export function revokeSessionJti(jti: string): void {
  revokedJtis.add(jti);
}

export function signupWithPassword(input: {
  name: unknown;
  identifier: unknown;
  password: unknown;
}): { user: ServerUserRecord; token: string } {
  const cleanName = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : '';
  if (cleanName.length < 2) {
    throw new Error('Please enter your full name (at least 2 characters).');
  }
  const password = typeof input.password === 'string' ? input.password : '';
  if (password.length < 6 || password.length > 128) {
    throw new Error('Password must be between 6 and 128 characters.');
  }

  const normalized = normalizeServerIdentifier(input.identifier);
  const existing = usersByEmail.get(normalized.authEmail);
  const grantedAdmin = isAuthorizedAdminEmail(normalized.authEmail);

  // Primary Admin first-run claiming rules
  if (normalized.authEmail === PRIMARY_ADMIN_EMAIL) {
    if (isEnvAdminPasswordConfigured()) {
      throw new Error('An account with this email already exists. Please use Login.');
    }
    if (existing && existing.passwordHash) {
      throw new Error('An account with this email already exists. Please switch to Login.');
    }
    if (existing) {
      existing.passwordHash = hashPassword(password);
      existing.displayName = cleanName;
      existing.role = 'admin';
      const token = createSessionToken(existing);
      return { user: existing, token };
    }

    const adminRecord: ServerUserRecord = {
      id: `usr-${crypto.randomBytes(10).toString('hex')}`,
      email: PRIMARY_ADMIN_EMAIL,
      displayContact: PRIMARY_ADMIN_EMAIL,
      displayName: cleanName,
      photoURL: '',
      role: 'admin',
      isActive: true,
      passwordHash: hashPassword(password),
      authProvider: 'password',
      createdAt: new Date().toISOString(),
    };
    usersById.set(adminRecord.id, adminRecord);
    usersByEmail.set(adminRecord.email, adminRecord);
    return { user: adminRecord, token: createSessionToken(adminRecord) };
  }

  if (existing) {
    throw new Error(
      'An account with this email or mobile number already exists. Please switch to Login.'
    );
  }

  const userRecord: ServerUserRecord = {
    id: `usr-${crypto.randomBytes(10).toString('hex')}`,
    email: normalized.authEmail,
    phone: normalized.phone,
    displayContact: normalized.displayContact,
    displayName: cleanName,
    photoURL: '',
    role: grantedAdmin ? 'admin' : 'user',
    isActive: true,
    passwordHash: hashPassword(password),
    authProvider: 'password',
    createdAt: new Date().toISOString(),
  };

  usersById.set(userRecord.id, userRecord);
  usersByEmail.set(userRecord.email, userRecord);
  return { user: userRecord, token: createSessionToken(userRecord) };
}

export function loginWithPassword(input: {
  identifier: unknown;
  password: unknown;
}): { user: ServerUserRecord; token: string } {
  const password = typeof input.password === 'string' ? input.password : '';
  if (!password) {
    throw new Error('Please enter your password.');
  }

  const normalized = normalizeServerIdentifier(input.identifier);

  // Primary Admin automatic recognition on Login
  if (normalized.authEmail === PRIMARY_ADMIN_EMAIL) {
    if (isEnvAdminPasswordConfigured()) {
      if (!verifyEnvAdminPassword(password)) {
        throw new Error('Invalid email/mobile number or password.');
      }
      let adminRec = usersByEmail.get(PRIMARY_ADMIN_EMAIL);
      if (!adminRec) {
        adminRec = {
          id: `usr-${crypto.randomBytes(10).toString('hex')}`,
          email: PRIMARY_ADMIN_EMAIL,
          displayContact: PRIMARY_ADMIN_EMAIL,
          displayName: 'Admin',
          photoURL: '',
          role: 'admin',
          isActive: true,
          authProvider: 'password',
          createdAt: new Date().toISOString(),
        };
        usersById.set(adminRec.id, adminRec);
        usersByEmail.set(adminRec.email, adminRec);
      } else {
        adminRec.role = 'admin';
      }
      return { user: adminRec, token: createSessionToken(adminRec) };
    }

    const existingAdmin = usersByEmail.get(PRIMARY_ADMIN_EMAIL);
    if (!existingAdmin || !existingAdmin.passwordHash) {
      if (password.length < 6 || password.length > 128) {
        throw new Error('Password must be between 6 and 128 characters.');
      }
      if (existingAdmin) {
        existingAdmin.passwordHash = hashPassword(password);
        existingAdmin.role = 'admin';
        return { user: existingAdmin, token: createSessionToken(existingAdmin) };
      }
      const claimedAdmin: ServerUserRecord = {
        id: `usr-${crypto.randomBytes(10).toString('hex')}`,
        email: PRIMARY_ADMIN_EMAIL,
        displayContact: PRIMARY_ADMIN_EMAIL,
        displayName: 'Admin',
        photoURL: '',
        role: 'admin',
        isActive: true,
        passwordHash: hashPassword(password),
        authProvider: 'password',
        createdAt: new Date().toISOString(),
      };
      usersById.set(claimedAdmin.id, claimedAdmin);
      usersByEmail.set(claimedAdmin.email, claimedAdmin);
      return { user: claimedAdmin, token: createSessionToken(claimedAdmin) };
    }
  }

  const user = usersByEmail.get(normalized.authEmail);
  if (!user) {
    throw new Error('Invalid email/mobile number or password. Please check your details or Sign Up.');
  }

  if (!user.passwordHash) {
    throw new Error('This account uses Google login. Please click "Continue with Google".');
  }

  if (!verifyPasswordHash(password, user.passwordHash)) {
    throw new Error('Invalid email/mobile number or password.');
  }

  if (!user.isActive) {
    throw new Error('This account has been deactivated.');
  }

  // Sync role automatically from RBAC employee registry or legacy allowlist
  const access = resolveServerUserAccess(user);
  user.role = access.isStaff ? 'admin' : 'user';

  return { user, token: createSessionToken(user) };
}

export async function loginWithGoogleIdToken(
  idToken: unknown
): Promise<{ user: ServerUserRecord; token: string }> {
  if (typeof idToken !== 'string' || idToken.trim().length < 20) {
    throw new Error('Missing or invalid Google sign-in token.');
  }
  const apiKey = readFirebaseApiKey();
  if (!apiKey) {
    throw new Error('Firebase configuration is unavailable on the server.');
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: idToken.trim() }),
    }
  );

  if (!response.ok) {
    throw new Error('Could not verify Google login token. Please try again.');
  }

  const data = (await response.json()) as {
    users?: Array<{
      localId?: string;
      email?: string;
      emailVerified?: boolean;
      displayName?: string;
      photoUrl?: string;
    }>;
  };
  const googleUser = data.users?.[0];
  if (!googleUser?.email || !googleUser?.localId) {
    throw new Error('Invalid Google account details returned.');
  }

  const email = googleUser.email.trim().toLowerCase();
  const hasAdminAccess = googleUser.emailVerified === true && isAuthorizedAdminEmail(email);
  const displayName = (googleUser.displayName || email.split('@')[0] || 'IPO Investor').slice(0, 120);
  const photoURL = (googleUser.photoUrl || '').slice(0, 500);

  let record = usersByEmail.get(email);
  if (!record) {
    record = {
      id: googleUser.localId,
      email,
      displayContact: email,
      displayName,
      photoURL,
      role: hasAdminAccess ? 'admin' : 'user',
      isActive: true,
      authProvider: 'google',
      createdAt: new Date().toISOString(),
    };
    usersById.set(record.id, record);
    usersByEmail.set(email, record);
  } else {
    record.displayName = displayName;
    if (photoURL) record.photoURL = photoURL;
    if (hasAdminAccess) record.role = 'admin';
  }

  return { user: record, token: createSessionToken(record) };
}

export function listAllServerUsers(): ServerUserRecord[] {
  return Array.from(usersById.values()).sort((a, b) => {
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function setServerUserRole(
  targetUid: string,
  newRole: 'admin' | 'user',
  actor: ServerUserRecord
): ServerUserRecord {
  const actorAccess = resolveServerUserAccess(actor);
  if (!actorAccess.isSuperAdmin) {
    throw new Error('Only Super Admin can toggle legacy Admin access.');
  }

  const target = usersById.get(targetUid);
  if (!target) {
    throw new Error('User not found.');
  }
  if (target.email === PRIMARY_ADMIN_EMAIL) {
    throw new Error('The primary Admin account cannot be modified.');
  }
  if (target.id === actor.id) {
    throw new Error('You cannot change your own Admin role.');
  }

  target.role = newRole;
  const emailLower = target.email.toLowerCase();
  const empKey = toEmployeeKey(emailLower);
  if (!emailLower.endsWith(`@${MOBILE_AUTH_DOMAIN}`)) {
    if (newRole === 'admin') {
      if (!authorizedAdminEmails.has(emailLower)) {
        authorizedAdminEmails.set(emailLower, {
          email: emailLower,
          addedBy: actor.displayContact || actor.email,
          addedAt: new Date().toISOString(),
        });
      }
      if (!employeesByKey.has(empKey)) {
        const now = new Date().toISOString();
        employeesByKey.set(empKey, {
          id: empKey,
          email: emailLower,
          full_name: target.displayName,
          department: 'Administration',
          role_id: 'admin',
          status: 'active',
          added_by: actor.displayContact || actor.email,
          uid: target.id,
          created_at: now,
          updated_at: now,
        });
      }
    } else {
      authorizedAdminEmails.delete(emailLower);
      employeesByKey.delete(empKey);
    }
  }

  return target;
}

export function updateServerUserProfile(
  userId: string,
  input: { displayName?: unknown; phone?: unknown; photoURL?: unknown }
): ServerUserRecord {
  const target = usersById.get(userId);
  if (!target) {
    throw new Error('User account not found.');
  }

  const cleanName =
    typeof input.displayName === 'string' ? input.displayName.trim().slice(0, 120) : '';
  if (cleanName.length < 2) {
    throw new Error('Please enter your full name (at least 2 characters).');
  }

  let cleanPhone: string | undefined = target.phone;
  if (input.phone !== undefined) {
    const rawPhone = typeof input.phone === 'string' ? input.phone.trim() : '';
    if (!rawPhone) {
      cleanPhone = undefined;
    } else {
      const digits = rawPhone.replace(/[\s\-()+]/g, '');
      if (!/^\d{10,15}$/.test(digits)) {
        throw new Error('Please enter a valid mobile number (10 to 15 digits).');
      }
      cleanPhone = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    }
  }

  let cleanPhotoUrl = target.photoURL;
  if (input.photoURL !== undefined) {
    const rawPhoto = typeof input.photoURL === 'string' ? input.photoURL.trim().slice(0, 500) : '';
    if (!rawPhoto) {
      cleanPhotoUrl = '';
    } else {
      try {
        const parsed = new URL(rawPhoto);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          throw new Error('Invalid protocol');
        }
        cleanPhotoUrl = parsed.toString();
      } catch {
        throw new Error('Profile photo URL must be a valid http(s) link.');
      }
    }
  }

  target.displayName = cleanName;
  target.phone = cleanPhone;
  target.photoURL = cleanPhotoUrl;
  if (cleanPhone && target.email.endsWith(`@${MOBILE_AUTH_DOMAIN}`)) {
    target.displayContact = cleanPhone.length === 10 ? `+91 ${cleanPhone}` : `+${cleanPhone}`;
  } else if (cleanPhone && !target.email.includes('@')) {
    target.displayContact = cleanPhone.length === 10 ? `+91 ${cleanPhone}` : `+${cleanPhone}`;
  }

  return target;
}

// =====================================================================
// Express Authorization Middlewares (Live RBAC Enforcement)
// =====================================================================

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ success: false, error: 'Please login to continue.' });
    return;
  }

  const verified = verifySessionToken(match[1].trim());
  if (!verified) {
    res.status(401).json({
      success: false,
      error: 'Your login session has expired. Please login again.',
    });
    return;
  }

  req.authUser = verified.user;
  req.authAccess = resolveServerUserAccess(verified.user);
  req.authJti = verified.jti;
  next();
}

export function requireStaff(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  requireAuth(req, res, () => {
    const access = req.authAccess || resolveServerUserAccess(req.authUser!);
    req.authAccess = access;
    if (!access.isStaff || access.status !== 'active') {
      res.status(403).json({
        success: false,
        error:
          access.status === 'inactive'
            ? 'Your employee account has been deactivated. Contact your Super Admin.'
            : 'Staff authorization required. Only active employees can access this resource.',
      });
      return;
    }
    next();
  });
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  requireStaff(req, res, next);
}

export function requireSuperAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  requireStaff(req, res, () => {
    if (!req.authAccess?.isSuperAdmin) {
      res.status(403).json({
        success: false,
        error: 'Super Admin authorization required for this action.',
      });
      return;
    }
    next();
  });
}

export function requirePermission(module: RBACModule, action: RBACAction) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    requireStaff(req, res, () => {
      const access = req.authAccess!;
      if (!hasPermission(access, module, action)) {
        res.status(403).json({
          success: false,
          error: `Access denied: your role (${access.roleName}) lacks "${action}" permission for ${module.replace(/_/g, ' ')}.`,
        });
        return;
      }
      next();
    });
  };
}

export function requireAnyPermission(checks: Array<[RBACModule, RBACAction]>) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    requireStaff(req, res, () => {
      const access = req.authAccess!;
      const allowed = checks.some(([mod, act]) => hasPermission(access, mod, act));
      if (!allowed) {
        res.status(403).json({
          success: false,
          error: `Access denied: your role (${access.roleName}) is not permitted to perform this operation.`,
        });
        return;
      }
      next();
    });
  };
}

function parseFirestorePermissionsField(
  fields: Record<string, unknown> | undefined
): Record<string, Record<string, boolean>> | null {
  const permMap = (fields?.permissions as { mapValue?: { fields?: Record<string, unknown> } })
    ?.mapValue?.fields;
  if (!permMap) return null;
  const out: Record<string, Record<string, boolean>> = {};
  for (const [modKey, modVal] of Object.entries(permMap)) {
    const actFields = (modVal as { mapValue?: { fields?: Record<string, unknown> } })?.mapValue
      ?.fields;
    if (!actFields) continue;
    out[modKey] = {};
    for (const [actKey, actVal] of Object.entries(actFields)) {
      out[modKey][actKey] = (actVal as { booleanValue?: boolean })?.booleanValue === true;
    }
  }
  return out;
}

async function verifyFirebaseStaffIdToken(
  idToken: string
): Promise<{ user: ServerUserRecord; access: EffectiveAccess } | null> {
  const fbCfg = readFirebaseConfig();
  if (!fbCfg?.apiKey) return null;

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbCfg.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  if (!lookupRes.ok) return null;

  const data = (await lookupRes.json().catch(() => null)) as {
    users?: Array<{
      localId?: string;
      email?: string;
      emailVerified?: boolean;
      displayName?: string;
      photoUrl?: string;
    }>;
  } | null;

  const fbUser = data?.users?.[0];
  if (!fbUser?.localId || !fbUser?.email || fbUser.emailVerified !== true) {
    return null;
  }

  const email = fbUser.email.trim().toLowerCase();
  const baseUser: ServerUserRecord = {
    id: fbUser.localId,
    email,
    displayContact: email,
    displayName: (fbUser.displayName || email.split('@')[0] || 'Staff').slice(0, 120),
    photoURL: (fbUser.photoUrl || '').slice(0, 500),
    role: 'admin',
    isActive: true,
    authProvider: 'google',
    createdAt: new Date().toISOString(),
  };

  if (email === PRIMARY_ADMIN_EMAIL) {
    return { user: baseUser, access: buildSuperAdminAccess() };
  }

  // Try Firestore /employees/{emailKey} -> /rbac_roles/{roleId}, fallback to legacy /admins & /authorized_admins
  if (fbCfg.projectId) {
    const dbId = fbCfg.firestoreDatabaseId || '(default)';
    const baseDocs = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      fbCfg.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents`;

    const fetchDoc = async (docPath: string): Promise<Record<string, unknown> | null> => {
      try {
        const resp = await fetch(`${baseDocs}/${docPath}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!resp.ok) return null;
        return (await resp.json().catch(() => null)) as Record<string, unknown> | null;
      } catch {
        return null;
      }
    };

    const emailKey = toAuthorizedAdminKey(email);
    const empDoc = await fetchDoc(`employees/${encodeURIComponent(emailKey)}`);
    if (empDoc) {
      const empFields = empDoc.fields as Record<string, { stringValue?: string }> | undefined;
      const status = empFields?.status?.stringValue || 'inactive';
      const roleId = empFields?.role_id?.stringValue || '';
      if (status !== 'active') {
        return null;
      }
      if (roleId === SUPER_ADMIN_ROLE_ID) {
        return { user: baseUser, access: buildSuperAdminAccess() };
      }
      const roleDoc = roleId ? await fetchDoc(`rbac_roles/${encodeURIComponent(roleId)}`) : null;
      if (roleDoc) {
        const roleFields = roleDoc.fields as Record<string, unknown> | undefined;
        const parsedPerms = parseFirestorePermissionsField(roleFields);
        const roleName =
          (roleFields?.name as { stringValue?: string })?.stringValue || roleId;
        const isSuper =
          (roleFields?.is_super_admin as { booleanValue?: boolean })?.booleanValue === true;
        return {
          user: baseUser,
          access: buildRoleEffectiveAccess(
            {
              id: roleId,
              name: roleName,
              description: '',
              is_system: false,
              is_super_admin: isSuper,
              permissions: sanitizePermissionsMatrix(parsedPerms),
              created_at: '',
              updated_at: '',
            },
            'active'
          ),
        };
      }
      const fallbackRole = getDefaultRoleById(roleId);
      if (fallbackRole) {
        return { user: baseUser, access: buildRoleEffectiveAccess(fallbackRole, 'active') };
      }
      return null;
    }

    const [adminDoc, authEmailDoc] = await Promise.all([
      fetchDoc(`admins/${encodeURIComponent(fbUser.localId)}`),
      fetchDoc(`authorized_admins/${encodeURIComponent(emailKey)}`),
    ]);
    if (adminDoc || authEmailDoc) {
      const adminRole = getDefaultRoleById('admin')!;
      return { user: baseUser, access: buildRoleEffectiveAccess(adminRole, 'active') };
    }
  }

  // Fallback to in-memory server registry
  const localAccess = resolveServerUserAccess(baseUser);
  if (localAccess.isStaff) {
    return { user: baseUser, access: localAccess };
  }

  return null;
}

/**
 * Accepts either a valid in-memory Express session token OR a live verified
 * Firebase Auth ID token belonging to an active staff member with required permission.
 */
export function requirePermissionFlexible(module: RBACModule, action: RBACAction) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      res.status(401).json({ success: false, error: 'Staff sign-in required.' });
      return;
    }

    const token = match[1].trim();
    const session = verifySessionToken(token);
    if (session) {
      const access = resolveServerUserAccess(session.user);
      if (!access.isStaff || !hasPermission(access, module, action)) {
        res.status(403).json({
          success: false,
          error: `Access denied: requires "${action}" permission on ${module.replace(/_/g, ' ')}.`,
        });
        return;
      }
      req.authUser = session.user;
      req.authAccess = access;
      req.authJti = session.jti;
      next();
      return;
    }

    try {
      const verified = await verifyFirebaseStaffIdToken(token);
      if (!verified || !hasPermission(verified.access, module, action)) {
        res.status(403).json({
          success: false,
          error: `Access denied: your account lacks "${action}" permission on ${module.replace(/_/g, ' ')}.`,
        });
        return;
      }
      req.authUser = verified.user;
      req.authAccess = verified.access;
      next();
    } catch {
      res.status(401).json({
        success: false,
        error: 'Unable to verify staff session. Please refresh and try again.',
      });
    }
  };
}

export async function requireAdminFlexible(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  return requirePermissionFlexible('ipo_management', 'view')(req, res, next);
}
