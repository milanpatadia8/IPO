// =====================================================================
// Full-Stack Express Server Core: src/server-app.ts
// Serves unified auth (Email/Mobile + Password and Google), public IPO
// catalog, authenticated End-User IPO applications, and Admin-only CRUD.
// =====================================================================

import 'dotenv/config';
import express, { Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ipoStore } from './lib/store';
import {
  AuthenticatedRequest,
  isAdminAccountClaimed,
  isEnvAdminPasswordConfigured,
  signupWithPassword,
  loginWithPassword,
  loginWithGoogleIdToken,
  revokeSessionJti,
  toPublicUserDTO,
  listAllServerUsers,
  setServerUserRole,
  updateServerUserProfile,
  listAuthorizedAdminEmails,
  authorizeAdminEmail,
  revokeAdminEmail,
  listServerRBACRoles,
  createServerRBACRole,
  updateServerRBACRole,
  deleteServerRBACRole,
  listServerEmployees,
  createServerEmployee,
  updateServerEmployee,
  deleteServerEmployee,
  requireAuth,
  requireSuperAdmin,
  requirePermission,
  requireAnyPermission,
  requirePermissionFlexible,
  verifySessionToken,
  resolveServerUserAccess,
} from './server-auth';
import { fetchFromIpoAlerts, getIpoAlertsQuotaStatus } from './server-ipoalerts';
import type {
  AnalyticsTimeRange,
  EditorialArticle,
  IPOCategory,
  IPOStatus,
  InvestorLotCategory,
  VisitorEvent,
  VisitorEventType,
  VisitorPlatform,
} from './types/ipo';
import { hasPermission } from './lib/rbac';
import {
  computeVisitorAnalyticsSummary,
  filterEventsByRange,
  sanitizeVisitorEventInput,
  VALID_VISITOR_EVENT_TYPES,
  VALID_VISITOR_PLATFORMS,
} from './lib/analytics-core';

interface ServerIPOApplication {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  ipoId: string;
  ipoSlug: string;
  companyName: string;
  category: IPOCategory;
  investorCategory: InvestorLotCategory;
  lots: number;
  shares: number;
  bidPrice: number;
  totalAmount: number;
  upiId: string;
  pan: string;
  status: 'submitted' | 'cancelled';
  created_at: string;
}

const applicationsStore: ServerIPOApplication[] = [];
const articlesStore: EditorialArticle[] = [];
const visitorEventsStore: VisitorEvent[] = [];
const MAX_VISITOR_EVENTS_IN_MEMORY = 5000;
const sitePagesOverrideStore = new Map<string, Record<string, unknown>>();
const serverSettings = {
  gmpStalenessHours: 24,
  subStalenessHours: 12,
  seeded: true,
};

const ALLOWED_INVESTOR_CATEGORIES = new Set<InvestorLotCategory>([
  'Retail',
  'Employee',
  'Shareholder',
  'sHNI',
  'bHNI',
  'QIB',
]);

export async function startServer(options?: { port?: number; skipStatic?: boolean }) {
  const app = express();
  const isProduction = process.env.NODE_ENV === 'production';
  const PORT =
    options?.port !== undefined
      ? options.port
      : isProduction
      ? process.env.PORT
        ? parseInt(process.env.PORT, 10)
        : 8080
      : 3000;
  const distDir = path.resolve(process.cwd(), 'dist');

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Health check
  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // -----------------------------------------------------------------
  // Unified Authentication Routes (/api/auth/*)
  // -----------------------------------------------------------------
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json({
      success: true,
      adminClaimed: isAdminAccountClaimed(),
      adminEnvConfigured: isEnvAdminPasswordConfigured(),
    });
  });

  app.post('/api/auth/signup', (req: Request, res: Response) => {
    try {
      const { name, identifier, password } = req.body || {};
      const result = signupWithPassword({ name, identifier, password });
      res.status(201).json({
        success: true,
        token: result.token,
        user: toPublicUserDTO(result.user),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to create account.';
      const statusCode = message.includes('already exists') || message.includes('already configured') ? 409 : 400;
      res.status(statusCode).json({ success: false, error: message });
    }
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    try {
      const { identifier, password } = req.body || {};
      const result = loginWithPassword({ identifier, password });
      res.json({
        success: true,
        token: result.token,
        user: toPublicUserDTO(result.user),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid login credentials.';
      res.status(401).json({ success: false, error: message });
    }
  });

  app.post('/api/auth/google', async (req: Request, res: Response) => {
    try {
      const { idToken } = req.body || {};
      const result = await loginWithGoogleIdToken(idToken);
      res.json({
        success: true,
        token: result.token,
        user: toPublicUserDTO(result.user),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google authentication failed.';
      res.status(401).json({ success: false, error: message });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      success: true,
      user: toPublicUserDTO(req.authUser!),
    });
  });

  app.put('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const { displayName, phone, photoURL } = req.body || {};
      const updated = updateServerUserProfile(req.authUser!.id, {
        displayName,
        phone,
        photoURL,
      });
      res.json({
        success: true,
        user: toPublicUserDTO(updated),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to update profile.';
      res.status(400).json({ success: false, error: message });
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authJti) {
      revokeSessionJti(req.authJti);
    }
    res.json({ success: true });
  });

  // -----------------------------------------------------------------
  // Public IPO Catalog Routes (No Login Required)
  // -----------------------------------------------------------------
  app.get('/api/ipos', (req: Request, res: Response) => {
    const status = typeof req.query.status === 'string' ? (req.query.status as IPOStatus | 'all') : undefined;
    const category = typeof req.query.category === 'string' ? (req.query.category as IPOCategory | 'all') : undefined;
    const exchange = typeof req.query.exchange === 'string' ? req.query.exchange : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const sort = typeof req.query.sort === 'string' ? (req.query.sort as any) : undefined;

    const ipos = ipoStore.getAllIPOs({ status, category, exchange, search, sort });
    res.json({ success: true, data: ipos });
  });

  app.get('/api/ipos/:slug', (req: Request, res: Response) => {
    const slug = String(req.params.slug || '').trim();
    const ipo = ipoStore.getIPOBySlug(slug);
    if (!ipo) {
      res.status(404).json({ success: false, error: 'IPO not found.' });
      return;
    }
    res.json({ success: true, data: ipo });
  });

  app.get('/api/summary', (_req: Request, res: Response) => {
    res.json({ success: true, data: ipoStore.getMarketSummary() });
  });

  app.get('/api/calendar', (_req: Request, res: Response) => {
    const all = ipoStore.getAllIPOs();
    const events: Array<{
      ipo_id: string;
      company_name: string;
      slug: string;
      category: IPOCategory;
      event_type: string;
      event_date: string;
      status: string;
    }> = [];

    all.forEach((ipo) => {
      const name = ipo.company?.name || ipo.slug;
      if (ipo.open_date)
        events.push({ ipo_id: ipo.id, company_name: name, slug: ipo.slug, category: ipo.category, event_type: 'Issue Opens', event_date: ipo.open_date, status: ipo.status });
      if (ipo.close_date)
        events.push({ ipo_id: ipo.id, company_name: name, slug: ipo.slug, category: ipo.category, event_type: 'Issue Closes', event_date: ipo.close_date, status: ipo.status });
      if (ipo.allotment_date)
        events.push({ ipo_id: ipo.id, company_name: name, slug: ipo.slug, category: ipo.category, event_type: 'Basis of Allotment', event_date: ipo.allotment_date, status: ipo.status });
      if (ipo.listing_date)
        events.push({ ipo_id: ipo.id, company_name: name, slug: ipo.slug, category: ipo.category, event_type: 'Exchange Listing', event_date: ipo.listing_date, status: ipo.status });
    });

    events.sort((a, b) => new Date(a.event_date).getTime() - new Date(b.event_date).getTime());
    res.json({ success: true, data: events });
  });

  // -----------------------------------------------------------------
  // Authenticated End-User IPO Applications (/api/applications/*)
  // -----------------------------------------------------------------
  app.get('/api/applications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.authUser!.id;
    const ipoId = typeof req.query.ipoId === 'string' ? req.query.ipoId.trim() : '';
    const mine = applicationsStore
      .filter((a) => a.userId === uid && (!ipoId || a.ipoId === ipoId))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    res.json({ success: true, data: mine });
  });

  app.post('/api/applications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const { ipoId, investorCategory, lots, upiId, pan } = req.body || {};
    const targetIpo = ipoStore.getIPOById(String(ipoId || ''));
    if (!targetIpo) {
      res.status(404).json({ success: false, error: 'Selected IPO not found.' });
      return;
    }

    const cat = String(investorCategory || 'Retail') as InvestorLotCategory;
    if (!ALLOWED_INVESTOR_CATEGORIES.has(cat)) {
      res.status(400).json({ success: false, error: 'Invalid investor category.' });
      return;
    }

    const cleanPan = String(pan || '').trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      res.status(400).json({ success: false, error: 'Please enter a valid 10-character PAN (e.g., ABCDE1234F).' });
      return;
    }

    const cleanUpi = String(upiId || '').trim();
    if (!/^[^\s@]+@[^\s@]+$/.test(cleanUpi) || cleanUpi.length > 120) {
      res.status(400).json({ success: false, error: 'Please enter a valid UPI ID (e.g., name@okaxis).' });
      return;
    }

    const categoryLimit = targetIpo.category_lot_limits?.[cat];
    const minLotsAllowed = categoryLimit?.min_lots ?? 1;
    const maxLotsAllowed = categoryLimit?.max_lots ?? 10000;
    const rawLots = Math.floor(Number(lots) || 0);
    if (rawLots < minLotsAllowed || rawLots > maxLotsAllowed) {
      res.status(400).json({
        success: false,
        error: categoryLimit?.max_lots
          ? `For ${cat}, please apply between ${minLotsAllowed} and ${maxLotsAllowed} lots.`
          : `For ${cat}, minimum application is ${minLotsAllowed} lot${minLotsAllowed > 1 ? 's' : ''}.`,
      });
      return;
    }

    const lotCount = rawLots;
    const lotSize = Math.max(1, Math.floor(Number(targetIpo.lot_size) || 1));
    const bidPrice = Number(targetIpo.price_band_max || targetIpo.issue_price || 1);
    const shares = lotCount * lotSize;
    const totalAmount = Number((shares * bidPrice).toFixed(2));

    const record: ServerIPOApplication = {
      id: `app-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      userId: user.id,
      userEmail: user.displayContact,
      userName: user.displayName,
      ipoId: targetIpo.id,
      ipoSlug: targetIpo.slug,
      companyName: targetIpo.company?.name || targetIpo.slug,
      category: targetIpo.category,
      investorCategory: cat,
      lots: lotCount,
      shares,
      bidPrice,
      totalAmount,
      upiId: cleanUpi,
      pan: cleanPan,
      status: 'submitted',
      created_at: new Date().toISOString(),
    };

    applicationsStore.unshift(record);
    res.status(201).json({ success: true, data: record });
  });

  app.patch('/api/applications/:id/cancel', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const appId = String(req.params.id || '');
    const record = applicationsStore.find((a) => a.id === appId);
    if (!record) {
      res.status(404).json({ success: false, error: 'Application not found.' });
      return;
    }
    if (record.userId !== user.id && user.role !== 'admin') {
      res.status(403).json({ success: false, error: 'You are not allowed to modify this application.' });
      return;
    }
    record.status = 'cancelled';
    res.json({ success: true, data: record });
  });

  // -----------------------------------------------------------------
  // Protected Staff Backend Routes (/api/admin/* — Granular RBAC)
  // -----------------------------------------------------------------
  app.post(
    '/api/admin/ipos',
    requirePermission('ipo_management', 'create'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
        const created = ipoStore.createIPO(req.body || {}, actor);
        res.status(201).json({ success: true, data: created });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to create IPO.',
        });
      }
    }
  );

  app.put(
    '/api/admin/ipos/:id',
    requirePermission('ipo_management', 'edit'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
        const updated = ipoStore.updateIPO(String(req.params.id || ''), req.body || {}, actor);
        if (!updated) {
          res.status(404).json({ success: false, error: 'IPO not found.' });
          return;
        }
        res.json({ success: true, data: updated });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to update IPO.',
        });
      }
    }
  );

  app.delete(
    '/api/admin/ipos/:id',
    requirePermission('ipo_management', 'delete'),
    (req: AuthenticatedRequest, res: Response) => {
      const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
      const deleted = ipoStore.deleteIPO(String(req.params.id || ''), actor);
      if (!deleted) {
        res.status(404).json({ success: false, error: 'IPO not found.' });
        return;
      }
      res.json({ success: true });
    }
  );

  app.post(
    '/api/admin/gmp',
    requirePermission('ipo_analysis', 'create'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
        const snapshot = ipoStore.addGMPSnapshot(req.body || {}, actor);
        res.status(201).json({ success: true, data: snapshot });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to add unlisted price observation.',
        });
      }
    }
  );

  app.delete(
    '/api/admin/gmp/:id',
    requirePermission('ipo_analysis', 'delete'),
    (req: AuthenticatedRequest, res: Response) => {
      const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
      const deleted = ipoStore.deleteGMPSnapshot(String(req.params.id || ''), actor);
      if (!deleted) {
        res.status(404).json({ success: false, error: 'Unlisted price observation not found.' });
        return;
      }
      res.json({ success: true });
    }
  );

  app.post(
    '/api/admin/subscriptions',
    requirePermission('subscription_data', 'create'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
        const snapshot = ipoStore.addSubscriptionSnapshot(req.body || {}, actor);
        res.status(201).json({ success: true, data: snapshot });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to add subscription.',
        });
      }
    }
  );

  app.post(
    '/api/admin/listings',
    requirePermission('ipo_analysis', 'create'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
        const result = ipoStore.recordListingResult(req.body || {}, actor);
        res.status(201).json({ success: true, data: result });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to record listing.',
        });
      }
    }
  );

  app.post(
    '/api/admin/import-csv',
    requireAnyPermission([
      ['ipo_management', 'create'],
      ['ipo_management', 'manage'],
    ]),
    (req: AuthenticatedRequest, res: Response) => {
      const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
      const { csvText, dryRun } = req.body || {};
      const result = ipoStore.importFromCSV(String(csvText || ''), actor, {
        dryRun: Boolean(dryRun),
      });
      res.json({ success: true, data: result });
    }
  );

  app.post(
    '/api/admin/feeds/sync',
    requireAnyPermission([
      ['ipo_management', 'create'],
      ['ipo_management', 'manage'],
    ]),
    (req: AuthenticatedRequest, res: Response) => {
      const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
      const { sourceId } = req.body || {};
      const run = ipoStore.syncProvider(String(sourceId || ''), actor);
      res.json({ success: true, data: run });
    }
  );

  app.get(
    '/api/admin/feeds',
    requireAnyPermission([
      ['ipo_management', 'view'],
      ['reports', 'view'],
    ]),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({
        success: true,
        data: {
          sources: ipoStore.getSources(),
          runs: ipoStore.getFeedRuns(),
        },
      });
    }
  );

  // -----------------------------------------------------------------
  // ipoalerts.in Server-Side Proxy (Free-Plan Optimized, RBAC-Protected)
  // Reads IPOALERTS_API_KEY exclusively from server process.env
  // -----------------------------------------------------------------
  app.get(
    '/api/admin/ipoalerts/status',
    requirePermissionFlexible('ipo_management', 'view'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({
        success: true,
        data: getIpoAlertsQuotaStatus(),
      });
    }
  );

  app.post(
    '/api/admin/ipoalerts/fetch',
    requirePermissionFlexible('ipo_management', 'create'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { status, type, page, limit, identifier, bypassCache, source, search, exchange } =
          req.body || {};
        const result = await fetchFromIpoAlerts({
          status,
          type,
          page,
          limit,
          identifier,
          bypassCache,
          source,
          search,
          exchange,
        });
        res.json({ success: true, data: result });
      } catch (err) {
        const statusCode =
          typeof (err as { statusCode?: unknown })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 500;
        const message =
          err instanceof Error ? err.message : 'Unable to fetch IPO data from ipoalerts.in.';
        res.status(statusCode).json({
          success: false,
          error: message,
          quota: getIpoAlertsQuotaStatus(),
        });
      }
    }
  );

  // -----------------------------------------------------------------
  // RBAC Roles & Employee Management Routes (/api/admin/rbac/*)
  // -----------------------------------------------------------------
  app.get(
    '/api/admin/rbac/roles',
    requireAnyPermission([
      ['employees', 'view'],
      ['website_settings', 'view'],
    ]),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: listServerRBACRoles() });
    }
  );

  app.post(
    '/api/admin/rbac/roles',
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const created = createServerRBACRole(req.body || {}, req.authUser!);
        ipoStore.recordAuditLog({
          admin_id: req.authUser!.id,
          admin_name: req.authUser!.displayName,
          action: 'CREATE_RBAC_ROLE',
          entity_type: 'rbac_role',
          entity_id: created.id,
          changes: { name: created.name, permissions: created.permissions },
        });
        res.status(201).json({ success: true, data: created });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to create role.',
        });
      }
    }
  );

  app.put(
    '/api/admin/rbac/roles/:roleId',
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const roleId = String(req.params.roleId || '');
        const updated = updateServerRBACRole(roleId, req.body || {}, req.authUser!);
        ipoStore.recordAuditLog({
          admin_id: req.authUser!.id,
          admin_name: req.authUser!.displayName,
          action: 'UPDATE_RBAC_ROLE',
          entity_type: 'rbac_role',
          entity_id: updated.id,
          changes: { name: updated.name, permissions: updated.permissions },
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to update role permissions.',
        });
      }
    }
  );

  app.delete(
    '/api/admin/rbac/roles/:roleId',
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const roleId = String(req.params.roleId || '');
        deleteServerRBACRole(roleId, req.authUser!);
        ipoStore.recordAuditLog({
          admin_id: req.authUser!.id,
          admin_name: req.authUser!.displayName,
          action: 'DELETE_RBAC_ROLE',
          entity_type: 'rbac_role',
          entity_id: roleId,
          changes: { deleted: true },
        });
        res.json({ success: true });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to delete role.',
        });
      }
    }
  );

  app.get(
    '/api/admin/rbac/employees',
    requirePermission('employees', 'view'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: listServerEmployees() });
    }
  );

  app.post(
    '/api/admin/rbac/employees',
    requireAnyPermission([
      ['employees', 'create'],
      ['employees', 'manage'],
    ]),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const created = createServerEmployee(req.body || {}, req.authUser!);
        ipoStore.recordAuditLog({
          admin_id: req.authUser!.id,
          admin_name: req.authUser!.displayName,
          action: 'CREATE_EMPLOYEE',
          entity_type: 'employee',
          entity_id: created.id,
          changes: { email: created.email, role_id: created.role_id, status: created.status },
        });
        res.status(201).json({ success: true, data: created });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create employee.';
        const status = /Only Super Admin|permission|cannot modify your own/i.test(msg) ? 403 : 400;
        res.status(status).json({ success: false, error: msg });
      }
    }
  );

  app.put(
    '/api/admin/rbac/employees/:id',
    requireAnyPermission([
      ['employees', 'edit'],
      ['employees', 'manage'],
    ]),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const employeeId = String(req.params.id || '');
        const updated = updateServerEmployee(employeeId, req.body || {}, req.authUser!);
        ipoStore.recordAuditLog({
          admin_id: req.authUser!.id,
          admin_name: req.authUser!.displayName,
          action: 'UPDATE_EMPLOYEE',
          entity_type: 'employee',
          entity_id: updated.id,
          changes: { email: updated.email, role_id: updated.role_id, status: updated.status },
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update employee.';
        const status = /Only Super Admin|permission|cannot modify or elevate/i.test(msg) ? 403 : 400;
        res.status(status).json({ success: false, error: msg });
      }
    }
  );

  app.delete(
    '/api/admin/rbac/employees/:id',
    requireAnyPermission([
      ['employees', 'delete'],
      ['employees', 'manage'],
    ]),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const employeeId = String(req.params.id || '');
        const removed = deleteServerEmployee(employeeId, req.authUser!);
        ipoStore.recordAuditLog({
          admin_id: req.authUser!.id,
          admin_name: req.authUser!.displayName,
          action: 'DELETE_EMPLOYEE',
          entity_type: 'employee',
          entity_id: employeeId,
          changes: { email: removed.email, role_id: removed.role_id },
        });
        res.json({ success: true });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete employee.';
        const status = /Only Super Admin|permission|cannot delete your own/i.test(msg) ? 403 : 400;
        res.status(status).json({ success: false, error: msg });
      }
    }
  );

  // -----------------------------------------------------------------
  // Articles & SEO Editorial Routes (/api/admin/articles)
  // -----------------------------------------------------------------
  app.get(
    '/api/admin/articles',
    requireAnyPermission([
      ['articles', 'view'],
      ['seo', 'view'],
    ]),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: articlesStore });
    }
  );

  app.post(
    '/api/admin/articles',
    requirePermission('articles', 'create'),
    (req: AuthenticatedRequest, res: Response) => {
      const access = req.authAccess!;
      const body = req.body || {};
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 220) : '';
      const content = typeof body.content === 'string' ? body.content.trim().slice(0, 20000) : '';
      if (title.length < 3 || content.length < 10) {
        res.status(400).json({
          success: false,
          error: 'Article title (min 3 chars) and content (min 10 chars) are required.',
        });
        return;
      }
      const requestedStatus = body.status === 'published' ? 'published' : body.status === 'in_review' ? 'in_review' : 'draft';
      if (requestedStatus === 'published' && !hasPermission(access, 'articles', 'publish')) {
        res.status(403).json({
          success: false,
          error: 'Your role does not have permission to publish articles directly.',
        });
        return;
      }
      const now = new Date().toISOString();
      const slug =
        (typeof body.slug === 'string' && body.slug.trim()) ||
        title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 120) ||
        `article-${Date.now()}`;

      const article: EditorialArticle = {
        id: `art-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        title,
        slug,
        category:
          body.category === 'ipo_review' ||
          body.category === 'research' ||
          body.category === 'market_update' ||
          body.category === 'seo_guide'
            ? body.category
            : 'research',
        summary: typeof body.summary === 'string' ? body.summary.trim().slice(0, 600) : '',
        content,
        seo_title: typeof body.seo_title === 'string' ? body.seo_title.trim().slice(0, 160) : '',
        seo_description:
          typeof body.seo_description === 'string' ? body.seo_description.trim().slice(0, 320) : '',
        seo_keywords:
          typeof body.seo_keywords === 'string' ? body.seo_keywords.trim().slice(0, 400) : '',
        related_ipo_slug:
          typeof body.related_ipo_slug === 'string' ? body.related_ipo_slug.trim().slice(0, 120) : '',
        status: requestedStatus,
        approval_status:
          requestedStatus === 'published' && hasPermission(access, 'articles', 'approve')
            ? 'approved'
            : 'pending',
        author_id: req.authUser!.id,
        author_name: req.authUser!.displayName,
        published_at: requestedStatus === 'published' ? now : undefined,
        created_at: now,
        updated_at: now,
      };
      articlesStore.unshift(article);
      ipoStore.recordAuditLog({
        admin_id: req.authUser!.id,
        admin_name: req.authUser!.displayName,
        action: 'CREATE_ARTICLE',
        entity_type: 'article',
        entity_id: article.id,
        changes: { title: article.title, status: article.status },
      });
      res.status(201).json({ success: true, data: article });
    }
  );

  app.put(
    '/api/admin/articles/:id',
    requireAnyPermission([
      ['articles', 'edit'],
      ['articles', 'publish'],
      ['articles', 'approve'],
      ['seo', 'edit'],
    ]),
    (req: AuthenticatedRequest, res: Response) => {
      const access = req.authAccess!;
      const idx = articlesStore.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ success: false, error: 'Article not found.' });
        return;
      }
      const existing = articlesStore[idx];
      const body = req.body || {};

      if (body.status === 'published' && existing.status !== 'published') {
        if (!hasPermission(access, 'articles', 'publish')) {
          res.status(403).json({
            success: false,
            error: 'Your role lacks "publish" permission for articles.',
          });
          return;
        }
      }
      if (body.approval_status && body.approval_status !== existing.approval_status) {
        if (!hasPermission(access, 'articles', 'approve')) {
          res.status(403).json({
            success: false,
            error: 'Your role lacks "approve" permission for articles.',
          });
          return;
        }
      }

      const canEditContent = hasPermission(access, 'articles', 'edit');
      const canEditSeo = hasPermission(access, 'seo', 'edit') || canEditContent;
      const now = new Date().toISOString();

      const updated: EditorialArticle = {
        ...existing,
        title:
          canEditContent && typeof body.title === 'string' && body.title.trim().length >= 3
            ? body.title.trim().slice(0, 220)
            : existing.title,
        summary:
          canEditContent && typeof body.summary === 'string'
            ? body.summary.trim().slice(0, 600)
            : existing.summary,
        content:
          canEditContent && typeof body.content === 'string' && body.content.trim().length >= 10
            ? body.content.trim().slice(0, 20000)
            : existing.content,
        seo_title:
          canEditSeo && typeof body.seo_title === 'string'
            ? body.seo_title.trim().slice(0, 160)
            : existing.seo_title,
        seo_description:
          canEditSeo && typeof body.seo_description === 'string'
            ? body.seo_description.trim().slice(0, 320)
            : existing.seo_description,
        seo_keywords:
          canEditSeo && typeof body.seo_keywords === 'string'
            ? body.seo_keywords.trim().slice(0, 400)
            : existing.seo_keywords,
        status:
          body.status === 'published' || body.status === 'draft' || body.status === 'in_review'
            ? body.status
            : existing.status,
        approval_status:
          body.approval_status === 'approved' ||
          body.approval_status === 'rejected' ||
          body.approval_status === 'pending'
            ? body.approval_status
            : existing.approval_status,
        approved_by:
          body.approval_status === 'approved' ? req.authUser!.displayName : existing.approved_by,
        published_at:
          body.status === 'published' && !existing.published_at ? now : existing.published_at,
        updated_at: now,
      };
      articlesStore[idx] = updated;
      ipoStore.recordAuditLog({
        admin_id: req.authUser!.id,
        admin_name: req.authUser!.displayName,
        action: 'UPDATE_ARTICLE',
        entity_type: 'article',
        entity_id: updated.id,
        changes: { title: updated.title, status: updated.status, approval_status: updated.approval_status },
      });
      res.json({ success: true, data: updated });
    }
  );

  app.delete(
    '/api/admin/articles/:id',
    requirePermission('articles', 'delete'),
    (req: AuthenticatedRequest, res: Response) => {
      const idx = articlesStore.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ success: false, error: 'Article not found.' });
        return;
      }
      const [removed] = articlesStore.splice(idx, 1);
      ipoStore.recordAuditLog({
        admin_id: req.authUser!.id,
        admin_name: req.authUser!.displayName,
        action: 'DELETE_ARTICLE',
        entity_type: 'article',
        entity_id: removed.id,
        changes: { title: removed.title },
      });
      res.json({ success: true });
    }
  );

  // -----------------------------------------------------------------
  // Super Admin-Only Website Page Editing (/api/admin/site-pages/:pageKey)
  // -----------------------------------------------------------------
  app.put(
    '/api/admin/site-pages/:pageKey',
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const pageKey = String(req.params.pageKey || '').trim();
      if (!pageKey || pageKey.length > 64) {
        res.status(400).json({ success: false, error: 'Invalid page key.' });
        return;
      }
      const saved = {
        ...(req.body || {}),
        page_key: pageKey,
        updated_at: new Date().toISOString(),
      };
      sitePagesOverrideStore.set(pageKey, saved);
      ipoStore.recordAuditLog({
        admin_id: req.authUser!.id,
        admin_name: req.authUser!.displayName,
        action: 'UPDATE_SITE_PAGE',
        entity_type: 'site_page',
        entity_id: pageKey,
        changes: { title: saved.title },
      });
      res.json({ success: true, data: saved });
    }
  );

  app.get(
    '/api/admin/audit',
    requirePermission('reports', 'view'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: ipoStore.getAuditLogs() });
    }
  );

  app.get(
    '/api/admin/users',
    requirePermission('employees', 'view'),
    (_req: AuthenticatedRequest, res: Response) => {
      const users = listAllServerUsers().map((u) => {
        const dto = toPublicUserDTO(u);
        return {
          id: u.id,
          email: u.displayContact,
          role: dto.role,
          rbac_role_id: dto.rbacRoleId,
          role_name: dto.roleName,
          is_super_admin: dto.isSuperAdmin,
          full_name: u.displayName,
          is_active: dto.isActive,
          created_at: u.createdAt,
        };
      });
      res.json({ success: true, data: users });
    }
  );

  app.patch(
    '/api/admin/users/:uid/role',
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const targetUid = String(req.params.uid || '');
        const role = req.body?.role === 'admin' ? 'admin' : 'user';
        const updated = setServerUserRole(targetUid, role, req.authUser!);
        ipoStore.recordAuditLog({
          admin_id: req.authUser!.id,
          admin_name: req.authUser!.displayName,
          action: 'SET_USER_ROLE',
          entity_type: 'user',
          entity_id: targetUid,
          changes: { role },
        });
        res.json({ success: true, data: toPublicUserDTO(updated) });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Unable to update role.',
        });
      }
    }
  );

  // Authorized Admin Emails (Super Admin only for mutations)
  app.get(
    '/api/admin/authorized-admins',
    requirePermission('employees', 'view'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: listAuthorizedAdminEmails() });
    }
  );

  app.post(
    '/api/admin/authorized-admins',
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const entry = authorizeAdminEmail(req.body?.email, req.authUser!);
        ipoStore.recordAuditLog({
          admin_id: req.authUser!.id,
          admin_name: req.authUser!.displayName,
          action: 'AUTHORIZE_ADMIN_EMAIL',
          entity_type: 'authorized_admin',
          entity_id: entry.email,
          changes: { email: entry.email },
        });
        res.status(201).json({ success: true, data: entry });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Unable to authorize admin email.',
        });
      }
    }
  );

  app.delete(
    '/api/admin/authorized-admins/:email',
    requireSuperAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const email = decodeURIComponent(String(req.params.email || ''));
        revokeAdminEmail(email, req.authUser!);
        ipoStore.recordAuditLog({
          admin_id: req.authUser!.id,
          admin_name: req.authUser!.displayName,
          action: 'REVOKE_ADMIN_EMAIL',
          entity_type: 'authorized_admin',
          entity_id: email,
          changes: { email },
        });
        res.json({ success: true });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Unable to revoke admin email.',
        });
      }
    }
  );

  // Client Data & Fees Paid Backend Routes (Reports module)
  app.get(
    '/api/admin/clients',
    requirePermission('reports', 'view'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: ipoStore.getAllClients() });
    }
  );

  app.post(
    '/api/admin/clients',
    requirePermission('reports', 'create'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
        const created = ipoStore.createClient(req.body || {}, actor);
        res.status(201).json({ success: true, data: created });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to create client record.',
        });
      }
    }
  );

  app.put(
    '/api/admin/clients/:id',
    requirePermission('reports', 'edit'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
        const updated = ipoStore.updateClient(String(req.params.id || ''), req.body || {}, actor);
        if (!updated) {
          res.status(404).json({ success: false, error: 'Client record not found.' });
          return;
        }
        res.json({ success: true, data: updated });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to update client record.',
        });
      }
    }
  );

  app.delete(
    '/api/admin/clients/:id',
    requirePermission('reports', 'delete'),
    (req: AuthenticatedRequest, res: Response) => {
      const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
      const deleted = ipoStore.deleteClient(String(req.params.id || ''), actor);
      if (!deleted) {
        res.status(404).json({ success: false, error: 'Client record not found.' });
        return;
      }
      res.json({ success: true });
    }
  );

  app.post(
    '/api/admin/clients/:id/payments',
    requirePermission('reports', 'edit'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
        const updated = ipoStore.addClientPayment(
          String(req.params.id || ''),
          req.body || {},
          actor
        );
        if (!updated) {
          res.status(404).json({ success: false, error: 'Client record not found.' });
          return;
        }
        res.status(201).json({ success: true, data: updated });
      } catch (err) {
        res.status(400).json({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to record payment.',
        });
      }
    }
  );

  app.delete(
    '/api/admin/clients/:id/payments/:paymentId',
    requirePermission('reports', 'delete'),
    (req: AuthenticatedRequest, res: Response) => {
      const actor = { id: req.authUser!.id, name: req.authUser!.displayName };
      const updated = ipoStore.deleteClientPayment(
        String(req.params.id || ''),
        String(req.params.paymentId || ''),
        actor
      );
      if (!updated) {
        res.status(404).json({ success: false, error: 'Client or payment record not found.' });
        return;
      }
      res.json({ success: true, data: updated });
    }
  );

  app.get(
    '/api/admin/applications',
    requirePermission('reports', 'view'),
    (_req: AuthenticatedRequest, res: Response) => {
      const sorted = [...applicationsStore].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      res.json({ success: true, data: sorted });
    }
  );

  app.get(
    '/api/admin/settings',
    requirePermission('website_settings', 'view'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: serverSettings });
    }
  );

  app.put(
    '/api/admin/settings',
    requirePermission('website_settings', 'edit'),
    (req: AuthenticatedRequest, res: Response) => {
      const gmp = Math.min(168, Math.max(1, Number(req.body?.gmpStalenessHours) || 24));
      const sub = Math.min(168, Math.max(1, Number(req.body?.subStalenessHours) || 12));
      serverSettings.gmpStalenessHours = gmp;
      serverSettings.subStalenessHours = sub;
      ipoStore.recordAuditLog({
        admin_id: req.authUser!.id,
        admin_name: req.authUser!.displayName,
        action: 'UPDATE_SETTINGS',
        entity_type: 'app_settings',
        entity_id: 'global',
        changes: { gmpStalenessHours: gmp, subStalenessHours: sub },
      });
      res.json({ success: true, data: serverSettings });
    }
  );

  // --- Visitor & Activity Analytics (Website + Installed App) ---
  app.post('/api/analytics/events', (req: Request, res: Response) => {
    // Optionally resolve authenticated user from Bearer token without trusting spoofed client IDs
    let serverOverride:
      | { userType: 'guest' | 'member' | 'staff'; userId?: string; actorLabel?: string }
      | undefined;

    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match) {
      const verified = verifySessionToken(match[1].trim());
      if (verified) {
        const access = resolveServerUserAccess(verified.user);
        serverOverride = {
          userType: access.isStaff ? 'staff' : 'member',
          userId: verified.user.id,
          actorLabel: verified.user.displayName || verified.user.displayContact,
        };
      }
    }

    if (!serverOverride) {
      serverOverride = { userType: 'guest' };
    }

    const sanitized = sanitizeVisitorEventInput(req.body, serverOverride);
    if (!sanitized) {
      res.status(400).json({
        success: false,
        error: 'Invalid visitor analytics event payload.',
      });
      return;
    }

    const existingIdx = visitorEventsStore.findIndex((e) => e.id === sanitized.id);
    if (existingIdx === -1) {
      visitorEventsStore.unshift(sanitized);
      if (visitorEventsStore.length > MAX_VISITOR_EVENTS_IN_MEMORY) {
        visitorEventsStore.length = MAX_VISITOR_EVENTS_IN_MEMORY;
      }
    }

    res.status(201).json({ success: true, data: { id: sanitized.id } });
  });

  app.get(
    '/api/admin/analytics',
    requirePermissionFlexible('reports', 'view'),
    (req: AuthenticatedRequest, res: Response) => {
      const rawRange = typeof req.query.range === 'string' ? req.query.range : '30d';
      const range: AnalyticsTimeRange =
        rawRange === '24h' || rawRange === '7d' || rawRange === '30d' || rawRange === 'all'
          ? rawRange
          : '30d';

      const platformFilter =
        typeof req.query.platform === 'string' &&
        VALID_VISITOR_PLATFORMS.includes(req.query.platform as VisitorPlatform)
          ? (req.query.platform as VisitorPlatform)
          : null;

      const eventTypeFilter =
        typeof req.query.event_type === 'string' &&
        VALID_VISITOR_EVENT_TYPES.includes(req.query.event_type as VisitorEventType)
          ? (req.query.event_type as VisitorEventType)
          : null;

      let filtered = filterEventsByRange(visitorEventsStore, range);
      if (platformFilter) {
        filtered = filtered.filter((e) => e.platform === platformFilter);
      }
      if (eventTypeFilter) {
        filtered = filtered.filter((e) => e.event_type === eventTypeFilter);
      }

      const summary = computeVisitorAnalyticsSummary(filtered, 'all');
      const limitParam = Math.min(1000, Math.max(10, Number(req.query.limit) || 250));
      const sortedEvents = [...filtered]
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .slice(0, limitParam);

      res.json({
        success: true,
        data: {
          range,
          events: sortedEvents,
          summary,
        },
      });
    }
  );

  // --- Technical SEO: /robots.txt, dynamic /sitemap.xml & Cache Headers ---
  const DEFAULT_CANONICAL_ORIGIN = 'https://ipoinsiders.ai.studio';

  const resolveRequestOrigin = (req: Request): string => {
    const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envUrl && /^https?:\/\//i.test(envUrl) && !/localhost|127\.0\.0\.1/i.test(envUrl)) {
      return envUrl;
    }
    const host = req.get('x-forwarded-host') || req.get('host') || '';
    const proto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
    if (host && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(host)) {
      return `${proto}://${host}`;
    }
    return DEFAULT_CANONICAL_ORIGIN;
  };

  let sitemapIpoCache: { fetchedAt: number; entries: Array<{ slug: string; lastmod: string }> } | null = null;

  const fetchPublishedIPOSlugsForSitemap = async (): Promise<
    Array<{ slug: string; lastmod: string }>
  > => {
    const now = Date.now();
    if (sitemapIpoCache && now - sitemapIpoCache.fetchedAt < 5 * 60 * 1000) {
      return sitemapIpoCache.entries;
    }

    const bySlug = new Map<string, string>();
    const todayIso = new Date().toISOString().slice(0, 10);

    // 1. Try Firestore public REST API (ipos with visibility == 'members' are publicly readable)
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
          projectId?: string;
          firestoreDatabaseId?: string;
        };
        if (cfg.projectId) {
          const dbId = cfg.firestoreDatabaseId || '(default)';
          const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
            cfg.projectId
          )}/databases/${encodeURIComponent(dbId)}/documents:runQuery`;
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          try {
            const resp = await fetch(queryUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                structuredQuery: {
                  from: [{ collectionId: 'ipos' }],
                  where: {
                    fieldFilter: {
                      field: { fieldPath: 'visibility' },
                      op: 'EQUAL',
                      value: { stringValue: 'members' },
                    },
                  },
                  select: {
                    fields: [{ fieldPath: 'slug' }, { fieldPath: 'updated_at' }],
                  },
                  limit: 500,
                },
              }),
            });
            if (resp.ok) {
              const rows = (await resp.json()) as Array<{
                document?: {
                  fields?: {
                    slug?: { stringValue?: string };
                    updated_at?: { stringValue?: string };
                  };
                  updateTime?: string;
                };
              }>;
              for (const row of rows) {
                const slug = row.document?.fields?.slug?.stringValue?.trim();
                if (!slug || !/^[a-z0-9-]+$/.test(slug)) continue;
                const updated =
                  row.document?.fields?.updated_at?.stringValue ||
                  row.document?.updateTime ||
                  todayIso;
                bySlug.set(slug, String(updated).slice(0, 10));
              }
            }
          } finally {
            clearTimeout(timer);
          }
        }
      }
    } catch {
      // Fall back to in-memory store silently
    }

    // 2. Include any IPOs in local server store
    for (const ipo of ipoStore.getAllIPOs()) {
      if (ipo.slug && !bySlug.has(ipo.slug)) {
        bySlug.set(ipo.slug, (ipo.updated_at || todayIso).slice(0, 10));
      }
    }

    const entries = Array.from(bySlug.entries()).map(([slug, lastmod]) => ({ slug, lastmod }));
    sitemapIpoCache = { fetchedAt: now, entries };
    return entries;
  };

  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  app.get('/robots.txt', (req: Request, res: Response) => {
    const origin = resolveRequestOrigin(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /api/',
        '',
        `Sitemap: ${origin}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', async (req: Request, res: Response) => {
    const origin = resolveRequestOrigin(req);
    const today = new Date().toISOString().slice(0, 10);

    const staticRoutes: Array<{ path: string; changefreq: string; priority: string }> = [
      { path: '/', changefreq: 'daily', priority: '1.0' },
      { path: '/ipo/ongoing', changefreq: 'hourly', priority: '0.95' },
      { path: '/ipo/upcoming', changefreq: 'daily', priority: '0.95' },
      { path: '/ipo/mainboard', changefreq: 'daily', priority: '0.9' },
      { path: '/ipo/sme', changefreq: 'daily', priority: '0.9' },
      { path: '/ipo/unlisted-price', changefreq: 'hourly', priority: '0.9' },
      { path: '/ipo/allotment', changefreq: 'daily', priority: '0.9' },
      { path: '/calendar', changefreq: 'daily', priority: '0.85' },
      { path: '/ipo/listed', changefreq: 'daily', priority: '0.85' },
      { path: '/about', changefreq: 'monthly', priority: '0.5' },
      { path: '/founders', changefreq: 'monthly', priority: '0.6' },
      { path: '/contact', changefreq: 'monthly', priority: '0.5' },
      { path: '/disclaimer', changefreq: 'monthly', priority: '0.4' },
      { path: '/terms', changefreq: 'monthly', priority: '0.4' },
      { path: '/privacy', changefreq: 'monthly', priority: '0.4' },
    ];

    const ipoEntries = await fetchPublishedIPOSlugsForSitemap();
    const urlNodes = [
      ...staticRoutes.map(
        (r) =>
          `  <url>\n    <loc>${escapeXml(origin + r.path)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`
      ),
      ...ipoEntries.map(
        (entry) =>
          `  <url>\n    <loc>${escapeXml(`${origin}/ipo/${entry.slug}`)}</loc>\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n  </url>`
      ),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes.join(
      '\n'
    )}\n</urlset>`;

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(xml);
  });

  // Route-level SEO metadata dictionary for production HTML delivery
  const ROUTE_SEO_META: Record<string, { title: string; description: string; robots?: string }> = {
    '/': {
      title: 'IPO Insiders – Upcoming IPOs, Live Subscription Status, Calendar & Unlisted Price',
      description:
        'Track live Indian Mainboard & SME IPOs on NSE and BSE — upcoming IPO calendar, live QIB/NII/Retail subscription status, indicative unlisted prices, and allotment status.',
    },
    '/ipo/ongoing': {
      title: 'Open IPOs Today & Live IPO Subscription Status | IPO Insiders',
      description:
        'Live bidding dashboard for currently open Mainboard & SME IPOs in India. Track real-time QIB, NII, Retail subscription multiples, price bands, lot sizes, and closing dates.',
    },
    '/ipo/upcoming': {
      title: 'Upcoming IPOs in India – Mainboard & SME Pipeline | IPO Insiders',
      description:
        'Explore upcoming Mainboard and SME IPOs on NSE and BSE. View expected open dates, price bands, lot sizes, issue sizes, and SEBI DRHP/RHP filings.',
    },
    '/ipo/mainboard': {
      title: 'Mainboard IPOs India – Live, Upcoming & Listed NSE/BSE Issues | IPO Insiders',
      description:
        'Complete tracker for Indian Mainboard IPOs listed on NSE and BSE. Compare price bands, minimum retail investment, live subscription demand, and listing gains.',
    },
    '/ipo/sme': {
      title: 'SME IPOs India – NSE Emerge & BSE SME Issues | IPO Insiders',
      description:
        'Dedicated SME IPO tracker covering NSE Emerge and BSE SME offerings. Monitor lot sizes, minimum investment, live subscription status, and indicative unlisted prices.',
    },
    '/ipo/unlisted-price': {
      title: 'IPO Unlisted Price & Indicative Listing Estimates | IPO Insiders',
      description:
        'Track unofficial indicative unlisted share prices and estimated listing ranges for active and upcoming Indian Mainboard & SME IPOs with clear source disclosures.',
    },
    '/ipo/listed': {
      title: 'Recently Listed IPOs & Listing Day Performance India | IPO Insiders',
      description:
        'Review verified NSE and BSE IPO listing gains, issue price vs. listing debut price, and historical performance across Mainboard and SME public issues.',
    },
    '/ipo/allotment': {
      title: 'IPO Allotment Status Check – Link Intime, KFinTech & Bigshare | IPO Insiders',
      description:
        'Check Indian IPO allotment status by PAN or Application Number. Direct official links to KFinTech, MUFG Link Intime, Bigshare, and Maashitla registrar portals.',
    },
    '/calendar': {
      title: 'IPO Calendar India – Open, Close, Allotment & Listing Dates | IPO Insiders',
      description:
        'Chronological Indian IPO calendar featuring Mainboard & SME issue opening dates, closing deadlines, basis of allotment, refund, demat credit, and NSE/BSE listing dates.',
    },
    '/watchlist': {
      title: 'Saved IPO Watchlist & Milestone Alerts | IPO Insiders',
      description:
        'Manage your saved Indian IPOs and customize reminders for open dates, live subscription status, allotment announcements, and listing debuts.',
    },
    '/about': {
      title: 'About IPO Insiders & Data Verification Methodology | IPO Insiders',
      description:
        'Learn how IPO Insiders compiles official NSE, BSE, SEBI DRHP/RHP, and registrar disclosures separately from unofficial indicative unlisted price references.',
    },
    '/founders': {
      title: 'Our Founders – Leadership & Governance | IPO Insiders',
      description:
        'Meet the founders behind IPO Insiders and explore the leadership and source-verification discipline powering our Indian primary-market intelligence platform.',
    },
    '/contact': {
      title: 'Contact IPO Insiders – Data Corrections & Support | IPO Insiders',
      description:
        'Reach the IPO Insiders editorial team for IPO data corrections, registrar link updates, or platform feedback.',
    },
    '/disclaimer': {
      title: 'SEBI Compliance & Financial Disclaimer | IPO Insiders',
      description:
        'Read the IPO Insiders SEBI compliance notice, financial disclaimer, and risk disclosures regarding IPO data and indicative unlisted prices.',
    },
    '/terms': {
      title: 'Terms & Conditions of Use | IPO Insiders',
      description: 'Terms and conditions governing the use of the IPO Insiders platform and data tools.',
    },
    '/privacy': {
      title: 'Privacy Policy | IPO Insiders',
      description: 'How IPO Insiders handles user account information, watchlists, and local browser PAN storage.',
    },
  };

  const escapeHtmlAttr = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const injectRouteSEO = (html: string, reqPath: string, origin: string): string => {
    const cleanPath = reqPath.split('?')[0].replace(/\/+$/, '') || '/';
    const isAdminPath = cleanPath === '/admin' || cleanPath.startsWith('/admin/');
    const canonical = cleanPath === '/' ? `${origin}/` : `${origin}${cleanPath}`;

    let meta = ROUTE_SEO_META[cleanPath];
    if (!meta && isAdminPath) {
      meta = {
        title: 'Admin Console | IPO Insiders',
        description: 'Authorized IPO Insiders administration dashboard.',
        robots: 'noindex, nofollow',
      };
    } else if (!meta && cleanPath.startsWith('/ipo/')) {
      const slug = cleanPath.replace('/ipo/', '');
      const readableName = slug
        .split('-')
        .filter(Boolean)
        .map((w) => (w.toLowerCase() === 'ipo' ? 'IPO' : w.charAt(0).toUpperCase() + w.slice(1)))
        .join(' ');
      meta = {
        title: `${readableName} – Price Band, Dates, Subscription & Allotment | IPO Insiders`,
        description: `Complete details for ${readableName} including open & close dates, price band, lot size, minimum investment, live subscription status, and registrar allotment check.`,
      };
    } else if (!meta) {
      meta = ROUTE_SEO_META['/'];
    }

    const safeTitle = escapeHtmlAttr(meta.title);
    const safeDesc = escapeHtmlAttr(meta.description);
    const safeCanonical = escapeHtmlAttr(canonical);
    const safeRobots = escapeHtmlAttr(
      meta.robots || 'index, follow, max-snippet:-1, max-image-preview:large'
    );

    return html
      .replace(/<title>[^<]*<\/title>/i, `<title>${safeTitle}</title>`)
      .replace(
        /<meta\s+name="description"[^>]*>/i,
        `<meta name="description" content="${safeDesc}" />`
      )
      .replace(
        /<meta\s+name="robots"[^>]*>/i,
        `<meta name="robots" content="${safeRobots}" />`
      )
      .replace(
        /<link\s+rel="canonical"[^>]*>/i,
        `<link rel="canonical" href="${safeCanonical}" />`
      )
      .replace(
        /<meta\s+property="og:title"[^>]*>/i,
        `<meta property="og:title" content="${safeTitle}" />`
      )
      .replace(
        /<meta\s+property="og:description"[^>]*>/i,
        `<meta property="og:description" content="${safeDesc}" />`
      )
      .replace(
        /<meta\s+property="og:url"[^>]*>/i,
        `<meta property="og:url" content="${safeCanonical}" />`
      )
      .replace(
        /<meta\s+name="twitter:title"[^>]*>/i,
        `<meta name="twitter:title" content="${safeTitle}" />`
      )
      .replace(
        /<meta\s+name="twitter:description"[^>]*>/i,
        `<meta name="twitter:description" content="${safeDesc}" />`
      );
  };

  // --- Vite Dev Middleware or Static Production Serving ---
  if (!options?.skipStatic) {
    if (isProduction) {
      app.use(
        '/assets',
        express.static(path.resolve(distDir, 'assets'), {
          maxAge: '1y',
          immutable: true,
        })
      );
      app.use(express.static(distDir, { index: false }));
      const indexHtmlPath = path.resolve(distDir, 'index.html');
      const baseIndexHtml = fs.existsSync(indexHtmlPath)
        ? fs.readFileSync(indexHtmlPath, 'utf-8')
        : '';

      app.get('*', (req: Request, res: Response) => {
        if (!baseIndexHtml) {
          res.sendFile(indexHtmlPath);
          return;
        }
        const origin = resolveRequestOrigin(req);
        const html = injectRouteSEO(baseIndexHtml, req.path || '/', origin);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
        res.send(html);
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  return new Promise<import('http').Server>((resolve) => {
    const server = app.listen(PORT, '0.0.0.0', () => {
      if (!options?.skipStatic) {
        console.log(`[IPO Insiders] Server running on http://0.0.0.0:${PORT} (Production: ${isProduction})`);
      }
      resolve(server);
    });
  });
}
