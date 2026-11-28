import React, { useEffect, useState, useMemo } from 'react';
import { api } from '../lib/api';
import { IPO, IPOCategory, IPOStatus } from '../types/ipo';
import {
  formatINR,
  formatIndianDate,
  calculateIndicativeGainPercentage,
  calculateListingGainPercentage,
  getEffectiveMinInvestment,
} from '../lib/calculations';
import {
  usePageSEO,
  buildBreadcrumbSchema,
  buildCollectionSchema,
  buildFAQSchema,
  FAQItem,
} from '../lib/seo';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { WatchlistButton } from '../components/WatchlistButton';
import { IPOAlertBox } from '../components/IPOAlertBox';
import { SEOContentBlock } from '../components/SEOContentBlock';
import { Search, ArrowUpDown, Clock } from 'lucide-react';

interface CategoryIPOsPageProps {
  category: IPOCategory;
  navigate: (route: string) => void;
}

const MAINBOARD_FAQS: FAQItem[] = [
  {
    question: 'What is a Mainboard IPO in India?',
    answer:
      'A Mainboard IPO is a public equity issue listed on the primary boards of NSE (National Stock Exchange) and/or BSE (Bombay Stock Exchange). Mainboard issues are reviewed by SEBI through DRHP and RHP filings and typically require a minimum retail investment of around ₹13,000 to ₹15,000 per lot.',
  },
  {
    question: 'How is the Mainboard IPO retail quota allocated?',
    answer:
      'In most book-built Mainboard IPOs under SEBI ICDR regulations, up to 35% of the net issue is reserved for Retail Individual Investors (applications up to ₹2,00,000), 15% for Non-Institutional Investors (sHNI and bHNI), and 50% for Qualified Institutional Buyers (QIB).',
  },
  {
    question: 'When do Mainboard IPO shares credit to Demat accounts?',
    answer:
      'Under SEBI’s T+3 listing timeline, the basis of allotment is typically finalized on T+1 after issue closure, refunds/UPI mandate releases and Demat share credits occur on T+2, and shares list on NSE and BSE on T+3.',
  },
];

const SME_FAQS: FAQItem[] = [
  {
    question: 'What is an SME IPO on NSE Emerge or BSE SME?',
    answer:
      'An SME (Small and Medium Enterprise) IPO enables emerging Indian companies to raise equity capital on dedicated exchange platforms — NSE Emerge or BSE SME — with tailored listing eligibility norms and market-maker liquidity support.',
  },
  {
    question: 'Why is the minimum investment higher for SME IPOs?',
    answer:
      'Unlike Mainboard IPOs, SME IPO lots are structured for larger ticket sizes (historically ₹1,00,000+ per retail application or two-lot minimums under updated SEBI norms) so participants understand the lower post-listing liquidity and higher volatility profile of SME shares.',
  },
  {
    question: 'How can I check SME IPO subscription and allotment status?',
    answer:
      'Live SME IPO subscription numbers are published by NSE Emerge and BSE SME during market hours. After bidding closes, allotment status is published by the appointed registrar (such as Bigshare, KFinTech, Skyline, or Maashitla) using your PAN or Application Number.',
  },
];

export const CategoryIPOsPage: React.FC<CategoryIPOsPageProps> = ({ category, navigate }) => {
  const isMainboard = category === 'Mainboard';
  const routePath = isMainboard ? '/ipo/mainboard' : '/ipo/sme';

  const [ipos, setIpos] = useState<IPO[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<IPOStatus | 'all'>('all');
  const [exchangeFilter, setExchangeFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'size_desc' | 'name_asc'>('date_desc');

  useEffect(() => {
    setLoading(true);
    setStatusFilter('all');
    setExchangeFilter('all');
    setSearch('');
    api
      .getAllIPOs({ category })
      .then((data) => {
        setIpos(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [category]);

  const breadcrumbs = useMemo(
    () => [
      { label: 'Home', path: '/' },
      { label: isMainboard ? 'Mainboard IPOs' : 'SME IPOs', path: routePath },
    ],
    [isMainboard, routePath]
  );

  const faqs = isMainboard ? MAINBOARD_FAQS : SME_FAQS;

  const pageTitle = isMainboard
    ? 'Mainboard IPOs India – Live, Upcoming & Listed NSE/BSE Issues'
    : 'SME IPOs India – NSE Emerge & BSE SME Issues, Dates & Lot Sizes';
  const pageDescription = isMainboard
    ? 'Track active, upcoming, and recently listed Mainboard IPOs on NSE and BSE. Compare price bands, minimum retail investment, live QIB/NII/Retail subscription status, and allotment dates.'
    : 'Track live, upcoming, and listed SME IPOs on NSE Emerge and BSE SME. View lot sizes, minimum investment, subscription demand, indicative unlisted prices, and registrar allotment portals.';

  usePageSEO({
    title: pageTitle,
    description: pageDescription,
    path: routePath,
    keywords: isMainboard
      ? ['Mainboard IPOs', 'NSE IPO', 'BSE IPO', 'Upcoming Mainboard IPOs', 'Live IPO Subscription Status']
      : ['SME IPOs', 'NSE Emerge IPO', 'BSE SME IPO', 'Upcoming SME IPOs', 'SME IPO Subscription Status'],
    structuredData: [
      buildBreadcrumbSchema(breadcrumbs),
      buildCollectionSchema({
        name: isMainboard ? 'Mainboard IPOs in India' : 'SME IPOs in India',
        description: pageDescription,
        path: routePath,
        ipos,
      }),
      buildFAQSchema(faqs),
    ],
  });

  const stats = useMemo(() => {
    const open = ipos.filter((i) => i.status === 'ongoing').length;
    const upcoming = ipos.filter((i) => i.status === 'upcoming').length;
    const closed = ipos.filter((i) => i.status === 'closed').length;
    const listed = ipos.filter((i) => i.status === 'listed').length;
    return { total: ipos.length, open, upcoming, closed, listed };
  }, [ipos]);

  const latestUpdate = useMemo(() => {
    const dates = ipos
      .map((i) => i.data_verified_at || i.updated_at)
      .filter((d): d is string => Boolean(d))
      .sort()
      .reverse();
    return dates[0] ? formatIndianDate(dates[0]) : undefined;
  }, [ipos]);

  const filtered = useMemo(() => {
    let list = [...ipos];
    if (statusFilter !== 'all') {
      list = list.filter((i) => i.status === statusFilter);
    }
    if (exchangeFilter !== 'all') {
      list = list.filter((i) => i.exchange.toLowerCase().includes(exchangeFilter.toLowerCase()));
    }
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter(
        (i) =>
          (i.company?.name || '').toLowerCase().includes(q) ||
          i.slug.toLowerCase().includes(q) ||
          i.exchange.toLowerCase().includes(q) ||
          (i.company?.industry || '').toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => {
      if (sortBy === 'date_asc') {
        return (
          new Date(a.open_date || a.listing_date || a.created_at || 0).getTime() -
          new Date(b.open_date || b.listing_date || b.created_at || 0).getTime()
        );
      }
      if (sortBy === 'size_desc') {
        return (b.issue_size || 0) - (a.issue_size || 0);
      }
      if (sortBy === 'name_asc') {
        return (a.company?.name || a.slug).localeCompare(b.company?.name || b.slug);
      }
      return (
        new Date(b.open_date || b.listing_date || b.created_at || 0).getTime() -
        new Date(a.open_date || a.listing_date || a.created_at || 0).getTime()
      );
    });
    return list;
  }, [ipos, statusFilter, exchangeFilter, search, sortBy]);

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
            <div className="text-xs font-semibold uppercase tracking-wider text-[#9A5B13]">
              {isMainboard ? 'NSE & BSE Mainboard' : 'NSE Emerge & BSE SME'}
            </div>
            <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-[#1C1917]">
              {isMainboard ? 'Mainboard IPOs in India' : 'SME IPOs in India'}
            </h1>
            <p className="text-sm sm:text-base text-[#57534E] leading-relaxed">
              {isMainboard
                ? 'Verified tracking for NSE and BSE Mainboard public issues — open subscription windows, price bands, minimum retail lot investments, and listing performance.'
                : 'Focused coverage of NSE Emerge and BSE SME public offerings — lot sizes, minimum ticket size, live demand multiples, and post-listing performance.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[#57534E]">
            {latestUpdate && (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[#9A5B13]" />
                <span>Updated {latestUpdate}</span>
              </span>
            )}
            <a
              href={isMainboard ? '/ipo/sme' : '/ipo/mainboard'}
              onClick={(e) => handleLinkClick(e, isMainboard ? '/ipo/sme' : '/ipo/mainboard')}
              className="px-3 py-1.5 bg-white border border-[#DFD6C7] hover:border-[#14532D] text-[#1C1917] font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              Switch to {isMainboard ? 'SME IPOs' : 'Mainboard IPOs'}
            </a>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Open Now', value: stats.open, accent: 'text-[#14532D]', status: 'ongoing' as const },
            { label: 'Upcoming', value: stats.upcoming, accent: 'text-[#9A5B13]', status: 'upcoming' as const },
            { label: 'Closed / Allotment', value: stats.closed, accent: 'text-[#44403C]', status: 'closed' as const },
            { label: 'Listed', value: stats.listed, accent: 'text-[#1C1917]', status: 'listed' as const },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => setStatusFilter(statusFilter === item.status ? 'all' : item.status)}
              className={`text-left bg-white border rounded-xl p-4 transition-colors ${
                statusFilter === item.status
                  ? 'border-[#14532D] bg-[#F5FBF7]'
                  : 'border-[#E6DFD3] hover:border-[#D6C7B2]'
              }`}
            >
              <div className="text-xs font-medium text-[#78716C]">{item.label}</div>
              <div className={`text-2xl font-display font-bold mt-1 tabular-nums ${item.accent}`}>
                {item.value}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Filter & Sort Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'ongoing', 'upcoming', 'closed', 'listed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-white text-[#57534E] border-[#E6DFD3] hover:text-[#1C1917]'
              }`}
            >
              {st === 'all'
                ? `All (${stats.total})`
                : st === 'ongoing'
                ? 'Open'
                : st.charAt(0).toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-[#A8A29E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${category} IPOs...`}
              aria-label={`Search ${category} IPOs`}
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-[#DFD6C7] rounded-lg text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#14532D]"
            />
          </div>

          <select
            value={exchangeFilter}
            onChange={(e) => setExchangeFilter(e.target.value)}
            aria-label="Filter by exchange"
            className="h-9 px-3 text-xs font-medium bg-white border border-[#DFD6C7] rounded-lg text-[#1C1917] focus:outline-none focus:border-[#14532D]"
          >
            <option value="all">All Exchanges</option>
            {isMainboard ? (
              <>
                <option value="NSE">NSE</option>
                <option value="BSE">BSE</option>
              </>
            ) : (
              <>
                <option value="NSE Emerge">NSE Emerge</option>
                <option value="BSE SME">BSE SME</option>
              </>
            )}
          </select>

          <div className="inline-flex items-center gap-1.5 h-9 px-2.5 bg-white border border-[#DFD6C7] rounded-lg">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#78716C]" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort IPOs"
              className="text-xs font-medium bg-transparent text-[#1C1917] focus:outline-none"
            >
              <option value="date_desc">Latest Dates</option>
              <option value="date_asc">Earliest Dates</option>
              <option value="size_desc">Largest Issue Size</option>
              <option value="name_asc">Company A–Z</option>
            </select>
          </div>
        </div>
      </div>

      {/* IPO Table */}
      <div className="bg-white border border-[#E6DFD3] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF8F4] border-b border-[#E6DFD3] text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                <th className="py-3 pl-4 pr-2 w-9">
                  <span className="sr-only">Save</span>
                </th>
                <th className="py-3 px-3">Company & Exchange</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Issue Dates</th>
                <th className="py-3 px-3 text-right">Price Band</th>
                <th className="py-3 px-3 text-right">Min Investment</th>
                <th className="py-3 px-3 text-right">Subscription</th>
                <th className="py-3 px-4 text-right">Unlisted / Listing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE9DE] text-sm">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-[#78716C]">
                    Loading {category} IPO catalog...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-[#78716C]">
                    No {category} IPOs match your current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((ipo) => {
                  const basePrice = ipo.issue_price || ipo.price_band_max;
                  const minAmount = getEffectiveMinInvestment(ipo);
                  const minShares = ipo.min_investment_multiples?.min_shares ?? ipo.lot_size;
                  const subTotal = ipo.latest_subscription?.total_multiple;
                  const listingGain = ipo.listing_result
                    ? calculateListingGainPercentage(
                        ipo.listing_result.issue_price,
                        ipo.listing_result.listing_price
                      )
                    : null;
                  const estGain = calculateIndicativeGainPercentage(
                    basePrice,
                    ipo.latest_gmp?.gmp_amount
                  );

                  return (
                    <tr key={ipo.id} className="hover:bg-[#FAF8F4] transition-colors">
                      <td className="py-3.5 pl-4 pr-2 align-middle">
                        <WatchlistButton slug={ipo.slug} companyName={ipo.company?.name} />
                      </td>
                      <td className="py-3.5 px-3 align-middle">
                        <a
                          href={`/ipo/${ipo.slug}`}
                          onClick={(e) => handleLinkClick(e, `/ipo/${ipo.slug}`)}
                          className="font-semibold text-[#1C1917] hover:text-[#14532D] transition-colors block"
                        >
                          {ipo.company?.name || ipo.slug}
                        </a>
                        <div className="text-xs text-[#78716C] mt-0.5">
                          {ipo.exchange}
                          {ipo.issue_size ? ` · ₹${ipo.issue_size.toLocaleString('en-IN')} Cr` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold capitalize ${
                            ipo.status === 'ongoing'
                              ? 'text-[#14532D]'
                              : ipo.status === 'upcoming'
                              ? 'text-[#9A5B13]'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {ipo.status === 'ongoing' ? 'Open' : ipo.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 align-middle text-xs text-[#57534E] whitespace-nowrap tabular-nums">
                        {ipo.open_date && ipo.close_date
                          ? `${formatIndianDate(ipo.open_date)} – ${formatIndianDate(ipo.close_date)}`
                          : ipo.open_date
                          ? `Opens ${formatIndianDate(ipo.open_date)}`
                          : 'Dates TBA'}
                      </td>
                      <td className="py-3.5 px-3 align-middle text-right font-mono text-xs text-[#1C1917] whitespace-nowrap tabular-nums">
                        {ipo.price_band_min && ipo.price_band_max
                          ? `₹${ipo.price_band_min}–₹${ipo.price_band_max}`
                          : ipo.issue_price
                          ? `₹${ipo.issue_price}`
                          : 'TBA'}
                      </td>
                      <td className="py-3.5 px-3 align-middle text-right font-mono text-xs text-[#1C1917] whitespace-nowrap tabular-nums">
                        {minAmount ? (
                          <div>
                            <div className="font-medium">{formatINR(minAmount)}</div>
                            {minShares && (
                              <div className="text-[11px] text-[#78716C]">
                                {minShares.toLocaleString('en-IN')} sh
                              </div>
                            )}
                          </div>
                        ) : (
                          'TBA'
                        )}
                      </td>
                      <td className="py-3.5 px-3 align-middle text-right font-mono text-xs whitespace-nowrap tabular-nums">
                        {subTotal !== undefined ? (
                          <span className="font-semibold text-[#1C1917]">{subTotal.toFixed(2)}x</span>
                        ) : (
                          <span className="text-[#A8A29E]">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-middle text-right font-mono text-xs whitespace-nowrap tabular-nums">
                        {listingGain !== null ? (
                          <span
                            className={`font-semibold ${
                              listingGain >= 0 ? 'text-[#14532D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            Listed {listingGain >= 0 ? '+' : ''}
                            {listingGain.toFixed(1)}%
                          </span>
                        ) : ipo.latest_gmp ? (
                          <span
                            className={`font-medium ${
                              ipo.latest_gmp.gmp_amount >= 0 ? 'text-[#14532D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {ipo.latest_gmp.gmp_amount >= 0 ? '+' : ''}₹{ipo.latest_gmp.gmp_amount}
                            {estGain !== null ? ` (${estGain >= 0 ? '+' : ''}${estGain.toFixed(0)}%)` : ''}
                          </span>
                        ) : (
                          <span className="text-[#A8A29E]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Watchlist & Alert Box */}
      <IPOAlertBox navigate={navigate} compact />

      {/* Editorial Guide, FAQs & Cross-Links */}
      <SEOContentBlock
        guideHeading={
          isMainboard
            ? 'How to Evaluate Mainboard IPOs in India'
            : 'Key Factors to Check Before Applying in SME IPOs'
        }
        guideIntro={
          isMainboard
            ? 'Before bidding via UPI or ASBA on NSE or BSE, verify official prospectus fundamentals alongside real-time institutional demand.'
            : 'SME IPOs on NSE Emerge and BSE SME carry larger lot minimums and distinct liquidity rules compared to Mainboard offerings.'
        }
        guidePoints={
          isMainboard
            ? [
                {
                  title: 'Fresh Issue vs. Offer for Sale (OFS)',
                  body: 'Fresh issue proceeds go directly toward company expansion or debt reduction, whereas OFS proceeds go to existing selling shareholders.',
                },
                {
                  title: 'QIB & NII Day-3 Subscription',
                  body: 'Institutional (QIB) bidding typically accelerates on the final day. Strong QIB demand reflects institutional validation of the price band.',
                },
                {
                  title: 'Official RHP & Registrar Verification',
                  body: 'Always cross-check valuation ratios, risk factors, and financial statements in the Red Herring Prospectus filed with SEBI.',
                },
              ]
            : [
                {
                  title: 'Higher Lot Ticket & Market Makers',
                  body: 'SME shares trade in fixed lot multiples even after listing, with designated market makers providing two-way quotes for the initial period.',
                },
                {
                  title: 'Exchange Platform Differences',
                  body: 'Verify whether the company is listing on NSE Emerge or BSE SME, and check the official exchange circular for exact lot size and cut-off timings.',
                },
                {
                  title: 'Indicative Unlisted Price Caution',
                  body: 'Pre-listing unlisted references for thinly traded SME issues can fluctuate sharply and do not represent official exchange discovery.',
                },
              ]
        }
        faqs={faqs}
        relatedLinks={[
          {
            label: isMainboard ? 'SME IPOs India' : 'Mainboard IPOs India',
            description: isMainboard
              ? 'Track NSE Emerge & BSE SME public issues and lot sizes.'
              : 'Track NSE & BSE Mainboard issues, price bands, and retail quotas.',
            path: isMainboard ? '/ipo/sme' : '/ipo/mainboard',
          },
          {
            label: 'Live IPO Subscription',
            description: 'Monitor open IPOs and real-time QIB, NII & Retail demand.',
            path: '/ipo/ongoing',
          },
          {
            label: 'IPO Allotment Status',
            description: 'Check allotment by PAN via Link Intime, KFinTech & Bigshare.',
            path: '/ipo/allotment',
          },
          {
            label: 'IPO Calendar',
            description: 'Full schedule of open, close, allotment & listing dates.',
            path: '/calendar',
          },
        ]}
        navigate={navigate}
        lastUpdatedText={latestUpdate}
      />
    </div>
  );
};
