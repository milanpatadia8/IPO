import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { LoginModal } from './components/LoginModal';
import { ProfileModal } from './components/ProfileModal';
import { AllotmentCheckerModal } from './components/AllotmentCheckerModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { HomePage } from './pages/HomePage';
import { OngoingIPOsPage } from './pages/OngoingIPOsPage';
import { UpcomingIPOsPage } from './pages/UpcomingIPOsPage';
import { IPODetailPage } from './pages/IPODetailPage';
import { PolicyDocumentPage } from './pages/PolicyDocumentPage';
import { IPO, SitePolicy, SitePageContent, SitePageKey } from './types/ipo';
import { api } from './lib/api';
import { DEFAULT_SITE_POLICIES } from './lib/defaultPolicies';
import { cloneDefaultSitePages } from './lib/defaultPageContent';
import { SiteContentProvider } from './lib/siteContent';
import { WatchlistProvider } from './lib/watchlist';
import { PageNoticeBanner } from './components/PageCustomSections';
import { useAuth, AppUserProfile, formatUserContact } from './lib/auth';
import { applyPageSEO } from './lib/seo';
import { setAnalyticsActorContext, trackVisitorEvent } from './lib/analytics';
import { ShieldAlert, LogOut, ArrowLeft, LogIn } from 'lucide-react';

// Route-level code splitting for faster initial page load & Core Web Vitals
const ListedIPOsPage = lazy(() =>
  import('./pages/ListedIPOsPage').then((m) => ({ default: m.ListedIPOsPage }))
);
const GMPTrackerPage = lazy(() =>
  import('./pages/GMPTrackerPage').then((m) => ({ default: m.GMPTrackerPage }))
);
const CalendarPage = lazy(() =>
  import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage }))
);
const CategoryIPOsPage = lazy(() =>
  import('./pages/CategoryIPOsPage').then((m) => ({ default: m.CategoryIPOsPage }))
);
const AllotmentHubPage = lazy(() =>
  import('./pages/AllotmentHubPage').then((m) => ({ default: m.AllotmentHubPage }))
);
const WatchlistPage = lazy(() =>
  import('./pages/WatchlistPage').then((m) => ({ default: m.WatchlistPage }))
);
const ContactPage = lazy(() =>
  import('./pages/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const FoundersPage = lazy(() =>
  import('./pages/FoundersPage').then((m) => ({ default: m.FoundersPage }))
);

// Lazy-load Admin Console so public visitors never download admin bundles
const AdminLayout = lazy(() =>
  import('./pages/admin/AdminLayout').then((m) => ({ default: m.AdminLayout }))
);
const AdminOverviewPage = lazy(() =>
  import('./pages/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage }))
);
const AdminAnalyticsPage = lazy(() =>
  import('./pages/admin/AdminAnalyticsPage').then((m) => ({ default: m.AdminAnalyticsPage }))
);
const AdminIPOsPage = lazy(() =>
  import('./pages/admin/AdminIPOsPage').then((m) => ({ default: m.AdminIPOsPage }))
);
const AdminClientsPage = lazy(() =>
  import('./pages/admin/AdminClientsPage').then((m) => ({ default: m.AdminClientsPage }))
);
const AdminGMPPage = lazy(() =>
  import('./pages/admin/AdminGMPPage').then((m) => ({ default: m.AdminGMPPage }))
);
const AdminSubscriptionsPage = lazy(() =>
  import('./pages/admin/AdminSubscriptionsPage').then((m) => ({ default: m.AdminSubscriptionsPage }))
);
const AdminArticlesPage = lazy(() =>
  import('./pages/admin/AdminArticlesPage').then((m) => ({ default: m.AdminArticlesPage }))
);
const AdminEmployeesPage = lazy(() =>
  import('./pages/admin/AdminEmployeesPage').then((m) => ({ default: m.AdminEmployeesPage }))
);
const AdminFoundersPage = lazy(() =>
  import('./pages/admin/AdminFoundersPage').then((m) => ({ default: m.AdminFoundersPage }))
);
const AdminPoliciesPage = lazy(() =>
  import('./pages/admin/AdminPoliciesPage').then((m) => ({ default: m.AdminPoliciesPage }))
);
const AdminImportsPage = lazy(() =>
  import('./pages/admin/AdminImportsPage').then((m) => ({ default: m.AdminImportsPage }))
);
const AdminAuditPage = lazy(() =>
  import('./pages/admin/AdminAuditPage').then((m) => ({ default: m.AdminAuditPage }))
);
const AdminSettingsPage = lazy(() =>
  import('./pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);

const PageLoader: React.FC = () => (
  <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
    <div className="bg-white border border-[#E6DFD3] rounded-xl p-10 text-center text-sm text-[#78716C]">
      Loading view...
    </div>
  </div>
);

export function App() {
  const {
    profile,
    adminUser,
    access,
    isSignedIn,
    isAdmin,
    canAccessTab,
    authReady,
    signOut,
  } = useAuth();

  const [currentRoute, setCurrentRoute] = useState<string>(() => {
    return window.location.pathname || '/';
  });
  const [adminTab, setAdminTab] = useState<string>(() => {
    const tab = new URLSearchParams(window.location.search).get('tab');
    return tab || 'overview';
  });
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [loginReason, setLoginReason] = useState<string | undefined>(undefined);
  const pendingAfterLoginRef = useRef<(() => void) | null>(null);

  const [allotmentOpen, setAllotmentOpen] = useState<boolean>(false);
  const [allotmentSlug, setAllotmentSlug] = useState<string | undefined>(undefined);
  const [commandOpen, setCommandOpen] = useState<boolean>(false);
  const [allIpos, setAllIpos] = useState<IPO[]>([]);
  const [sitePolicies, setSitePolicies] = useState<SitePolicy[]>(DEFAULT_SITE_POLICIES);
  const [policiesLoaded, setPoliciesLoaded] = useState<boolean>(false);
  const [sitePages, setSitePages] = useState<Record<SitePageKey, SitePageContent>>(() =>
    cloneDefaultSitePages()
  );

  const refreshPolicies = useCallback(() => {
    api
      .getSitePolicies()
      .then((list) => {
        setSitePolicies(list);
        setPoliciesLoaded(true);
      })
      .catch((err) => {
        console.error('Failed to load site policies:', err);
        setPoliciesLoaded(true);
      });
  }, []);

  const refreshSitePages = useCallback(() => {
    api
      .getSitePages()
      .then((pages) => {
        setSitePages(pages);
      })
      .catch((err) => {
        console.error('Failed to load site page content:', err);
      });
  }, []);

  // Load IPO catalog, site policies & editable page content (TTL-cached in api.ts)
  useEffect(() => {
    api
      .getAllIPOs()
      .then(setAllIpos)
      .catch((err) => console.error('Failed to load IPOs:', err));
    refreshPolicies();
    refreshSitePages();
  }, [currentRoute, isSignedIn, refreshPolicies, refreshSitePages]);

  // Enforce noindex strictly on Admin routes
  useEffect(() => {
    if (currentRoute === '/admin' || currentRoute.startsWith('/admin/')) {
      applyPageSEO({
        title: 'Admin Console',
        description: 'Authorized IPO Insiders administration console.',
        path: '/admin',
        robots: 'noindex, nofollow',
      });
    }
  }, [currentRoute]);

  useEffect(() => {
    const onPopState = () => {
      const nextPath = window.location.pathname || '/';
      setCurrentRoute(nextPath);
      if (nextPath === '/admin' || nextPath.startsWith('/admin/')) {
        const nextTab = new URLSearchParams(window.location.search).get('tab');
        if (nextTab) setAdminTab(nextTab);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const navigate = (route: string) => {
    window.history.pushState({}, '', route);
    const [rawPath, rawQuery] = route.split('?');
    const cleanPath = rawPath || '/';
    if ((cleanPath === '/admin' || cleanPath.startsWith('/admin/')) && rawQuery) {
      const tabParam = new URLSearchParams(rawQuery).get('tab');
      if (tabParam) {
        setAdminTab(tabParam);
      }
    }
    setCurrentRoute(cleanPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openLoginModal = (reason?: string, onAfterLogin?: () => void) => {
    setLoginReason(reason);
    pendingAfterLoginRef.current = onAfterLogin || null;
    setLoginModalOpen(true);
  };

  const handleCloseLoginModal = () => {
    setLoginModalOpen(false);
    setLoginReason(undefined);
    pendingAfterLoginRef.current = null;
  };

  // Sync signed-in actor context for analytics & track public page visits automatically
  useEffect(() => {
    if (profile) {
      setAnalyticsActorContext({
        userType: access.isStaff ? 'staff' : 'member',
        userId: profile.uid,
        actorLabel: profile.displayName || formatUserContact(profile.email, profile.phone),
      });
    } else {
      setAnalyticsActorContext({ userType: 'guest' });
    }
  }, [profile, access.isStaff]);

  useEffect(() => {
    if (!authReady) return;
    if (currentRoute === '/admin' || currentRoute.startsWith('/admin/')) return;
    const timer = window.setTimeout(() => {
      trackVisitorEvent({
        event_type: 'page_view',
        page_path: currentRoute || '/',
        page_title: document.title || currentRoute || '/',
        action_label: `Visited ${currentRoute === '/' ? 'Home Page' : currentRoute}`,
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [currentRoute, authReady]);

  const openAllotment = (slug?: string) => {
    setAllotmentSlug(slug);
    setAllotmentOpen(true);
    trackVisitorEvent({
      event_type: 'allotment_check',
      page_path: currentRoute || '/',
      target_slug: slug,
      action_label: slug ? `Opened Allotment Checker for ${slug}` : 'Opened Allotment Checker',
    });
  };

  const handleLoginSuccess = (loggedInProfile: AppUserProfile) => {
    trackVisitorEvent({
      event_type: 'auth_login',
      page_path: currentRoute || '/',
      action_label: `Logged in (${loggedInProfile.displayName || 'Member'})`,
    });
    const pending = pendingAfterLoginRef.current;
    pendingAfterLoginRef.current = null;
    setLoginReason(undefined);

    if (pending) {
      pending();
    }
  };

  const handleSignOut = async () => {
    await signOut();
    if (currentRoute === '/admin' || currentRoute.startsWith('/admin/')) {
      navigate('/');
    }
  };

  const renderRoute = () => {
    if (currentRoute === '/contact') {
      return (
        <Suspense fallback={<PageLoader />}>
          <ContactPage navigate={navigate} />
        </Suspense>
      );
    }

    if (currentRoute === '/founders') {
      return (
        <Suspense fallback={<PageLoader />}>
          <FoundersPage
            navigate={navigate}
            onEditInAdmin={() => {
              setAdminTab('founders');
              navigate('/admin?tab=founders');
            }}
          />
        </Suspense>
      );
    }

    if (currentRoute === '/watchlist') {
      return (
        <Suspense fallback={<PageLoader />}>
          <WatchlistPage
            navigate={navigate}
            onOpenAllotment={openAllotment}
            onOpenLogin={() => openLoginModal('Sign in to sync your saved IPO watchlist across devices.')}
          />
        </Suspense>
      );
    }

    if (
      currentRoute === '/about' ||
      currentRoute === '/disclaimer' ||
      currentRoute === '/terms' ||
      currentRoute === '/privacy' ||
      currentRoute.startsWith('/policy/')
    ) {
      const targetSlug = currentRoute.startsWith('/policy/')
        ? decodeURIComponent(currentRoute.replace('/policy/', '').replace(/\/+$/, ''))
        : currentRoute.slice(1);
      const matchedPolicy = sitePolicies.find((p) => p.slug === targetSlug);
      return (
        <PolicyDocumentPage
          policy={matchedPolicy}
          loading={!policiesLoaded}
          navigate={navigate}
        />
      );
    }

    // Protected Admin Console (Strictly milanpatadia8@gmail.com + Admins authorized by owner)
    if (currentRoute === '/admin' || currentRoute.startsWith('/admin/')) {
      if (!authReady) {
        return (
          <div className="max-w-md mx-auto my-20 p-8 bg-white border border-[#E6DFD3] rounded-xl text-center text-sm text-[#57534E]">
            Checking login session...
          </div>
        );
      }

      if (!isSignedIn) {
        return (
          <div className="max-w-md mx-auto my-20 p-8 bg-white border border-[#E6DFD3] rounded-xl text-center space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#1C1917]">Admin Console</h2>
            <p className="text-sm text-[#57534E]">
              Login with an authorized administrator account to edit IPO details from the backend.
            </p>
            <button
              type="button"
              onClick={() => openLoginModal('Login with an authorized Admin account to open the Admin Console.')}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#0F3F22] transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>Login</span>
            </button>
          </div>
        );
      }

      if (!isAdmin || !adminUser) {
        return (
          <div className="max-w-md mx-auto my-20 p-8 bg-white border border-[#E6DFD3] rounded-xl text-center space-y-4">
            <div className="w-10 h-10 rounded-lg bg-[#FDF6E9] border border-[#ECD7B3] text-[#B45309] flex items-center justify-center mx-auto">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-display font-semibold text-[#1C1917]">Admin Authorization Required</h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              You are logged in as{' '}
              <strong className="text-[#1C1917]">
                {formatUserContact(profile?.email, profile?.phone)}
              </strong>
              . You do not have Admin access yet—only accounts authorized by the primary Admin can edit backend IPO details.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#14532D] text-white text-sm font-medium rounded-lg hover:bg-[#0F3F22] transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to IPOs</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white border border-[#DFD6C7] text-[#57534E] hover:text-[#1C1917] text-sm font-medium rounded-lg transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        );
      }

      const isTabPermitted = canAccessTab(adminTab);
      const isSuperAdminOnlyTab = adminTab === 'policies' || adminTab === 'founders';

      return (
        <Suspense fallback={<PageLoader />}>
          <AdminLayout
            currentAdminTab={adminTab}
            setAdminTab={setAdminTab}
            adminUser={adminUser}
            onOpenProfile={() => setProfileModalOpen(true)}
            onLogout={handleSignOut}
            navigate={navigate}
          >
            {!isTabPermitted ? (
              <div className="bg-white border border-[#E6DFD3] rounded-xl p-8 max-w-lg mx-auto my-8 text-center space-y-4">
                <div className="w-10 h-10 rounded-lg bg-[#FDF6E9] border border-[#ECD7B3] text-[#B45309] flex items-center justify-center mx-auto">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-display font-semibold text-[#1C1917]">
                  Access Restricted
                </h2>
                <p className="text-sm text-[#57534E] leading-relaxed">
                  {isSuperAdminOnlyTab
                    ? 'Editing public website pages, policies, and the Our Founders page is strictly restricted to Super Admin accounts.'
                    : `Your assigned role (${access.roleName}) does not have permission to access this section.`}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAdminTab('overview');
                    window.history.replaceState({}, '', '/admin?tab=overview');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14532D] hover:bg-[#0F3F22] text-white text-sm font-medium rounded-lg transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Return to Admin Overview</span>
                </button>
              </div>
            ) : (
              <>
                {adminTab === 'overview' && (
                  <AdminOverviewPage adminUser={adminUser} setAdminTab={setAdminTab} />
                )}
                {adminTab === 'analytics' && <AdminAnalyticsPage adminUser={adminUser} />}
                {adminTab === 'ipos' && <AdminIPOsPage adminUser={adminUser} />}
                {adminTab === 'clients' && <AdminClientsPage adminUser={adminUser} />}
                {adminTab === 'gmp' && <AdminGMPPage adminUser={adminUser} />}
                {adminTab === 'subscriptions' && <AdminSubscriptionsPage adminUser={adminUser} />}
                {adminTab === 'articles' && <AdminArticlesPage adminUser={adminUser} />}
                {adminTab === 'employees' && <AdminEmployeesPage adminUser={adminUser} />}
                {adminTab === 'founders' && (
                  <AdminFoundersPage
                    adminUser={adminUser}
                    onPagesChanged={refreshSitePages}
                    navigate={navigate}
                  />
                )}
                {adminTab === 'policies' && (
                  <AdminPoliciesPage
                    adminUser={adminUser}
                    onPoliciesChanged={refreshPolicies}
                    onPagesChanged={refreshSitePages}
                  />
                )}
                {adminTab === 'imports' && <AdminImportsPage adminUser={adminUser} />}
                {adminTab === 'audit' && <AdminAuditPage adminUser={adminUser} />}
                {adminTab === 'settings' && <AdminSettingsPage adminUser={adminUser} />}
              </>
            )}
          </AdminLayout>
        </Suspense>
      );
    }

    // Dedicated SEO Category & Hub Routes
    if (currentRoute === '/ipo/mainboard') {
      return (
        <Suspense fallback={<PageLoader />}>
          <CategoryIPOsPage category="Mainboard" navigate={navigate} />
        </Suspense>
      );
    }

    if (currentRoute === '/ipo/sme') {
      return (
        <Suspense fallback={<PageLoader />}>
          <CategoryIPOsPage category="SME" navigate={navigate} />
        </Suspense>
      );
    }

    if (currentRoute === '/ipo/allotment') {
      return (
        <Suspense fallback={<PageLoader />}>
          <AllotmentHubPage navigate={navigate} onOpenAllotment={openAllotment} />
        </Suspense>
      );
    }

    if (currentRoute.startsWith('/ipo/ongoing')) {
      const urlParams = new URLSearchParams(window.location.search);
      const searchParam = urlParams.get('search') || '';
      return (
        <OngoingIPOsPage
          navigate={navigate}
          searchParam={searchParam}
          onRequireLogin={(reason, onAfterLogin) => openLoginModal(reason, onAfterLogin)}
        />
      );
    }

    if (currentRoute === '/ipo/upcoming') {
      return <UpcomingIPOsPage navigate={navigate} />;
    }

    if (currentRoute === '/ipo/listed') {
      return (
        <Suspense fallback={<PageLoader />}>
          <ListedIPOsPage navigate={navigate} />
        </Suspense>
      );
    }

    if (currentRoute === '/ipo/unlisted-price' || currentRoute === '/ipo/gmp') {
      return (
        <Suspense fallback={<PageLoader />}>
          <GMPTrackerPage navigate={navigate} />
        </Suspense>
      );
    }

    if (currentRoute === '/calendar') {
      return (
        <Suspense fallback={<PageLoader />}>
          <CalendarPage navigate={navigate} />
        </Suspense>
      );
    }

    // Individual IPO Detail Pages (/ipo/:slug)
    if (currentRoute.startsWith('/ipo/')) {
      const slug = currentRoute.replace('/ipo/', '').replace(/\/+$/, '');
      if (slug) {
        return (
          <IPODetailPage
            slug={slug}
            navigate={navigate}
            onRequireLogin={(reason, onAfterLogin) => openLoginModal(reason, onAfterLogin)}
          />
        );
      }
    }

    return (
      <HomePage
        navigate={navigate}
        onOpenAllotment={openAllotment}
        onOpenCommandPalette={() => setCommandOpen(true)}
      />
    );
  };

  const isAdminRoute = currentRoute === '/admin' || currentRoute.startsWith('/admin/');
  const siteChrome = sitePages.site_chrome;
  const hasGlobalNotice = Boolean(
    (siteChrome?.notice_banner_title || '').trim() || (siteChrome?.notice_banner_body || '').trim()
  );

  return (
    <SiteContentProvider pages={sitePages}>
      <WatchlistProvider>
        <div className="min-h-screen flex flex-col bg-[#F7F4EE] text-[#1C1917] font-sans">
          {!(isAdminRoute && isAdmin) && (
            <Header
              currentRoute={currentRoute}
              navigate={navigate}
              userProfile={profile}
              isAdmin={isAdmin}
              onOpenLogin={() => openLoginModal()}
              onOpenProfile={() => setProfileModalOpen(true)}
              onSignOut={handleSignOut}
              onOpenAllotment={() => openAllotment(undefined)}
            />
          )}

          {!(isAdminRoute && isAdmin) && hasGlobalNotice && (
            <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4">
              <PageNoticeBanner
                title={siteChrome.notice_banner_title}
                body={siteChrome.notice_banner_body}
                compact
              />
            </div>
          )}

          <main className="flex-1">{renderRoute()}</main>

          {!(isAdminRoute && isAdmin) && (
            <Footer
              navigate={navigate}
              userProfile={profile}
              isAdmin={isAdmin}
              onOpenLogin={() => openLoginModal()}
              policies={sitePolicies}
            />
          )}

          <LoginModal
            isOpen={loginModalOpen}
            onClose={handleCloseLoginModal}
            onSuccess={handleLoginSuccess}
            reason={loginReason}
          />

          <ProfileModal
            isOpen={profileModalOpen}
            onClose={() => setProfileModalOpen(false)}
          />

          <AllotmentCheckerModal
            isOpen={allotmentOpen}
            onClose={() => setAllotmentOpen(false)}
            ipos={allIpos}
            preselectedSlug={allotmentSlug}
          />

          <CommandPaletteModal
            isOpen={commandOpen}
            onClose={() => setCommandOpen(false)}
            ipos={allIpos}
            navigate={navigate}
            onOpenAllotment={openAllotment}
          />
        </div>
      </WatchlistProvider>
    </SiteContentProvider>
  );
}

export default App;
