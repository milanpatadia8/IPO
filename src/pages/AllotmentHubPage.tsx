import React, { useEffect, useState, useMemo } from 'react';
import { api } from '../lib/api';
import { IPO } from '../types/ipo';
import { formatIndianDate } from '../lib/calculations';
import {
  usePageSEO,
  buildBreadcrumbSchema,
  buildFAQSchema,
  FAQItem,
} from '../lib/seo';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { SEOContentBlock } from '../components/SEOContentBlock';
import { IPOAlertBox } from '../components/IPOAlertBox';
import { Search, ExternalLink, CheckCircle2, ShieldCheck } from 'lucide-react';

interface AllotmentHubPageProps {
  navigate: (route: string) => void;
  onOpenAllotment: (slug?: string) => void;
}

const REGISTRAR_PORTALS = [
  {
    name: 'MUFG Intime (Link Intime)',
    url: 'https://linkintime.co.in/initial_offerings/public-issues.html',
    coverage: 'Major Mainboard & SME IPOs across NSE & BSE',
    methods: 'PAN, Application No, DP/Client ID, Account No',
  },
  {
    name: 'KFin Technologies (KFinTech)',
    url: 'https://kosmic.kfintech.com/ipostatus/',
    coverage: 'Large-cap Mainboard & growth IPO issues',
    methods: 'PAN, Application Number, Demat Account',
  },
  {
    name: 'Bigshare Services',
    url: 'https://www.bigshareonline.com/ipo_Allotment.html',
    coverage: 'Leading registrar for SME & Mid-cap IPOs',
    methods: 'PAN, Application No, Beneficiary ID',
  },
  {
    name: 'Maashitla Securities',
    url: 'https://maashitla.com/allotment-status',
    coverage: 'NSE Emerge & BSE SME public offerings',
    methods: 'PAN, Application No, Demat Account',
  },
  {
    name: 'Skyline Financial Services',
    url: 'https://www.skylinerta.com/ipo.php',
    coverage: 'SME & Mainboard issues',
    methods: 'PAN, Application No, DP/Client ID',
  },
  {
    name: 'Cameo Corporate Services',
    url: 'https://ipo.cameoindia.com/',
    coverage: 'Mainboard & regional corporate IPOs',
    methods: 'PAN, Application No, DP/Client ID',
  },
];

const ALLOTMENT_FAQS: FAQItem[] = [
  {
    question: 'How do I check Indian IPO allotment status using my PAN?',
    answer:
      'Identify the official registrar for the IPO (such as MUFG Link Intime, KFinTech, Bigshare, or Maashitla), open their allotment status portal, select the IPO name from the dropdown, enter your 10-character PAN, complete the captcha, and submit to view your allotted shares.',
  },
  {
    question: 'When is IPO allotment status usually announced?',
    answer:
      'Under SEBI’s T+3 IPO settlement framework, the Basis of Allotment is generally finalized on T+1 (the first working day after the issue closes), typically appearing on registrar portals between late evening and the next morning.',
  },
  {
    question: 'What happens if I am not allotted shares in an IPO?',
    answer:
      'If your application is not allotted shares, your bank or UPI mandate block is automatically released on the refund initiation date (usually T+2). The blocked amount returns to your available bank balance without manual intervention.',
  },
  {
    question: 'Can I also verify IPO allotment on NSE and BSE websites?',
    answer:
      'Yes. Both NSE (Bid Verification portal) and BSE (Status of Issue Application portal) allow retail and HNI applicants to verify allotment using their PAN and Application Number after the registrar uploads final allotment records.',
  },
];

export const AllotmentHubPage: React.FC<AllotmentHubPageProps> = ({
  navigate,
  onOpenAllotment,
}) => {
  const [ipos, setIpos] = useState<IPO[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    api
      .getAllIPOs()
      .then((list) => {
        setIpos(list);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const breadcrumbs = useMemo(
    () => [
      { label: 'Home', path: '/' },
      { label: 'IPO Allotment Status', path: '/ipo/allotment' },
    ],
    []
  );

  usePageSEO({
    title: 'IPO Allotment Status Check – Link Intime, KFinTech & Bigshare',
    description:
      'Check Indian Mainboard & SME IPO allotment status by PAN or Application Number. Direct verified links to MUFG Link Intime, KFinTech, Bigshare, Maashitla, and NSE/BSE portals.',
    path: '/ipo/allotment',
    keywords: [
      'IPO Allotment Status',
      'Check IPO Allotment by PAN',
      'Link Intime IPO Allotment',
      'KFinTech IPO Allotment',
      'Bigshare IPO Allotment',
    ],
    structuredData: [buildBreadcrumbSchema(breadcrumbs), buildFAQSchema(ALLOTMENT_FAQS)],
  });

  const relevantIPOs = useMemo(() => {
    const q = search.toLowerCase().trim();
    const list = ipos.filter((i) => {
      if (!q) return true;
      return (
        (i.company?.name || '').toLowerCase().includes(q) ||
        i.slug.toLowerCase().includes(q) ||
        (i.registrar_name || '').toLowerCase().includes(q)
      );
    });

    const priority: Record<string, number> = {
      closed: 0,
      ongoing: 1,
      listed: 2,
      upcoming: 3,
    };
    return list.sort((a, b) => {
      const pa = priority[a.status] ?? 4;
      const pb = priority[b.status] ?? 4;
      if (pa !== pb) return pa - pb;
      return (
        new Date(b.allotment_date || b.close_date || b.created_at || 0).getTime() -
        new Date(a.allotment_date || a.close_date || a.created_at || 0).getTime()
      );
    });
  }, [ipos, search]);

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
              Official Registrar & Exchange Portals
            </div>
            <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-[#1C1917]">
              IPO Allotment Status India
            </h1>
            <p className="text-sm sm:text-base text-[#57534E] leading-relaxed">
              Check Mainboard and SME IPO allotment status by PAN or Application Number. Access
              verified registrar portals and track upcoming Basis of Allotment dates in one place.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenAllotment(undefined)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#14532D] hover:bg-[#0F3F22] text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Open Multi-PAN Checker</span>
          </button>
        </div>
      </div>

      {/* IPO Allotment Schedule & Quick Check Table */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-semibold text-[#1C1917]">
              Recent & Upcoming IPO Allotment Dates
            </h2>
            <p className="text-xs text-[#57534E] mt-0.5">
              Select any issue to open its registrar portal or run a quick multi-PAN check.
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#A8A29E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search IPO or registrar..."
              aria-label="Search IPO or registrar"
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-[#DFD6C7] rounded-lg text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#14532D]"
            />
          </div>
        </div>

        <div className="bg-white border border-[#E6DFD3] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FAF8F4] border-b border-[#E6DFD3] text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  <th className="py-3 px-4">IPO Name</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Allotment Date</th>
                  <th className="py-3 px-3">Refund / Demat</th>
                  <th className="py-3 px-3">Registrar</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE9DE] text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[#78716C]">
                      Loading IPO allotment schedule...
                    </td>
                  </tr>
                ) : relevantIPOs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[#78716C]">
                      No IPOs match your search. Use the official registrar links below to check any issue directly.
                    </td>
                  </tr>
                ) : (
                  relevantIPOs.slice(0, 25).map((ipo) => (
                    <tr key={ipo.id} className="hover:bg-[#FAF8F4] transition-colors">
                      <td className="py-3.5 px-4">
                        <a
                          href={`/ipo/${ipo.slug}`}
                          onClick={(e) => handleLinkClick(e, `/ipo/${ipo.slug}`)}
                          className="font-semibold text-[#1C1917] hover:text-[#14532D] block"
                        >
                          {ipo.company?.name || ipo.slug}
                        </a>
                        <div className="text-xs text-[#78716C]">
                          {ipo.category} · {ipo.exchange}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold capitalize ${
                            ipo.status === 'closed'
                              ? 'text-[#9A5B13]'
                              : ipo.status === 'ongoing'
                              ? 'text-[#14532D]'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {ipo.status === 'closed'
                            ? 'Allotment Window'
                            : ipo.status === 'ongoing'
                            ? 'Open'
                            : ipo.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#1C1917] font-medium whitespace-nowrap tabular-nums">
                        {ipo.allotment_date ? formatIndianDate(ipo.allotment_date) : 'TBA'}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#57534E] whitespace-nowrap tabular-nums">
                        {ipo.refund_date ? formatIndianDate(ipo.refund_date) : 'TBA'}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#57534E]">
                        {ipo.registrar_url ? (
                          <a
                            href={ipo.registrar_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#14532D] hover:underline font-medium"
                          >
                            <span>{ipo.registrar_name || 'Official Portal'}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <span>{ipo.registrar_name || 'TBA'}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenAllotment(ipo.slug)}
                          className="px-3 py-1.5 text-xs font-medium text-[#14532D] bg-[#EEF6F0] hover:bg-[#E0EFE4] border border-[#C6E2CE] rounded-lg transition-colors"
                        >
                          Check Status
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Official Registrar Directory */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-display font-semibold text-[#1C1917]">
            Verified Indian IPO Registrar Portals
          </h2>
          <p className="text-sm text-[#57534E]">
            Always verify final share allotment directly on the official registrar or NSE/BSE exchange website.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {REGISTRAR_PORTALS.map((reg) => (
            <a
              key={reg.name}
              href={reg.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group bg-white border border-[#E6DFD3] hover:border-[#14532D]/40 rounded-xl p-5 flex flex-col justify-between gap-3 transition-colors"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#1C1917] group-hover:text-[#14532D]">
                    {reg.name}
                  </h3>
                  <ExternalLink className="w-3.5 h-3.5 text-[#78716C] group-hover:text-[#14532D] shrink-0" />
                </div>
                <p className="text-xs text-[#57534E]">{reg.coverage}</p>
              </div>
              <div className="pt-2 border-t border-[#F0EBE1] text-[11px] text-[#78716C]">
                Supports: {reg.methods}
              </div>
            </a>
          ))}
        </div>

        {/* Official Exchange Verification Links */}
        <div className="bg-[#FAF8F4] border border-[#E6DFD3] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-[#44403C]">
            <ShieldCheck className="w-4 h-4 text-[#14532D] shrink-0" />
            <span>
              You can also verify IPO application & allotment status directly on the official exchanges:
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0 font-medium">
            <a
              href="https://www.bseindia.com/investors/appli_check.aspx"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#14532D] hover:underline"
            >
              <span>BSE Allotment Check</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://www.nseindia.com/products/dynaContent/equities/ipos/ipo_login.jsp"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#14532D] hover:underline"
            >
              <span>NSE Bid Verification</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </section>

      {/* Alert & Watchlist */}
      <IPOAlertBox navigate={navigate} compact />

      {/* Guide & FAQs */}
      <SEOContentBlock
        guideHeading="Step-by-Step Guide to Checking IPO Allotment"
        guidePoints={[
          {
            title: '1. Confirm Your Registrar',
            body: 'Each Indian IPO appoints one official Registrar and Transfer Agent (RTA) listed in the Red Herring Prospectus and on every IPO Insiders detail page.',
          },
          {
            title: '2. Keep PAN or Application No Ready',
            body: 'Your 10-character PAN is the fastest identifier. Ensure the PAN matches the primary Demat account holder used on your UPI or ASBA mandate.',
          },
          {
            title: '3. Track Demat Credit & Mandate Release',
            body: 'Allotted shares credit to your CDSL/NSDL Demat account by T+2 evening, while unallotted UPI mandates automatically unblock.',
          },
        ]}
        faqs={ALLOTMENT_FAQS}
        relatedLinks={[
          {
            label: 'IPO Calendar',
            description: 'Upcoming allotment, refund, demat credit & listing dates.',
            path: '/calendar',
          },
          {
            label: 'Open IPOs Today',
            description: 'Currently active public issues and live subscription demand.',
            path: '/ipo/ongoing',
          },
          {
            label: 'Listed Performance',
            description: 'Verified NSE & BSE listing debut gains and issue prices.',
            path: '/ipo/listed',
          },
          {
            label: 'Saved Watchlist',
            description: 'Track your saved IPOs and alert reminders.',
            path: '/watchlist',
          },
        ]}
        navigate={navigate}
      />
    </div>
  );
};
