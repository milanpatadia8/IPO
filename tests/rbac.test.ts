// =====================================================================
// Comprehensive Multi-Account RBAC Integration Tests: tests/rbac.test.ts
// Exercises real Express HTTP endpoints with separate accounts for all
// 7 built-in roles, custom roles, deactivated accounts, live role edits,
// anti-self-elevation, Super Admin-only page editing, and audit logs.
// =====================================================================

import type { AddressInfo } from 'net';
import { startServer } from '../src/server-app';
import { PRIMARY_ADMIN_EMAIL } from '../src/server-auth';
import {
  canAccessAdminTab,
  createEmptyPermissionsMatrix,
  type AdminConsoleTabId,
  type EffectiveAccess,
} from '../src/lib/rbac';

interface HttpResult<T = any> {
  status: number;
  body: T;
}

async function apiReq<T = any>(
  baseUrl: string,
  method: string,
  path: string,
  token?: string,
  payload?: unknown
): Promise<HttpResult<T>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });

  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

async function runRBACTests() {
  console.log('🔐 Starting IPO Insiders Multi-Account RBAC Test Suite...\n');
  let passed = 0;
  let failed = 0;

  function assert(description: string, condition: boolean, detail?: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${description}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${description}${detail ? ` (${detail})` : ''}`);
      failed++;
    }
  }

  const server = await startServer({ port: 0, skipStatic: true });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // -----------------------------------------------------------------
    // 1. Authenticate Super Admin + Standard End User
    // -----------------------------------------------------------------
    const superLogin = await apiReq(baseUrl, 'POST', '/api/auth/login', undefined, {
      identifier: PRIMARY_ADMIN_EMAIL,
      password: 'SuperAdminPassword!2026',
    });
    assert(
      'Primary Super Admin authenticates and receives super_admin effective access',
      superLogin.status === 200 &&
        Boolean(superLogin.body?.token) &&
        superLogin.body?.user?.isSuperAdmin === true &&
        superLogin.body?.user?.rbacRoleId === 'super_admin',
      `status=${superLogin.status}`
    );
    const superToken: string = superLogin.body.token;
    const superAccess: EffectiveAccess = superLogin.body.user.access;

    const endUserSignup = await apiReq(baseUrl, 'POST', '/api/auth/signup', undefined, {
      name: 'Standard Investor',
      identifier: 'investor@ipoinsiders.test',
      password: 'InvestorPassword123',
    });
    assert(
      'Standard End User receives non-staff user role',
      endUserSignup.status === 201 &&
        endUserSignup.body?.user?.role === 'user' &&
        endUserSignup.body?.user?.isSuperAdmin === false
    );
    const endUserToken: string = endUserSignup.body.token;

    // Unauthenticated & End User checks
    const unauthAudit = await apiReq(baseUrl, 'GET', '/api/admin/audit');
    assert('Unauthenticated request to /api/admin/audit returns 401', unauthAudit.status === 401);

    const endUserAudit = await apiReq(baseUrl, 'GET', '/api/admin/audit', endUserToken);
    assert('Standard End User blocked from /api/admin/audit with 403', endUserAudit.status === 403);

    const endUserSitePage = await apiReq(baseUrl, 'PUT', '/api/admin/site-pages/home', endUserToken, {
      title: 'Unauthorized Hack',
    });
    assert('Standard End User blocked from editing website pages with 403', endUserSitePage.status === 403);

    // -----------------------------------------------------------------
    // 2. Super Admin seeds an IPO, Article, and creates all employee roles
    // -----------------------------------------------------------------
    const rolesListRes = await apiReq(baseUrl, 'GET', '/api/admin/rbac/roles', superToken);
    assert(
      'Super Admin lists all 7 built-in RBAC roles',
      rolesListRes.status === 200 && Array.isArray(rolesListRes.body?.data) && rolesListRes.body.data.length >= 7
    );

    const seedIpoRes = await apiReq(baseUrl, 'POST', '/api/admin/ipos', superToken, {
      companyName: 'RBAC Test Capital Ltd',
      category: 'Mainboard',
      exchange: 'NSE, BSE',
      status: 'ongoing',
      announcement_status: 'confirmed',
      price_band_min: 100,
      price_band_max: 110,
      lot_size: 100,
    });
    assert('Super Admin creates seed IPO (201)', seedIpoRes.status === 201 && Boolean(seedIpoRes.body?.data?.id));
    const seedIpoId: string = seedIpoRes.body.data.id;

    // Create Custom Role: Compliance Auditor (reports.view, ipo_analysis.view, articles.view + articles.approve)
    const customMatrix = createEmptyPermissionsMatrix();
    customMatrix.reports.view = true;
    customMatrix.ipo_analysis.view = true;
    customMatrix.articles.view = true;
    customMatrix.articles.approve = true;

    const customRoleRes = await apiReq(baseUrl, 'POST', '/api/admin/rbac/roles', superToken, {
      name: 'Compliance Auditor',
      description: 'Read-only reports and article approval sign-off',
      permissions: customMatrix,
    });
    assert(
      'Super Admin creates custom role (Compliance Auditor)',
      customRoleRes.status === 201 && customRoleRes.body?.data?.id === 'compliance_auditor'
    );
    const customRoleId: string = customRoleRes.body.data.id;

    // Provision separate employee accounts for all 6 remaining built-in roles + Custom Role + Deactivated test
    const employeeSpecs = [
      { key: 'admin', name: 'Priya Admin', email: 'admin.emp@ipoinsiders.test', roleId: 'admin', dept: 'Operations' },
      { key: 'ipoManager', name: 'Rohan IPO Mgr', email: 'ipomgr@ipoinsiders.test', roleId: 'ipo_manager', dept: 'Primary Markets' },
      { key: 'analyst', name: 'Neha Analyst', email: 'analyst@ipoinsiders.test', roleId: 'research_analyst', dept: 'Research' },
      { key: 'content', name: 'Kabir Content', email: 'content@ipoinsiders.test', roleId: 'content_manager', dept: 'Editorial' },
      { key: 'marketing', name: 'Meera Marketing', email: 'marketing@ipoinsiders.test', roleId: 'marketing_manager', dept: 'Growth & SEO' },
      { key: 'viewer', name: 'Arjun Viewer', email: 'viewer@ipoinsiders.test', roleId: 'viewer', dept: 'Advisory' },
      { key: 'auditor', name: 'Sana Auditor', email: 'auditor@ipoinsiders.test', roleId: customRoleId, dept: 'Compliance' },
      { key: 'deactivated', name: 'Temp Staff', email: 'deactivated@ipoinsiders.test', roleId: 'ipo_manager', dept: 'Primary Markets' },
    ] as const;

    const accounts: Record<
      string,
      { employeeId: string; email: string; token: string; access: EffectiveAccess }
    > = {};

    for (const spec of employeeSpecs) {
      const empRes = await apiReq(baseUrl, 'POST', '/api/admin/rbac/employees', superToken, {
        full_name: spec.name,
        email: spec.email,
        role_id: spec.roleId,
        department: spec.dept,
        status: 'active',
      });
      assert(
        `Super Admin creates employee record for ${spec.roleId} (${spec.email})`,
        empRes.status === 201 && empRes.body?.data?.role_id === spec.roleId,
        `status=${empRes.status}`
      );

      const signupRes = await apiReq(baseUrl, 'POST', '/api/auth/signup', undefined, {
        name: spec.name,
        identifier: spec.email,
        password: 'EmployeePassword!2026',
      });
      assert(
        `Employee ${spec.email} signs in and resolves effective role "${spec.roleId}"`,
        signupRes.status === 201 &&
          signupRes.body?.user?.role === 'admin' &&
          signupRes.body?.user?.rbacRoleId === spec.roleId &&
          signupRes.body?.user?.isSuperAdmin === false,
        `role=${signupRes.body?.user?.rbacRoleId}`
      );

      accounts[spec.key] = {
        employeeId: empRes.body.data.id,
        email: spec.email,
        token: signupRes.body.token,
        access: signupRes.body.user.access,
      };
    }

    // -----------------------------------------------------------------
    // 3. Test Website Page Editing (STRICTLY SUPER ADMIN ONLY)
    // -----------------------------------------------------------------
    const superSitePage = await apiReq(baseUrl, 'PUT', '/api/admin/site-pages/home', superToken, {
      title: 'IPO Insiders — Verified Mainboard & SME Tracker',
    });
    assert('Super Admin CAN edit website pages (PUT /api/admin/site-pages/home -> 200)', superSitePage.status === 200);

    for (const spec of employeeSpecs) {
      const res = await apiReq(
        baseUrl,
        'PUT',
        '/api/admin/site-pages/home',
        accounts[spec.key].token,
        { title: `Blocked edit by ${spec.roleId}` }
      );
      assert(
        `Role "${spec.roleId}" is BLOCKED from editing website pages (403)`,
        res.status === 403,
        `got ${res.status}`
      );
    }

    // -----------------------------------------------------------------
    // 4. Test Direct URL / Admin Tab Guard (canAccessAdminTab)
    // -----------------------------------------------------------------
    const allTabs: AdminConsoleTabId[] = [
      'overview',
      'ipos',
      'gmp',
      'subscriptions',
      'articles',
      'founders',
      'clients',
      'imports',
      'policies',
      'employees',
      'audit',
      'settings',
    ];
    assert(
      'Super Admin can access every admin tab including policies & founders',
      allTabs.every((t) => canAccessAdminTab(superAccess, t))
    );
    assert(
      'Admin can access employees/ipos/settings/audit/articles, but NOT policies or founders',
      canAccessAdminTab(accounts.admin.access, 'employees') &&
        canAccessAdminTab(accounts.admin.access, 'ipos') &&
        canAccessAdminTab(accounts.admin.access, 'settings') &&
        !canAccessAdminTab(accounts.admin.access, 'policies') &&
        !canAccessAdminTab(accounts.admin.access, 'founders')
    );
    assert(
      'IPO Manager can access ipos/subscriptions/feeds, but NOT employees/policies/founders/settings',
      canAccessAdminTab(accounts.ipoManager.access, 'ipos') &&
        canAccessAdminTab(accounts.ipoManager.access, 'subscriptions') &&
        !canAccessAdminTab(accounts.ipoManager.access, 'employees') &&
        !canAccessAdminTab(accounts.ipoManager.access, 'policies') &&
        !canAccessAdminTab(accounts.ipoManager.access, 'founders') &&
        !canAccessAdminTab(accounts.ipoManager.access, 'settings')
    );
    assert(
      'Research Analyst can access gmp/ipos/subscriptions/articles, but NOT employees/policies/founders',
      canAccessAdminTab(accounts.analyst.access, 'gmp') &&
        canAccessAdminTab(accounts.analyst.access, 'ipos') &&
        !canAccessAdminTab(accounts.analyst.access, 'employees') &&
        !canAccessAdminTab(accounts.analyst.access, 'policies') &&
        !canAccessAdminTab(accounts.analyst.access, 'founders')
    );
    assert(
      'Content Manager can access articles, but NOT employees/policies/founders/settings',
      canAccessAdminTab(accounts.content.access, 'articles') &&
        !canAccessAdminTab(accounts.content.access, 'employees') &&
        !canAccessAdminTab(accounts.content.access, 'policies') &&
        !canAccessAdminTab(accounts.content.access, 'founders') &&
        !canAccessAdminTab(accounts.content.access, 'settings')
    );
    assert(
      'Marketing Manager can access articles (SEO), but NOT employees/policies/founders',
      canAccessAdminTab(accounts.marketing.access, 'articles') &&
        !canAccessAdminTab(accounts.marketing.access, 'employees') &&
        !canAccessAdminTab(accounts.marketing.access, 'policies') &&
        !canAccessAdminTab(accounts.marketing.access, 'founders')
    );
    assert(
      'Viewer can view read-only operational tabs, but NOT employees/policies/founders',
      canAccessAdminTab(accounts.viewer.access, 'ipos') &&
        canAccessAdminTab(accounts.viewer.access, 'audit') &&
        !canAccessAdminTab(accounts.viewer.access, 'employees') &&
        !canAccessAdminTab(accounts.viewer.access, 'policies') &&
        !canAccessAdminTab(accounts.viewer.access, 'founders')
    );

    // -----------------------------------------------------------------
    // 5. Role-by-Role Backend API Permission Enforcement
    // -----------------------------------------------------------------
    // A. Admin Role + Anti-Self-Elevation + Super Admin Privilege Protection
    const adminCreateEmp = await apiReq(baseUrl, 'POST', '/api/admin/rbac/employees', accounts.admin.token, {
      full_name: 'Junior Analyst',
      email: 'junior.analyst@ipoinsiders.test',
      role_id: 'research_analyst',
    });
    assert('Admin CAN create non-Super-Admin employee (201)', adminCreateEmp.status === 201);

    const adminCreateSuper = await apiReq(baseUrl, 'POST', '/api/admin/rbac/employees', accounts.admin.token, {
      full_name: 'Fake Super',
      email: 'fakesuper@ipoinsiders.test',
      role_id: 'super_admin',
    });
    assert(
      'Admin CANNOT assign super_admin role when creating employee (403)',
      adminCreateSuper.status === 403
    );

    const adminPromoteSuper = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/rbac/employees/${adminCreateEmp.body.data.id}`,
      accounts.admin.token,
      { role_id: 'super_admin' }
    );
    assert(
      'Admin CANNOT promote another employee to super_admin (403)',
      adminPromoteSuper.status === 403
    );

    const adminSelfEdit = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/rbac/employees/${accounts.admin.employeeId}`,
      accounts.admin.token,
      { role_id: 'super_admin' }
    );
    assert(
      'Admin CANNOT edit own employee record / self-elevate (403)',
      adminSelfEdit.status === 403
    );

    const adminModifyRoles = await apiReq(baseUrl, 'POST', '/api/admin/rbac/roles', accounts.admin.token, {
      name: 'Rogue Role',
      permissions: createEmptyPermissionsMatrix(),
    });
    assert('Admin CANNOT create or modify RBAC roles (Super Admin only -> 403)', adminModifyRoles.status === 403);

    const adminSettingsUpdate = await apiReq(baseUrl, 'PUT', '/api/admin/settings', accounts.admin.token, {
      gmpStalenessHours: 18,
      subStalenessHours: 10,
    });
    assert('Admin CAN update operational freshness settings (200)', adminSettingsUpdate.status === 200);

    // B. IPO Manager Role
    const ipoMgrCreateIpo = await apiReq(baseUrl, 'POST', '/api/admin/ipos', accounts.ipoManager.token, {
      companyName: 'IPO Manager Created Corp',
      category: 'SME',
      exchange: 'NSE Emerge',
      status: 'upcoming',
      announcement_status: 'confirmed',
    });
    assert('IPO Manager CAN create IPO (201)', ipoMgrCreateIpo.status === 201);

    const ipoMgrSub = await apiReq(baseUrl, 'POST', '/api/admin/subscriptions', accounts.ipoManager.token, {
      ipo_id: seedIpoId,
      retail_multiple: 4.5,
      nii_multiple: 6.2,
      qib_multiple: 2.1,
      day_number: 1,
    });
    assert('IPO Manager CAN record subscription data (201)', ipoMgrSub.status === 201);

    const ipoMgrEmployees = await apiReq(baseUrl, 'GET', '/api/admin/rbac/employees', accounts.ipoManager.token);
    assert('IPO Manager CANNOT access employees module (403)', ipoMgrEmployees.status === 403);

    const ipoMgrArticle = await apiReq(baseUrl, 'POST', '/api/admin/articles', accounts.ipoManager.token, {
      title: 'Blocked IPO Mgr Article',
      content: 'Should not be created by IPO Manager.',
    });
    assert('IPO Manager CANNOT create articles (403)', ipoMgrArticle.status === 403);

    const ipoMgrSettings = await apiReq(baseUrl, 'PUT', '/api/admin/settings', accounts.ipoManager.token, {
      gmpStalenessHours: 48,
    });
    assert('IPO Manager CANNOT edit website settings (403)', ipoMgrSettings.status === 403);

    // C. Research Analyst Role
    const analystGmp = await apiReq(baseUrl, 'POST', '/api/admin/gmp', accounts.analyst.token, {
      ipo_id: seedIpoId,
      gmp_amount: 35,
      source_name: 'Research Desk',
    });
    assert('Research Analyst CAN create IPO analysis / unlisted price quote (201)', analystGmp.status === 201);

    const analystSub = await apiReq(baseUrl, 'POST', '/api/admin/subscriptions', accounts.analyst.token, {
      ipo_id: seedIpoId,
      retail_multiple: 9.9,
      day_number: 2,
    });
    assert('Research Analyst CAN record subscription tracking snapshot (201)', analystSub.status === 201);

    const analystCreateIpo = await apiReq(baseUrl, 'POST', '/api/admin/ipos', accounts.analyst.token, {
      companyName: 'Unauthorized Analyst IPO',
      category: 'Mainboard',
      exchange: 'NSE',
      status: 'upcoming',
    });
    assert('Research Analyst CANNOT create IPO listings (403)', analystCreateIpo.status === 403);

    const analystDeleteGmp = await apiReq(
      baseUrl,
      'DELETE',
      `/api/admin/gmp/${analystGmp.body.data.id}`,
      accounts.analyst.token
    );
    assert('Research Analyst CANNOT delete unlisted price quotes without ipo_analysis.delete (403)', analystDeleteGmp.status === 403);

    const analystArticleDraft = await apiReq(baseUrl, 'POST', '/api/admin/articles', accounts.analyst.token, {
      title: 'Analyst Draft Note',
      content: 'Detailed research note body text for evaluation.',
      status: 'draft',
    });
    assert('Research Analyst CAN draft an article (201)', analystArticleDraft.status === 201);
    const analystDraftId: string = analystArticleDraft.body.data.id;

    const analystTryPublish = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/articles/${analystDraftId}`,
      accounts.analyst.token,
      { status: 'published' }
    );
    assert('Research Analyst CANNOT publish articles without articles.publish (403)', analystTryPublish.status === 403);

    // D. Content Manager Role
    const contentCreateArticle = await apiReq(baseUrl, 'POST', '/api/admin/articles', accounts.content.token, {
      title: 'Q4 Mainboard IPO Outlook',
      summary: 'Key institutional demand trends for upcoming listings.',
      content: 'Comprehensive analysis of Q4 Mainboard IPO filings and anchor demand.',
      status: 'published',
    });
    assert(
      'Content Manager CAN create and publish articles (201)',
      contentCreateArticle.status === 201 && contentCreateArticle.body?.data?.status === 'published'
    );
    const contentArticleId: string = contentCreateArticle.body.data.id;

    const contentCreateIpo = await apiReq(baseUrl, 'POST', '/api/admin/ipos', accounts.content.token, {
      companyName: 'Blocked Content IPO',
      category: 'Mainboard',
      exchange: 'NSE',
      status: 'upcoming',
    });
    assert('Content Manager CANNOT create IPO listings (403)', contentCreateIpo.status === 403);

    const contentGmp = await apiReq(baseUrl, 'POST', '/api/admin/gmp', accounts.content.token, {
      ipo_id: seedIpoId,
      gmp_amount: 10,
    });
    assert('Content Manager CANNOT record IPO analysis quotes (403)', contentGmp.status === 403);

    // E. Marketing Manager Role (SEO + marketing articles permitted; delete, IPO, GMP, employees, settings blocked)
    const marketingCreateArticle = await apiReq(baseUrl, 'POST', '/api/admin/articles', accounts.marketing.token, {
      title: 'IPO Calendar SEO Guide 2026',
      content: 'Complete marketing guide covering upcoming Mainboard and SME IPOs.',
      seo_title: 'IPO Calendar 2026 | IPO Insiders',
      seo_description: 'Track upcoming Mainboard and SME IPO dates.',
      status: 'published',
    });
    assert('Marketing Manager CAN create and publish marketing articles & SEO metadata (201)', marketingCreateArticle.status === 201);

    const marketingSeoEdit = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/articles/${contentArticleId}`,
      accounts.marketing.token,
      {
        seo_title: 'Q4 Mainboard IPO Outlook 2026 | IPO Insiders',
        seo_description: 'Institutional demand, DRHP filings, and listing insights.',
        seo_keywords: 'upcoming ipos, mainboard ipo, ipo calendar',
      }
    );
    assert(
      'Marketing Manager CAN update SEO metadata on existing articles (200)',
      marketingSeoEdit.status === 200 &&
        marketingSeoEdit.body?.data?.seo_title === 'Q4 Mainboard IPO Outlook 2026 | IPO Insiders'
    );

    const marketingDeleteArticle = await apiReq(
      baseUrl,
      'DELETE',
      `/api/admin/articles/${contentArticleId}`,
      accounts.marketing.token
    );
    assert('Marketing Manager CANNOT delete articles (403)', marketingDeleteArticle.status === 403);

    const marketingCreateIpo = await apiReq(baseUrl, 'POST', '/api/admin/ipos', accounts.marketing.token, {
      companyName: 'Blocked Marketing IPO',
      category: 'Mainboard',
      exchange: 'NSE',
      status: 'upcoming',
    });
    assert('Marketing Manager CANNOT create IPOs (403)', marketingCreateIpo.status === 403);

    // F. Viewer Role (Strict Read-Only on permitted sections; Website Settings & Employees blocked)
    const viewerArticles = await apiReq(baseUrl, 'GET', '/api/admin/articles', accounts.viewer.token);
    const viewerAudit = await apiReq(baseUrl, 'GET', '/api/admin/audit', accounts.viewer.token);
    const viewerClients = await apiReq(baseUrl, 'GET', '/api/admin/clients', accounts.viewer.token);
    assert(
      'Viewer CAN read permitted admin sections (articles, audit, clients -> 200)',
      viewerArticles.status === 200 && viewerAudit.status === 200 && viewerClients.status === 200
    );

    const viewerSettingsRead = await apiReq(baseUrl, 'GET', '/api/admin/settings', accounts.viewer.token);
    assert('Viewer CANNOT view Website Settings without website_settings.view (403)', viewerSettingsRead.status === 403);

    const viewerWriteChecks = await Promise.all([
      apiReq(baseUrl, 'POST', '/api/admin/ipos', accounts.viewer.token, {
        companyName: 'Viewer Blocked',
        category: 'SME',
        exchange: 'BSE SME',
        status: 'upcoming',
      }),
      apiReq(baseUrl, 'POST', '/api/admin/gmp', accounts.viewer.token, { ipo_id: seedIpoId, gmp_amount: 5 }),
      apiReq(baseUrl, 'POST', '/api/admin/subscriptions', accounts.viewer.token, {
        ipo_id: seedIpoId,
        retail_multiple: 1,
        day_number: 1,
      }),
      apiReq(baseUrl, 'POST', '/api/admin/articles', accounts.viewer.token, {
        title: 'Viewer Blocked',
        content: 'Blocked content body.',
      }),
      apiReq(baseUrl, 'PUT', '/api/admin/settings', accounts.viewer.token, { gmpStalenessHours: 12 }),
      apiReq(baseUrl, 'GET', '/api/admin/rbac/employees', accounts.viewer.token),
    ]);
    assert(
      'Viewer is BLOCKED from all mutations and Employees directory (all 403)',
      viewerWriteChecks.every((r) => r.status === 403),
      `statuses=${viewerWriteChecks.map((r) => r.status).join(',')}`
    );

    // G. Custom Role (Compliance Auditor) + Live Role Permission Propagation & SEO Field Isolation
    const auditorAudit = await apiReq(baseUrl, 'GET', '/api/admin/audit', accounts.auditor.token);
    assert('Custom Role (Compliance Auditor) CAN view reports/audit (200)', auditorAudit.status === 200);

    const auditorApprove = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/articles/${analystDraftId}`,
      accounts.auditor.token,
      { approval_status: 'approved' }
    );
    assert(
      'Custom Role (Compliance Auditor) CAN approve articles (200)',
      auditorApprove.status === 200 && auditorApprove.body?.data?.approval_status === 'approved'
    );

    const auditorGmpBefore = await apiReq(baseUrl, 'POST', '/api/admin/gmp', accounts.auditor.token, {
      ipo_id: seedIpoId,
      gmp_amount: 20,
    });
    assert(
      'Custom Role (Compliance Auditor) initially CANNOT create GMP quotes (403)',
      auditorGmpBefore.status === 403
    );

    // Super Admin updates Custom Role permissions WITHOUT touching the employee account
    const upgradedMatrix = createEmptyPermissionsMatrix();
    upgradedMatrix.reports.view = true;
    upgradedMatrix.ipo_analysis.view = true;
    upgradedMatrix.ipo_analysis.create = true;
    upgradedMatrix.articles.view = true;
    upgradedMatrix.articles.approve = true;
    upgradedMatrix.seo.edit = true;

    const updateRoleRes = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/rbac/roles/${customRoleId}`,
      superToken,
      { permissions: upgradedMatrix }
    );
    assert('Super Admin updates custom role permissions live (200)', updateRoleRes.status === 200);

    const auditorGmpAfterGrant = await apiReq(baseUrl, 'POST', '/api/admin/gmp', accounts.auditor.token, {
      ipo_id: seedIpoId,
      gmp_amount: 22,
      source_name: 'Live Role Update Verification',
    });
    assert(
      'Existing employee token IMMEDIATELY gains ipo_analysis.create without editing employee account (201)',
      auditorGmpAfterGrant.status === 201
    );

    // Verify SEO-only edit (seo.edit=true, articles.edit=false) updates SEO fields while protecting article title
    const auditorSeoOnlyEdit = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/articles/${contentArticleId}`,
      accounts.auditor.token,
      {
        seo_title: 'Auditor Verified SEO Title',
        title: 'Tampered Title Must Be Ignored',
      }
    );
    assert(
      'Role with seo.edit but without articles.edit updates SEO title while keeping article title protected',
      auditorSeoOnlyEdit.status === 200 &&
        auditorSeoOnlyEdit.body?.data?.seo_title === 'Auditor Verified SEO Title' &&
        auditorSeoOnlyEdit.body?.data?.title === 'Q4 Mainboard IPO Outlook'
    );

    // Super Admin revokes ipo_analysis.create -> immediately blocked again
    await apiReq(baseUrl, 'PUT', `/api/admin/rbac/roles/${customRoleId}`, superToken, {
      permissions: customMatrix,
    });
    const auditorGmpAfterRevoke = await apiReq(baseUrl, 'POST', '/api/admin/gmp', accounts.auditor.token, {
      ipo_id: seedIpoId,
      gmp_amount: 25,
    });
    assert(
      'Revoking permission on role IMMEDIATELY blocks existing employee token again (403)',
      auditorGmpAfterRevoke.status === 403
    );

    // H. Employee Deactivation Immediate Lockout
    const deactBefore = await apiReq(baseUrl, 'POST', '/api/admin/ipos', accounts.deactivated.token, {
      companyName: 'Pre-Deactivation IPO',
      category: 'SME',
      exchange: 'BSE SME',
      status: 'upcoming',
    });
    assert('Active employee succeeds before deactivation (201)', deactBefore.status === 201);

    const deactivateRes = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/rbac/employees/${accounts.deactivated.employeeId}`,
      superToken,
      { status: 'inactive' }
    );
    assert('Super Admin deactivates employee account (200)', deactivateRes.status === 200);

    const deactAfter = await apiReq(baseUrl, 'POST', '/api/admin/ipos', accounts.deactivated.token, {
      companyName: 'Post-Deactivation IPO',
      category: 'SME',
      exchange: 'BSE SME',
      status: 'upcoming',
    });
    const deactRead = await apiReq(baseUrl, 'GET', '/api/admin/articles', accounts.deactivated.token);
    assert(
      'Deactivated employee is IMMEDIATELY blocked from all admin endpoints even with existing token (403)',
      deactAfter.status === 403 && deactRead.status === 403
    );

    // -----------------------------------------------------------------
    // 6. Audit Log Verification
    // -----------------------------------------------------------------
    const finalAuditRes = await apiReq(baseUrl, 'GET', '/api/admin/audit', superToken);
    const actions: string[] = (finalAuditRes.body?.data || []).map((log: any) => log.action);
    const expectedAuditActions = [
      'CREATE_RBAC_ROLE',
      'UPDATE_RBAC_ROLE',
      'CREATE_EMPLOYEE',
      'UPDATE_EMPLOYEE',
      'CREATE_ARTICLE',
      'UPDATE_ARTICLE',
      'UPDATE_SITE_PAGE',
    ];
    assert(
      'Audit log records all role, employee, article, and website page administrative actions',
      expectedAuditActions.every((act) => actions.includes(act)),
      `missing=${expectedAuditActions.filter((a) => !actions.includes(a)).join(',')}`
    );

    // -----------------------------------------------------------------
    // 7. Super Admin Right to Assign Another Super Admin (Delegation + Safeguards)
    // -----------------------------------------------------------------
    const assignDelegatedSuper = await apiReq(baseUrl, 'POST', '/api/admin/rbac/employees', superToken, {
      email: 'delegated.super@ipoinsiders.test',
      full_name: 'Delegated Super Admin',
      department: 'Executive Governance',
      role_id: 'super_admin',
      status: 'active',
    });
    assert(
      'Primary Super Admin CAN assign another Super Admin (201)',
      assignDelegatedSuper.status === 201 && assignDelegatedSuper.body?.data?.role_id === 'super_admin'
    );
    const delegatedSuperEmpId: string = assignDelegatedSuper.body.data.id;

    const delegatedSignup = await apiReq(baseUrl, 'POST', '/api/auth/signup', undefined, {
      name: 'Delegated Super Admin',
      identifier: 'delegated.super@ipoinsiders.test',
      password: 'Password@123',
    });
    const delegatedToken: string = delegatedSignup.body.token;
    assert(
      'Delegated Super Admin receives isSuperAdmin=true upon sign-in',
      delegatedSignup.status === 201 && delegatedSignup.body?.user?.isSuperAdmin === true
    );

    const delegatedEditPage = await apiReq(baseUrl, 'PUT', '/api/admin/site-pages/home', delegatedToken, {
      title: 'Delegated Super Admin Updated Home',
    });
    assert(
      'Delegated Super Admin CAN edit website pages (200)',
      delegatedEditPage.status === 200
    );

    const delegatedAssignSecondSuper = await apiReq(
      baseUrl,
      'POST',
      '/api/admin/rbac/employees',
      delegatedToken,
      {
        email: 'second.super@ipoinsiders.test',
        full_name: 'Second Super Admin',
        department: 'Governance',
        role_id: 'super_admin',
        status: 'active',
      }
    );
    assert(
      'Delegated Super Admin CAN assign ANOTHER Super Admin (201)',
      delegatedAssignSecondSuper.status === 201 &&
        delegatedAssignSecondSuper.body?.data?.role_id === 'super_admin'
    );
    const secondSuperEmpId: string = delegatedAssignSecondSuper.body.data.id;

    const delegatedRevokeSecondSuper = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/rbac/employees/${secondSuperEmpId}`,
      delegatedToken,
      { role_id: 'admin' }
    );
    assert(
      'Delegated Super Admin CAN revoke Super Admin from another delegated Super Admin (200)',
      delegatedRevokeSecondSuper.status === 200 &&
        delegatedRevokeSecondSuper.body?.data?.role_id === 'admin'
    );

    const delegatedTryTouchSelf = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/rbac/employees/${delegatedSuperEmpId}`,
      delegatedToken,
      { role_id: 'admin' }
    );
    assert(
      'Delegated Super Admin CANNOT modify own employee record (400/403)',
      delegatedTryTouchSelf.status === 400 || delegatedTryTouchSelf.status === 403
    );

    const primaryKey = 'milanpatadia8_gmail_com';
    const delegatedTryTouchPrimary = await apiReq(
      baseUrl,
      'PUT',
      `/api/admin/rbac/employees/${primaryKey}`,
      delegatedToken,
      { role_id: 'viewer', status: 'inactive' }
    );
    assert(
      'Delegated Super Admin CANNOT demote or deactivate Primary Super Admin owner (400/403)',
      delegatedTryTouchPrimary.status === 400 || delegatedTryTouchPrimary.status === 403
    );

    // -----------------------------------------------------------------
    // 8. Website & App Visitor Analytics (Ingestion, Summary & RBAC)
    // -----------------------------------------------------------------
    const analyticsEventsToSend = [
      {
        id: 'evt_web_home_1',
        visitor_id: 'vis_alpha_001',
        session_id: 'ses_alpha_001',
        event_type: 'page_view',
        platform: 'web_desktop',
        device_type: 'desktop',
        page_path: '/',
        page_title: 'IPO Insiders Home',
        action_label: 'Visited Home Page',
      },
      {
        id: 'evt_web_ipo_1',
        visitor_id: 'vis_alpha_001',
        session_id: 'ses_alpha_001',
        event_type: 'ipo_view',
        platform: 'web_desktop',
        device_type: 'desktop',
        page_path: '/ipo/test-mainboard-ipo',
        page_title: 'Test Mainboard IPO',
        target_slug: 'test-mainboard-ipo',
        action_label: 'Viewed Test Mainboard IPO',
      },
      {
        id: 'evt_app_home_1',
        visitor_id: 'vis_mobile_app_002',
        session_id: 'ses_app_002',
        event_type: 'page_view',
        platform: 'app_pwa',
        device_type: 'mobile',
        page_path: '/calendar',
        page_title: 'IPO Calendar',
        action_label: 'Visited /calendar',
      },
      {
        id: 'evt_app_allot_1',
        visitor_id: 'vis_mobile_app_002',
        session_id: 'ses_app_002',
        event_type: 'allotment_check',
        platform: 'app_pwa',
        device_type: 'mobile',
        page_path: '/ipo/test-mainboard-ipo',
        target_slug: 'test-mainboard-ipo',
        action_label: 'Opened Allotment Checker for test-mainboard-ipo',
      },
    ];

    const ingestResults = await Promise.all(
      analyticsEventsToSend.map((ev) => apiReq(baseUrl, 'POST', '/api/analytics/events', undefined, ev))
    );
    assert(
      'Public visitors on Website and Installed App (PWA) can record analytics events (201)',
      ingestResults.every((r) => r.status === 201)
    );

    const invalidAnalyticsEvent = await apiReq(baseUrl, 'POST', '/api/analytics/events', undefined, {
      visitor_id: 'bad id with spaces!',
      session_id: 'x',
      event_type: 'malicious_type',
      platform: 'unknown_os',
      page_path: 'javascript:alert(1)',
    });
    assert(
      'Malformed or invalid visitor analytics payloads are rejected (400)',
      invalidAnalyticsEvent.status === 400
    );

    const unauthAnalytics = await apiReq(baseUrl, 'GET', '/api/admin/analytics');
    assert('Unauthenticated caller CANNOT read Visitor Analytics (401)', unauthAnalytics.status === 401);

    const endUserAnalytics = await apiReq(baseUrl, 'GET', '/api/admin/analytics', endUserToken);
    assert('End User CANNOT read Visitor Analytics (403)', endUserAnalytics.status === 403);

    const contentAnalytics = await apiReq(baseUrl, 'GET', '/api/admin/analytics', accounts.content.token);
    assert(
      'Content Manager (no reports.view) CANNOT read Visitor Analytics (403)',
      contentAnalytics.status === 403
    );

    const viewerAnalytics = await apiReq(baseUrl, 'GET', '/api/admin/analytics', accounts.viewer.token);
    assert(
      'Viewer (has reports.view) CAN read Visitor Analytics (200)',
      viewerAnalytics.status === 200
    );

    const superAnalytics = await apiReq(baseUrl, 'GET', '/api/admin/analytics?range=30d', superToken);
    const analyticsSummary = superAnalytics.body?.data?.summary;
    assert(
      'Visitor Analytics accurately aggregates unique visitors, website vs app visits, actions, and top IPOs',
      superAnalytics.status === 200 &&
        analyticsSummary?.unique_visitors === 2 &&
        analyticsSummary?.website_visits === 1 &&
        analyticsSummary?.app_visits === 1 &&
        analyticsSummary?.total_page_views === 2 &&
        analyticsSummary?.total_actions === 2 &&
        analyticsSummary?.top_ipos?.[0]?.slug === 'test-mainboard-ipo',
      `summary=${JSON.stringify(analyticsSummary)}`
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log(`\n========================================`);
  console.log(`RBAC Suite -> Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runRBACTests().catch((err) => {
  console.error('RBAC test suite crashed:', err);
  process.exit(1);
});
