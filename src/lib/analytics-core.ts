// =====================================================================
// Shared Visitor Analytics Core: src/lib/analytics-core.ts
// Pure, runtime-agnostic validation & aggregation shared by the
// Express backend, browser tracker, Admin Analytics UI, and test suite.
// =====================================================================

import {
  AnalyticsTimeRange,
  VisitorAnalyticsSummary,
  VisitorDeviceType,
  VisitorEvent,
  VisitorEventType,
  VisitorPlatform,
  VisitorUserType,
} from '../types/ipo';

export const VALID_VISITOR_EVENT_TYPES: readonly VisitorEventType[] = [
  'page_view',
  'ipo_view',
  'search',
  'filter',
  'allotment_check',
  'watchlist_toggle',
  'ipo_apply',
  'calculator_use',
  'auth_login',
  'auth_signup',
  'external_click',
  'contact_submit',
] as const;

export const VALID_VISITOR_PLATFORMS: readonly VisitorPlatform[] = [
  'web_desktop',
  'web_mobile',
  'web_tablet',
  'app_pwa',
] as const;

export const VALID_VISITOR_DEVICES: readonly VisitorDeviceType[] = [
  'desktop',
  'mobile',
  'tablet',
] as const;

export const VALID_VISITOR_USER_TYPES: readonly VisitorUserType[] = [
  'guest',
  'member',
  'staff',
] as const;

export const EVENT_TYPE_LABELS: Record<VisitorEventType, string> = {
  page_view: 'Page Visit',
  ipo_view: 'Viewed IPO Details',
  search: 'Searched IPOs',
  filter: 'Filtered Listings',
  allotment_check: 'Checked Allotment',
  watchlist_toggle: 'Watchlist Action',
  ipo_apply: 'Submitted IPO Application',
  calculator_use: 'Used Profit / Lot Calculator',
  auth_login: 'Logged In',
  auth_signup: 'Created Account',
  external_click: 'Opened External Link',
  contact_submit: 'Contact Inquiry',
};

export const PLATFORM_LABELS: Record<VisitorPlatform, string> = {
  web_desktop: 'Website (Desktop)',
  web_mobile: 'Website (Mobile)',
  web_tablet: 'Website (Tablet)',
  app_pwa: 'Installed App (PWA)',
};

export function isAppPlatform(platform: VisitorPlatform): boolean {
  return platform === 'app_pwa';
}

export function isValidAnalyticsId(value: unknown, min = 4, max = 80): value is string {
  return (
    typeof value === 'string' &&
    value.length >= min &&
    value.length <= max &&
    /^[a-zA-Z0-9_-]+$/.test(value)
  );
}

export function sanitizeVisitorEventInput(
  raw: unknown,
  serverOverride?: {
    userType?: VisitorUserType;
    userId?: string;
    actorLabel?: string;
  }
): VisitorEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const eventType = obj.event_type as VisitorEventType;
  if (!VALID_VISITOR_EVENT_TYPES.includes(eventType)) return null;

  const platform = obj.platform as VisitorPlatform;
  if (!VALID_VISITOR_PLATFORMS.includes(platform)) return null;

  const deviceType: VisitorDeviceType = VALID_VISITOR_DEVICES.includes(
    obj.device_type as VisitorDeviceType
  )
    ? (obj.device_type as VisitorDeviceType)
    : platform === 'web_desktop'
    ? 'desktop'
    : platform === 'web_tablet'
    ? 'tablet'
    : 'mobile';

  const visitorId = isValidAnalyticsId(obj.visitor_id, 4, 80) ? obj.visitor_id : '';
  const sessionId = isValidAnalyticsId(obj.session_id, 4, 80) ? obj.session_id : '';
  if (!visitorId || !sessionId) return null;

  const pagePath =
    typeof obj.page_path === 'string' ? obj.page_path.trim().slice(0, 240) : '';
  if (!pagePath || !pagePath.startsWith('/')) return null;

  const actionLabel =
    typeof obj.action_label === 'string' && obj.action_label.trim().length > 0
      ? obj.action_label.trim().slice(0, 200)
      : EVENT_TYPE_LABELS[eventType];

  const id = isValidAnalyticsId(obj.id, 6, 128)
    ? obj.id
    : `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

  const createdAtIso =
    typeof obj.created_at === 'string' && !Number.isNaN(Date.parse(obj.created_at))
      ? new Date(obj.created_at).toISOString()
      : new Date().toISOString();

  const userType: VisitorUserType =
    serverOverride?.userType ||
    (VALID_VISITOR_USER_TYPES.includes(obj.user_type as VisitorUserType)
      ? (obj.user_type as VisitorUserType)
      : 'guest');

  const event: VisitorEvent = {
    id,
    visitor_id: visitorId,
    session_id: sessionId,
    event_type: eventType,
    platform,
    device_type: deviceType,
    page_path: pagePath,
    action_label: actionLabel,
    user_type: userType,
    created_at: createdAtIso,
  };

  if (typeof obj.page_title === 'string' && obj.page_title.trim()) {
    event.page_title = obj.page_title.trim().slice(0, 180);
  }
  if (typeof obj.target_slug === 'string' && obj.target_slug.trim()) {
    event.target_slug = obj.target_slug.trim().slice(0, 160);
  }
  if (typeof obj.metadata_summary === 'string' && obj.metadata_summary.trim()) {
    event.metadata_summary = obj.metadata_summary.trim().slice(0, 240);
  }
  if (typeof obj.referrer === 'string' && obj.referrer.trim()) {
    event.referrer = obj.referrer.trim().slice(0, 240);
  }
  if (serverOverride?.userId) {
    event.user_id = serverOverride.userId.slice(0, 128);
  } else if (typeof obj.user_id === 'string' && obj.user_id.trim() && userType !== 'guest') {
    event.user_id = obj.user_id.trim().slice(0, 128);
  }
  if (serverOverride?.actorLabel) {
    event.actor_label = serverOverride.actorLabel.slice(0, 120);
  } else if (typeof obj.actor_label === 'string' && obj.actor_label.trim()) {
    event.actor_label = obj.actor_label.trim().slice(0, 120);
  }

  return event;
}

export function filterEventsByRange(
  events: VisitorEvent[],
  range: AnalyticsTimeRange,
  nowMs: number = Date.now()
): VisitorEvent[] {
  if (range === 'all') return events;
  const windowMs =
    range === '24h'
      ? 24 * 60 * 60 * 1000
      : range === '7d'
      ? 7 * 24 * 60 * 60 * 1000
      : 30 * 24 * 60 * 60 * 1000;
  const cutoff = nowMs - windowMs;
  return events.filter((ev) => {
    const ts = Date.parse(ev.created_at);
    return !Number.isNaN(ts) && ts >= cutoff;
  });
}

function toIstDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  // Shift to IST (+05:30) for accurate Indian market daily buckets
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function formatShortDateLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  return `${day} ${months[m] || parts[1]}`;
}

export function computeVisitorAnalyticsSummary(
  events: VisitorEvent[],
  range: AnalyticsTimeRange = '30d',
  nowMs: number = Date.now()
): VisitorAnalyticsSummary {
  const filtered = filterEventsByRange(events, range, nowMs);

  const uniqueVisitors = new Set<string>();
  const uniqueSessions = new Set<string>();
  const websiteVisitors = new Set<string>();
  const appVisitors = new Set<string>();

  let totalPageViews = 0;
  let totalActions = 0;
  let websiteVisits = 0;
  let appVisits = 0;

  const platformSets: Record<VisitorPlatform, Set<string>> = {
    web_desktop: new Set(),
    web_mobile: new Set(),
    web_tablet: new Set(),
    app_pwa: new Set(),
  };
  const platformBreakdown: Record<
    VisitorPlatform,
    { events: number; page_views: number; unique_visitors: number }
  > = {
    web_desktop: { events: 0, page_views: 0, unique_visitors: 0 },
    web_mobile: { events: 0, page_views: 0, unique_visitors: 0 },
    web_tablet: { events: 0, page_views: 0, unique_visitors: 0 },
    app_pwa: { events: 0, page_views: 0, unique_visitors: 0 },
  };

  const userTypeSets: Record<VisitorUserType, Set<string>> = {
    guest: new Set(),
    member: new Set(),
    staff: new Set(),
  };
  const userTypeBreakdown: Record<VisitorUserType, { events: number; unique_visitors: number }> = {
    guest: { events: 0, unique_visitors: 0 },
    member: { events: 0, unique_visitors: 0 },
    staff: { events: 0, unique_visitors: 0 },
  };

  const actionCounts = new Map<VisitorEventType, number>();
  const pageStats = new Map<
    string,
    { page_title: string; views: number; visitors: Set<string> }
  >();
  const ipoStats = new Map<string, { label: string; views: number; visitors: Set<string> }>();
  const dailyBuckets = new Map<
    string,
    {
      visits: number;
      website_visits: number;
      app_visits: number;
      visitors: Set<string>;
      actions: number;
    }
  >();

  for (const ev of filtered) {
    uniqueVisitors.add(ev.visitor_id);
    uniqueSessions.add(ev.session_id);

    const isApp = isAppPlatform(ev.platform);
    if (isApp) {
      appVisitors.add(ev.visitor_id);
    } else {
      websiteVisitors.add(ev.visitor_id);
    }

    const pEntry = platformBreakdown[ev.platform];
    if (pEntry) {
      pEntry.events += 1;
      platformSets[ev.platform].add(ev.visitor_id);
    }

    const uEntry = userTypeBreakdown[ev.user_type];
    if (uEntry) {
      uEntry.events += 1;
      userTypeSets[ev.user_type].add(ev.visitor_id);
    }

    actionCounts.set(ev.event_type, (actionCounts.get(ev.event_type) || 0) + 1);

    const dateKey = toIstDateKey(ev.created_at);
    let day = dailyBuckets.get(dateKey);
    if (!day) {
      day = {
        visits: 0,
        website_visits: 0,
        app_visits: 0,
        visitors: new Set(),
        actions: 0,
      };
      dailyBuckets.set(dateKey, day);
    }
    day.visitors.add(ev.visitor_id);

    if (ev.event_type === 'page_view') {
      totalPageViews += 1;
      if (pEntry) pEntry.page_views += 1;
      if (isApp) {
        appVisits += 1;
        day.app_visits += 1;
      } else {
        websiteVisits += 1;
        day.website_visits += 1;
      }
      day.visits += 1;

      const existingPage = pageStats.get(ev.page_path) || {
        page_title: ev.page_title || ev.page_path,
        views: 0,
        visitors: new Set<string>(),
      };
      existingPage.views += 1;
      if (ev.page_title && existingPage.page_title === ev.page_path) {
        existingPage.page_title = ev.page_title;
      }
      existingPage.visitors.add(ev.visitor_id);
      pageStats.set(ev.page_path, existingPage);
    } else {
      totalActions += 1;
      day.actions += 1;
    }

    if (ev.event_type === 'ipo_view' || (ev.target_slug && ev.page_path.startsWith('/ipo/'))) {
      const slug =
        ev.target_slug || ev.page_path.replace(/^\/ipo\//, '').split('/')[0] || '';
      if (slug) {
        const existingIpo = ipoStats.get(slug) || {
          label: ev.page_title || slug,
          views: 0,
          visitors: new Set<string>(),
        };
        if (ev.event_type === 'ipo_view') {
          existingIpo.views += 1;
          if (ev.action_label && ev.action_label.startsWith('Viewed ')) {
            existingIpo.label = ev.action_label.replace(/^Viewed\s+/, '');
          }
        }
        existingIpo.visitors.add(ev.visitor_id);
        ipoStats.set(slug, existingIpo);
      }
    }
  }

  for (const plat of VALID_VISITOR_PLATFORMS) {
    platformBreakdown[plat].unique_visitors = platformSets[plat].size;
  }
  for (const ut of VALID_VISITOR_USER_TYPES) {
    userTypeBreakdown[ut].unique_visitors = userTypeSets[ut].size;
  }

  const actionBreakdown = Array.from(actionCounts.entries())
    .map(([event_type, count]) => ({
      event_type,
      label: EVENT_TYPE_LABELS[event_type] || event_type,
      count,
    }))
    .sort((a, b) => b.count - a.count);

  const topPages = Array.from(pageStats.entries())
    .map(([page_path, info]) => ({
      page_path,
      page_title: info.page_title,
      views: info.views,
      unique_visitors: info.visitors.size,
    }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 12);

  const topIpos = Array.from(ipoStats.entries())
    .filter(([, info]) => info.views > 0)
    .map(([slug, info]) => ({
      slug,
      label: info.label,
      views: info.views,
      unique_visitors: info.visitors.size,
    }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 12);

  const dailyTrend = Array.from(dailyBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, info]) => ({
      date,
      label: formatShortDateLabel(date),
      visits: info.visits,
      website_visits: info.website_visits,
      app_visits: info.app_visits,
      unique_visitors: info.visitors.size,
      actions: info.actions,
    }));

  return {
    total_events: filtered.length,
    total_page_views: totalPageViews,
    total_actions: totalActions,
    unique_visitors: uniqueVisitors.size,
    unique_sessions: uniqueSessions.size,
    website_visits: websiteVisits,
    website_unique_visitors: websiteVisitors.size,
    app_visits: appVisits,
    app_unique_visitors: appVisitors.size,
    platform_breakdown: platformBreakdown,
    user_type_breakdown: userTypeBreakdown,
    action_breakdown: actionBreakdown,
    top_pages: topPages,
    top_ipos: topIpos,
    daily_trend: dailyTrend,
  };
}
