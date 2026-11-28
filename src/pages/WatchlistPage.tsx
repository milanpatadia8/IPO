import React, { useEffect, useState, useMemo } from 'react';
import { api } from '../lib/api';
import { IPO } from '../types/ipo';
import { useWatchlist } from '../lib/watchlist';
import { useAuth } from '../lib/auth';
import { formatINR, formatIndianDate, getEffectiveMinInvestment } from '../lib/calculations';
import { usePageSEO, buildBreadcrumbSchema } from '../lib/seo';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { IPOAlertBox } from '../components/IPOAlertBox';
import { Bookmark, Trash2, ArrowRight, CheckCircle2, Cloud, LogIn } from 'lucide-react';

interface WatchlistPageProps {
  navigate: (route: string) => void;
  onOpenAllotment: (slug?: string) => void;
  onOpenLogin: () => void;
}

export const WatchlistPage: React.FC<WatchlistPageProps> = ({
  navigate,
  onOpenAllotment,
  onOpenLogin,
}) => {
  const { watchedSlugs, toggleWatchlist, clearWatchlist, cloudSynced } = useWatchlist();
  const { isSignedIn } = useAuth();
  const [allIpos, setAllIpos] = useState<IPO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getAllIPOs()
      .then((list) => {
        setAllIpos(list);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const breadcrumbs = useMemo(
    () => [
      { label: 'Home', path: '/' },
      { label: 'Saved Watchlist', path: '/watchlist' },
    ],
    []
  );

  usePageSEO({
    title: 'Saved IPO Watchlist & Milestone Alerts',
    description:
      'Track your saved Indian Mainboard and SME IPOs, upcoming open and close dates, live subscription multiples, allotment dates, and personalized email alerts.',
    path: '/watchlist',
    robots: 'noindex, follow',
    structuredData: [buildBreadcrumbSchema(breadcrumbs)],
  });

  const savedIpos = useMemo(() => {
    const bySlug = new Map(allIpos.map((i) => [i.slug, i]));
    return watchedSlugs
      .map((slug) => bySlug.get(slug))
      .filter((i): i is IPO => Boolean(i));
  }, [allIpos, watchedSlugs]);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(path);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="space-y-4">
        <Breadcrumbs items={breadcrumbs} navigate={navigate} />

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E6DFD3] pb-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9A5B13]">
              <Bookmark className="w-3.5 h-3.5" />
              <span>Personal IPO Tracker</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-[#1C1917]">
              Saved IPO Watchlist
            </h1>
            <p className="text-sm sm:text-base text-[#57534E]">
              Keep your shortlisted Mainboard and SME issues in one clean dashboard with open,
              close, allotment, and listing dates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            {isSignedIn && cloudSynced ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EEF6F0] border border-[#C6E2CE] text-[#14532D] font-medium rounded-lg">
                <Cloud className="w-3.5 h-3.5" />
                <span>Synced to your account</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#DFD6C7] hover:border-[#14532D] text-[#1C1917] font-medium rounded-lg transition-colors"
              >
                <LogIn className="w-3.5 h-3.5 text-[#14532D]" />
                <span>Sign in to sync across devices</span>
              </button>
            )}

            {savedIpos.length > 0 && (
              <button
                type="button"
                onClick={clearWatchlist}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-[#78716C] hover:text-[#B91C1C] bg-white border border-[#E6DFD3] rounded-lg transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Saved IPOs List */}
      {loading ? (
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-10 text-center text-sm text-[#78716C]">
          Loading your watchlist...
        </div>
      ) : savedIpos.length === 0 ? (
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-10 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-[#FAF8F4] border border-[#E6DFD3] text-[#9A5B13] flex items-center justify-center mx-auto">
            <Bookmark className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-display font-semibold text-[#1C1917]">
              Your IPO watchlist is empty
            </h2>
            <p className="text-sm text-[#57534E]">
              Click the bookmark icon next to any Mainboard or SME IPO across IPO Insiders to save
              it here for quick tracking.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <a
              href="/ipo/ongoing"
              onClick={(e) => handleLinkClick(e, '/ipo/ongoing')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14532D] hover:bg-[#0F3F22] text-white text-sm font-medium rounded-lg transition-colors"
            >
              <span>Browse Open IPOs</span>
              <ArrowRight className="w-4 h-4" />
            </a>
            <a
              href="/ipo/upcoming"
              onClick={(e) => handleLinkClick(e, '/ipo/upcoming')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-[#DFD6C7] hover:bg-[#FAF4E8] text-[#1C1917] text-sm font-medium rounded-lg transition-colors"
            >
              <span>Explore Upcoming Pipeline</span>
            </a>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {savedIpos.map((ipo) => {
            const minAmount = getEffectiveMinInvestment(ipo);
            const subTotal = ipo.latest_subscription?.total_multiple;
            return (
              <article
                key={ipo.id}
                className="bg-white border border-[#E6DFD3] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[#78716C]">
                      <span className="font-medium text-[#1C1917]">{ipo.category}</span>
                      <span>·</span>
                      <span>{ipo.exchange}</span>
                      <span>·</span>
                      <span
                        className={`font-semibold capitalize ${
                          ipo.status === 'ongoing'
                            ? 'text-[#14532D]'
                            : ipo.status === 'upcoming'
                            ? 'text-[#9A5B13]'
                            : 'text-[#57534E]'
                        }`}
                      >
                        {ipo.status === 'ongoing' ? 'Open' : ipo.status}
                      </span>
                    </div>
                    <a
                      href={`/ipo/${ipo.slug}`}
                      onClick={(e) => handleLinkClick(e, `/ipo/${ipo.slug}`)}
                      className="text-base font-display font-semibold text-[#1C1917] hover:text-[#14532D] block"
                    >
                      {ipo.company?.name || ipo.slug}
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleWatchlist(ipo.slug)}
                    title="Remove from watchlist"
                    aria-label={`Remove ${ipo.company?.name || ipo.slug} from watchlist`}
                    className="p-1.5 text-[#78716C] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-3 py-3 border-y border-[#F0EBE1] text-xs">
                  <div>
                    <div className="text-[#78716C]">Price Band</div>
                    <div className="font-mono font-medium text-[#1C1917] mt-0.5 tabular-nums">
                      {ipo.price_band_min && ipo.price_band_max
                        ? `₹${ipo.price_band_min}–₹${ipo.price_band_max}`
                        : ipo.issue_price
                        ? `₹${ipo.issue_price}`
                        : 'TBA'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#78716C]">Min Investment</div>
                    <div className="font-mono font-medium text-[#1C1917] mt-0.5 tabular-nums">
                      {minAmount ? formatINR(minAmount) : 'TBA'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#78716C]">Subscription</div>
                    <div className="font-mono font-semibold text-[#14532D] mt-0.5 tabular-nums">
                      {subTotal !== undefined ? `${subTotal.toFixed(2)}x` : '—'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
                  <div className="space-y-0.5 tabular-nums">
                    <div>
                      Bidding:{' '}
                      <strong className="font-medium text-[#1C1917]">
                        {ipo.open_date ? formatIndianDate(ipo.open_date) : 'TBA'}
                        {ipo.close_date ? ` – ${formatIndianDate(ipo.close_date)}` : ''}
                      </strong>
                    </div>
                    {ipo.allotment_date && (
                      <div>
                        Allotment:{' '}
                        <strong className="font-medium text-[#1C1917]">
                          {formatIndianDate(ipo.allotment_date)}
                        </strong>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenAllotment(ipo.slug)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1C1917] bg-[#FAF8F4] hover:bg-[#EFE9DE] border border-[#E6DFD3] rounded-lg transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#14532D]" />
                      <span>Allotment</span>
                    </button>
                    <a
                      href={`/ipo/${ipo.slug}`}
                      onClick={(e) => handleLinkClick(e, `/ipo/${ipo.slug}`)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-lg transition-colors"
                    >
                      <span>Details</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Email Alert Configuration */}
      <IPOAlertBox navigate={navigate} />
    </div>
  );
};
