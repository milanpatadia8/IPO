// =====================================================================
// Browser Visitor & Activity Tracker: src/lib/analytics.ts
// Lightweight, privacy-safe telemetry that records Website & App visits
// and user actions to Cloud Firestore (/visitor_events) and Express API.
// Never collects sensitive financial credentials (PAN, UPI, passwords).
// =====================================================================

import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  VisitorDeviceType,
  VisitorEvent,
  VisitorEventType,
  VisitorPlatform,
  VisitorUserType,
} from '../types/ipo';
import { EVENT_TYPE_LABELS } from './analytics-core';

const VISITOR_ID_KEY = 'ipo_insiders_visitor_id_v1';
const SESSION_ID_KEY = 'ipo_insiders_session_id_v1';
const SESSION_LAST_AT_KEY = 'ipo_insiders_session_ts_v1';
const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes inactivity rollover

const SESSION_TOKEN_STORAGE_KEY = 'ipo_insiders_session_token_v1';

interface TrackActorContext {
  userType: VisitorUserType;
  userId?: string;
  actorLabel?: string;
}

let currentActorContext: TrackActorContext = {
  userType: 'guest',
};

const recentDedupeMap = new Map<string, number>();

export function setAnalyticsActorContext(ctx: TrackActorContext): void {
  currentActorContext = ctx;
}

function randomId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    }
  } catch {
    // fallback below
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreateVisitorId(): string {
  if (typeof window === 'undefined') return 'v_server';
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,80}$/.test(existing)) {
      return existing;
    }
    const created = randomId('vis');
    window.localStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    return randomId('vis');
  }
}

export function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return 's_server';
  try {
    const now = Date.now();
    const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
    const lastTs = Number(window.sessionStorage.getItem(SESSION_LAST_AT_KEY) || '0');
    if (
      existing &&
      /^[a-zA-Z0-9_-]{4,80}$/.test(existing) &&
      lastTs > 0 &&
      now - lastTs < SESSION_TTL_MS
    ) {
      window.sessionStorage.setItem(SESSION_LAST_AT_KEY, String(now));
      return existing;
    }
    const created = randomId('ses');
    window.sessionStorage.setItem(SESSION_ID_KEY, created);
    window.sessionStorage.setItem(SESSION_LAST_AT_KEY, String(now));
    return created;
  } catch {
    return randomId('ses');
  }
}

export function detectVisitorPlatform(): {
  platform: VisitorPlatform;
  deviceType: VisitorDeviceType;
} {
  if (typeof window === 'undefined') {
    return { platform: 'web_desktop', deviceType: 'desktop' };
  }

  const ua = (navigator.userAgent || '').toLowerCase();
  const width = window.innerWidth || 1024;
  const isTablet =
    /ipad|tablet|(android(?!.*mobile))/.test(ua) || (width >= 768 && width <= 1024 && 'ontouchstart' in window);
  const isMobile =
    !isTablet && (/iphone|ipod|android.*mobile|windows phone|blackberry|mobile/.test(ua) || width < 768);
  const deviceType: VisitorDeviceType = isTablet ? 'tablet' : isMobile ? 'mobile' : 'desktop';

  const isStandalonePWA =
    (typeof window.matchMedia === 'function' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches)) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    document.referrer.startsWith('android-app://');

  if (isStandalonePWA) {
    return { platform: 'app_pwa', deviceType };
  }

  if (deviceType === 'mobile') return { platform: 'web_mobile', deviceType };
  if (deviceType === 'tablet') return { platform: 'web_tablet', deviceType };
  return { platform: 'web_desktop', deviceType };
}

function getSafeReferrer(): string | undefined {
  if (typeof document === 'undefined' || !document.referrer) return undefined;
  try {
    const parsed = new URL(document.referrer);
    if (parsed.origin === window.location.origin) return undefined;
    return `${parsed.hostname}${parsed.pathname}`.slice(0, 240);
  } catch {
    return undefined;
  }
}

export interface TrackEventOptions {
  event_type: VisitorEventType;
  page_path?: string;
  page_title?: string;
  action_label?: string;
  target_slug?: string;
  metadata_summary?: string;
  dedupeWindowMs?: number;
}

export function trackVisitorEvent(options: TrackEventOptions): void {
  if (typeof window === 'undefined') return;

  const pagePath = (options.page_path || window.location.pathname || '/').trim().slice(0, 240);
  // Skip internal admin console page views so public traffic metrics stay clean
  if (pagePath.startsWith('/admin') && options.event_type === 'page_view') {
    return;
  }

  const dedupeMs = options.dedupeWindowMs ?? (options.event_type === 'page_view' ? 2500 : 800);
  const dedupeKey = `${options.event_type}|${pagePath}|${options.target_slug || ''}|${options.action_label || ''}`;
  const now = Date.now();
  const prevTs = recentDedupeMap.get(dedupeKey) || 0;
  if (now - prevTs < dedupeMs) {
    return;
  }
  recentDedupeMap.set(dedupeKey, now);
  if (recentDedupeMap.size > 100) {
    recentDedupeMap.clear();
  }

  const { platform, deviceType } = detectVisitorPlatform();
  const visitorId = getOrCreateVisitorId();
  const sessionId = getOrCreateSessionId();
  const eventId = randomId('evt');
  const nowIso = new Date().toISOString();
  const fbUser = auth.currentUser;

  const effectiveUserType: VisitorUserType = fbUser
    ? currentActorContext.userType
    : currentActorContext.userType;

  const event: VisitorEvent = {
    id: eventId,
    visitor_id: visitorId,
    session_id: sessionId,
    event_type: options.event_type,
    platform,
    device_type: deviceType,
    page_path: pagePath.startsWith('/') ? pagePath : `/${pagePath}`,
    action_label: (options.action_label || EVENT_TYPE_LABELS[options.event_type]).slice(0, 200),
    user_type: effectiveUserType,
    created_at: nowIso,
  };

  const title = (options.page_title || document.title || '').trim();
  if (title) event.page_title = title.slice(0, 180);
  if (options.target_slug?.trim()) event.target_slug = options.target_slug.trim().slice(0, 160);
  if (options.metadata_summary?.trim()) {
    event.metadata_summary = options.metadata_summary.trim().slice(0, 240);
  }
  const ref = getSafeReferrer();
  if (ref) event.referrer = ref;
  if (currentActorContext.actorLabel?.trim()) {
    event.actor_label = currentActorContext.actorLabel.trim().slice(0, 120);
  }
  if (fbUser?.uid) {
    event.user_id = fbUser.uid;
  } else if (currentActorContext.userId && effectiveUserType !== 'guest') {
    event.user_id = currentActorContext.userId;
  }

  // 1. Persist to Cloud Firestore (/visitor_events/{eventId}) with schema-strict payload
  try {
    const firestorePayload: Record<string, unknown> = {
      id: event.id,
      visitor_id: event.visitor_id,
      session_id: event.session_id,
      event_type: event.event_type,
      platform: event.platform,
      device_type: event.device_type,
      page_path: event.page_path,
      action_label: event.action_label,
      // When Firebase Auth is not signed in, Firestore rules enforce user_type == 'guest' and no user_id
      user_type: fbUser ? event.user_type : 'guest',
      created_at: event.created_at,
      createdAt: serverTimestamp(),
    };
    if (event.page_title) firestorePayload.page_title = event.page_title;
    if (event.target_slug) firestorePayload.target_slug = event.target_slug;
    if (event.metadata_summary) firestorePayload.metadata_summary = event.metadata_summary;
    if (event.referrer) firestorePayload.referrer = event.referrer;
    if (event.actor_label) firestorePayload.actor_label = event.actor_label;
    if (fbUser?.uid) firestorePayload.user_id = fbUser.uid;

    void setDoc(doc(db, 'visitor_events', event.id), firestorePayload).catch(() => {
      // Silently ignore offline/transient telemetry failures so user UX is never disrupted
    });
  } catch {
    // Ignore
  }

  // 2. Also send to Express backend (/api/analytics/events) for local/Express mode & live resilience
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      const token = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // ignore storage error
    }

    void fetch('/api/analytics/events', {
      method: 'POST',
      headers,
      body: JSON.stringify(event),
      keepalive: true,
    }).catch(() => {
      // Non-blocking
    });
  } catch {
    // Ignore
  }
}
