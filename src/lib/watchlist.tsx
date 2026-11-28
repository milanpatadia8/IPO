import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, OperationType, handleFirestoreError } from './firebase';
import { useAuth } from './auth';
import { trackVisitorEvent } from './analytics';

export interface IPOAlertPreferences {
  email: string;
  notifyOpen: boolean;
  notifySubscription: boolean;
  notifyAllotment: boolean;
  notifyListing: boolean;
  categories: Array<'Mainboard' | 'SME'>;
  updatedAt?: string;
}

const WATCHLIST_STORAGE_KEY = 'ipo_insiders_watchlist_v1';
const ALERTS_STORAGE_KEY = 'ipo_insiders_alert_prefs_v1';

const DEFAULT_ALERT_PREFS: IPOAlertPreferences = {
  email: '',
  notifyOpen: true,
  notifySubscription: true,
  notifyAllotment: true,
  notifyListing: false,
  categories: ['Mainboard', 'SME'],
};

interface WatchlistContextValue {
  watchedSlugs: string[];
  alertPrefs: IPOAlertPreferences;
  isWatched: (slug: string) => boolean;
  toggleWatchlist: (slug: string) => void;
  clearWatchlist: () => void;
  saveAlertPrefs: (prefs: IPOAlertPreferences) => Promise<void>;
  savingPrefs: boolean;
  cloudSynced: boolean;
}

const WatchlistContext = createContext<WatchlistContextValue | null>(null);

function loadLocalWatchlist(): string[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((s) => s.trim())
      )
    ).slice(0, 100);
  } catch {
    return [];
  }
}

function loadLocalAlertPrefs(): IPOAlertPreferences {
  try {
    const raw = localStorage.getItem(ALERTS_STORAGE_KEY);
    if (!raw) return DEFAULT_ALERT_PREFS;
    const parsed = JSON.parse(raw) as Partial<IPOAlertPreferences>;
    const cats: Array<'Mainboard' | 'SME'> = Array.isArray(parsed.categories)
      ? parsed.categories.filter((c): c is 'Mainboard' | 'SME' => c === 'Mainboard' || c === 'SME')
      : ['Mainboard', 'SME'];
    return {
      email: typeof parsed.email === 'string' ? parsed.email.slice(0, 254) : '',
      notifyOpen: parsed.notifyOpen !== false,
      notifySubscription: parsed.notifySubscription !== false,
      notifyAllotment: parsed.notifyAllotment !== false,
      notifyListing: Boolean(parsed.notifyListing),
      categories: cats.length > 0 ? cats : ['Mainboard', 'SME'],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
    };
  } catch {
    return DEFAULT_ALERT_PREFS;
  }
}

export const WatchlistProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile, isCloudConnected } = useAuth();
  const [watchedSlugs, setWatchedSlugs] = useState<string[]>(() => loadLocalWatchlist());
  const [alertPrefs, setAlertPrefs] = useState<IPOAlertPreferences>(() => loadLocalAlertPrefs());
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);

  const persistToCloud = useCallback(
    async (nextSlugs: string[], nextPrefs: IPOAlertPreferences) => {
      const fbUser = auth.currentUser;
      if (!fbUser || !fbUser.emailVerified) return;

      const nowIso = new Date().toISOString();
      const docRef = doc(db, 'user_watchlists', fbUser.uid);
      const cleanSlugs = Array.from(
        new Set(nextSlugs.filter((s) => /^[a-z0-9-]{1,160}$/.test(s)))
      ).slice(0, 100);
      const cleanCategories = (
        nextPrefs.categories.length > 0 ? nextPrefs.categories : ['Mainboard', 'SME']
      ).filter((c): c is 'Mainboard' | 'SME' => c === 'Mainboard' || c === 'SME');

      const payload: Record<string, unknown> = {
        userId: fbUser.uid,
        watchedSlugs: cleanSlugs,
        alertEmail: (nextPrefs.email || fbUser.email || '').trim().toLowerCase().slice(0, 254),
        notifyOpen: Boolean(nextPrefs.notifyOpen),
        notifySubscription: Boolean(nextPrefs.notifySubscription),
        notifyAllotment: Boolean(nextPrefs.notifyAllotment),
        notifyListing: Boolean(nextPrefs.notifyListing),
        categories: cleanCategories.length > 0 ? cleanCategories : ['Mainboard', 'SME'],
        updated_at: nowIso,
        updatedAt: serverTimestamp(),
      };

      try {
        const existingSnap = await getDoc(docRef);
        if (existingSnap.exists()) {
          const existingData = existingSnap.data();
          await setDoc(docRef, {
            ...payload,
            createdAt: existingData.createdAt || serverTimestamp(),
          });
        } else {
          await setDoc(docRef, {
            ...payload,
            createdAt: serverTimestamp(),
          });
        }
        setCloudSynced(true);
      } catch (err) {
        console.warn('Cloud watchlist sync deferred:', err);
      }
    },
    []
  );

  // Sync from Cloud Firestore when a verified user signs in
  useEffect(() => {
    let active = true;
    const fbUser = auth.currentUser;
    if (!profile || !isCloudConnected || !fbUser || !fbUser.emailVerified) {
      setCloudSynced(false);
      return;
    }

    const syncFromCloud = async () => {
      try {
        const docRef = doc(db, 'user_watchlists', fbUser.uid);
        const snap = await getDoc(docRef);
        if (!active) return;

        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          const remoteSlugs = Array.isArray(data.watchedSlugs)
            ? data.watchedSlugs.filter((s): s is string => typeof s === 'string')
            : [];
          const localSlugs = loadLocalWatchlist();
          const mergedSlugs = Array.from(new Set([...remoteSlugs, ...localSlugs])).slice(0, 100);

          const remoteCats: Array<'Mainboard' | 'SME'> = Array.isArray(data.categories)
            ? data.categories.filter((c): c is 'Mainboard' | 'SME' => c === 'Mainboard' || c === 'SME')
            : ['Mainboard', 'SME'];

          const mergedPrefs: IPOAlertPreferences = {
            email:
              typeof data.alertEmail === 'string' && data.alertEmail
                ? data.alertEmail
                : profile.email || '',
            notifyOpen: data.notifyOpen !== false,
            notifySubscription: data.notifySubscription !== false,
            notifyAllotment: data.notifyAllotment !== false,
            notifyListing: Boolean(data.notifyListing),
            categories: remoteCats.length > 0 ? remoteCats : ['Mainboard', 'SME'],
            updatedAt: typeof data.updated_at === 'string' ? data.updated_at : undefined,
          };

          setWatchedSlugs(mergedSlugs);
          setAlertPrefs(mergedPrefs);
          try {
            localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(mergedSlugs));
            localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(mergedPrefs));
          } catch {
            // ignore storage errors
          }

          if (mergedSlugs.length > remoteSlugs.length) {
            await persistToCloud(mergedSlugs, mergedPrefs);
          } else {
            setCloudSynced(true);
          }
        } else {
          // Initialize cloud watchlist with local state + user's email
          const localPrefs = loadLocalAlertPrefs();
          const initialPrefs: IPOAlertPreferences = {
            ...localPrefs,
            email: localPrefs.email || profile.email || '',
          };
          setAlertPrefs(initialPrefs);
          setCloudSynced(true);
        }
      } catch (err) {
        console.warn('Could not load cloud watchlist:', err);
      }
    };

    syncFromCloud();
    return () => {
      active = false;
    };
  }, [profile, isCloudConnected, persistToCloud]);

  const isWatched = useCallback(
    (slug: string) => watchedSlugs.includes(slug),
    [watchedSlugs]
  );

  const toggleWatchlist = useCallback(
    (slug: string) => {
      const clean = slug.trim();
      if (!clean) return;
      setWatchedSlugs((prev) => {
        const exists = prev.includes(clean);
        const next = exists ? prev.filter((s) => s !== clean) : [clean, ...prev].slice(0, 100);
        try {
          localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage error
        }
        persistToCloud(next, alertPrefs);
        trackVisitorEvent({
          event_type: 'watchlist_toggle',
          target_slug: clean,
          action_label: exists ? `Removed ${clean} from Watchlist` : `Saved ${clean} to Watchlist`,
          metadata_summary: `Watchlist size: ${next.length}`,
        });
        return next;
      });
    },
    [alertPrefs, persistToCloud]
  );

  const clearWatchlist = useCallback(() => {
    setWatchedSlugs([]);
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify([]));
    } catch {
      // ignore storage error
    }
    persistToCloud([], alertPrefs);
  }, [alertPrefs, persistToCloud]);

  const saveAlertPrefs = useCallback(
    async (nextInput: IPOAlertPreferences) => {
      setSavingPrefs(true);
      try {
        const cleanEmail = nextInput.email.trim().toLowerCase().slice(0, 254);
        if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          throw new Error('Please enter a valid email address for IPO alerts.');
        }

        const nextPrefs: IPOAlertPreferences = {
          email: cleanEmail,
          notifyOpen: Boolean(nextInput.notifyOpen),
          notifySubscription: Boolean(nextInput.notifySubscription),
          notifyAllotment: Boolean(nextInput.notifyAllotment),
          notifyListing: Boolean(nextInput.notifyListing),
          categories:
            nextInput.categories.length > 0 ? nextInput.categories : ['Mainboard', 'SME'],
          updatedAt: new Date().toISOString(),
        };

        setAlertPrefs(nextPrefs);
        try {
          localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(nextPrefs));
        } catch {
          // ignore storage error
        }

        const fbUser = auth.currentUser;
        if (fbUser && fbUser.emailVerified) {
          try {
            await persistToCloud(watchedSlugs, nextPrefs);
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `user_watchlists/${fbUser.uid}`);
          }
        }
      } finally {
        setSavingPrefs(false);
      }
    },
    [watchedSlugs, persistToCloud]
  );

  return (
    <WatchlistContext.Provider
      value={{
        watchedSlugs,
        alertPrefs,
        isWatched,
        toggleWatchlist,
        clearWatchlist,
        saveAlertPrefs,
        savingPrefs,
        cloudSynced,
      }}
    >
      {children}
    </WatchlistContext.Provider>
  );
};

export function useWatchlist(): WatchlistContextValue {
  const ctx = useContext(WatchlistContext);
  if (!ctx) {
    throw new Error('useWatchlist must be used inside WatchlistProvider');
  }
  return ctx;
}
