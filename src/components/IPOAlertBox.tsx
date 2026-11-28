import React, { useState, useEffect } from 'react';
import { Bell, CheckCircle2, Bookmark, ArrowRight } from 'lucide-react';
import { useWatchlist } from '../lib/watchlist';
import { useAuth } from '../lib/auth';

interface IPOAlertBoxProps {
  navigate: (route: string) => void;
  compact?: boolean;
}

export const IPOAlertBox: React.FC<IPOAlertBoxProps> = ({ navigate, compact = false }) => {
  const { alertPrefs, saveAlertPrefs, savingPrefs, watchedSlugs, cloudSynced } = useWatchlist();
  const { isSignedIn } = useAuth();

  const [email, setEmail] = useState(alertPrefs.email);
  const [notifyOpen, setNotifyOpen] = useState(alertPrefs.notifyOpen);
  const [notifySubscription, setNotifySubscription] = useState(alertPrefs.notifySubscription);
  const [notifyAllotment, setNotifyAllotment] = useState(alertPrefs.notifyAllotment);
  const [notifyListing, setNotifyListing] = useState(alertPrefs.notifyListing);
  const [categories, setCategories] = useState<Array<'Mainboard' | 'SME'>>(alertPrefs.categories);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    setEmail(alertPrefs.email);
    setNotifyOpen(alertPrefs.notifyOpen);
    setNotifySubscription(alertPrefs.notifySubscription);
    setNotifyAllotment(alertPrefs.notifyAllotment);
    setNotifyListing(alertPrefs.notifyListing);
    setCategories(alertPrefs.categories);
  }, [alertPrefs]);

  const toggleCategory = (cat: 'Mainboard' | 'SME') => {
    setCategories((prev) => {
      if (prev.includes(cat)) {
        const next = prev.filter((c) => c !== cat);
        return next.length > 0 ? next : [cat];
      }
      return [...prev, cat];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage('');
    setErrorMessage('');

    try {
      await saveAlertPrefs({
        email,
        notifyOpen,
        notifySubscription,
        notifyAllotment,
        notifyListing,
        categories,
      });
      setStatusMessage(
        isSignedIn && cloudSynced
          ? 'Alert preferences saved to your account.'
          : 'Alert preferences saved on this device. Sign in to sync across devices.'
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save alert preferences.');
    }
  };

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(path);
  };

  return (
    <section
      aria-label="IPO Watchlist and Subscription Alerts"
      className={`bg-white border border-[#E6DFD3] rounded-xl ${compact ? 'p-5' : 'p-6 sm:p-7'}`}
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9A5B13]">
            <Bell className="w-3.5 h-3.5" />
            <span>IPO Alerts & Watchlist</span>
          </div>
          <h2 className="text-lg sm:text-xl font-display font-semibold tracking-tight text-[#1C1917]">
            Stay ahead of IPO open dates, live subscription & allotment
          </h2>
          <p className="text-sm text-[#57534E] leading-relaxed">
            Save Mainboard and SME IPOs to your watchlist and configure milestone reminders for
            issue openings, closing-day demand, and registrar allotment status.
          </p>

          <div className="pt-1 flex flex-wrap items-center gap-4 text-xs">
            <a
              href="/watchlist"
              onClick={(e) => handleLinkClick(e, '/watchlist')}
              className="inline-flex items-center gap-1.5 font-semibold text-[#14532D] hover:underline"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>View Saved Watchlist ({watchedSlugs.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
            <a
              href="/ipo/allotment"
              onClick={(e) => handleLinkClick(e, '/ipo/allotment')}
              className="font-medium text-[#57534E] hover:text-[#1C1917] hover:underline"
            >
              Allotment Status Hub
            </a>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="w-full lg:max-w-md space-y-3.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <label htmlFor="ipo-alert-email" className="sr-only">
              Email address for IPO updates
            </label>
            <input
              id="ipo-alert-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              className="flex-1 h-10 px-3.5 text-sm bg-[#FAF8F4] border border-[#DFD6C7] rounded-lg text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:bg-white focus:border-[#14532D]"
            />
            <button
              type="submit"
              disabled={savingPrefs}
              className="h-10 px-4 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3F22] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {savingPrefs ? 'Saving...' : 'Save Alerts'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#57534E]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyOpen}
                onChange={(e) => setNotifyOpen(e.target.checked)}
                className="accent-[#14532D] rounded-xs"
              />
              <span>Issue Open/Close</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={notifySubscription}
                onChange={(e) => setNotifySubscription(e.target.checked)}
                className="accent-[#14532D] rounded-xs"
              />
              <span>Subscription Updates</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyAllotment}
                onChange={(e) => setNotifyAllotment(e.target.checked)}
                className="accent-[#14532D] rounded-xs"
              />
              <span>Allotment Out</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyListing}
                onChange={(e) => setNotifyListing(e.target.checked)}
                className="accent-[#14532D] rounded-xs"
              />
              <span>Listing Debut</span>
            </label>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#57534E]">
            <span className="font-medium text-[#1C1917]">Segments:</span>
            {(['Mainboard', 'SME'] as const).map((cat) => (
              <label key={cat} className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={categories.includes(cat)}
                  onChange={() => toggleCategory(cat)}
                  className="accent-[#14532D] rounded-xs"
                />
                <span>{cat}</span>
              </label>
            ))}
          </div>

          {statusMessage && (
            <div className="flex items-center gap-1.5 text-xs text-[#14532D] font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
          {errorMessage && <p className="text-xs text-[#B91C1C]">{errorMessage}</p>}
        </form>
      </div>
    </section>
  );
};
