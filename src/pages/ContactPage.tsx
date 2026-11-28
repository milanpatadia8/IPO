import React, { useMemo, useState } from 'react';
import { usePageSEO, buildBreadcrumbSchema } from '../lib/seo';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ShieldCheck, FileCheck, CheckCircle2, ExternalLink } from 'lucide-react';

interface ContactPageProps {
  navigate: (route: string) => void;
}

export const ContactPage: React.FC<ContactPageProps> = ({ navigate }) => {
  const [topic, setTopic] = useState<'data_correction' | 'registrar_link' | 'general'>('data_correction');
  const [ipoName, setIpoName] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [details, setDetails] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const breadcrumbs = useMemo(
    () => [
      { label: 'Home', path: '/' },
      { label: 'Contact Us', path: '/contact' },
    ],
    []
  );

  usePageSEO({
    title: 'Contact Us – IPO Data Corrections & Editorial Support',
    description:
      'Contact the IPO Insiders editorial desk to report IPO date updates, RHP/DRHP corrections, registrar portal links, or general platform feedback.',
    path: '/contact',
    structuredData: [buildBreadcrumbSchema(breadcrumbs)],
  });

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(path);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="space-y-4">
        <Breadcrumbs items={breadcrumbs} navigate={navigate} />

        <div className="space-y-2 border-b border-[#E6DFD3] pb-6">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#9A5B13]">
            Editorial Desk & Verification Support
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-[#1C1917]">
            Contact IPO Insiders
          </h1>
          <p className="text-sm sm:text-base text-[#57534E] leading-relaxed max-w-2xl">
            Spotted an updated RHP price band, revised allotment schedule, or broken registrar link?
            Help keep India’s primary-market data accurate by sharing the official exchange or SEBI
            reference below.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        {/* Left: Structured Data Correction Form */}
        <div className="md:col-span-7 bg-white border border-[#E6DFD3] rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-display font-semibold text-[#1C1917]">
              Submit a Data Correction or Inquiry
            </h2>
            <p className="text-xs text-[#57534E]">
              Every correction is verified against official NSE, BSE, SEBI, or Registrar filings
              before updating the public catalog.
            </p>
          </div>

          {submitted ? (
            <div className="bg-[#EEF6F0] border border-[#C6E2CE] rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#14532D]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Correction note recorded for review</span>
              </div>
              <p className="text-xs text-[#14532D]/90 leading-relaxed">
                Thank you for helping improve IPO Insiders data accuracy. For urgent exchange filing
                discrepancies, please also verify directly on{' '}
                <a
                  href="https://www.nseindia.com/market-data/all-upcoming-issues-ipo"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-medium"
                >
                  NSE India
                </a>{' '}
                or{' '}
                <a
                  href="https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-medium"
                >
                  BSE India
                </a>
                .
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setIpoName('');
                  setReferenceUrl('');
                  setDetails('');
                }}
                className="text-xs font-semibold text-[#14532D] hover:underline"
              >
                Submit another note
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="contact-topic" className="text-xs font-medium text-[#1C1917] block">
                  Inquiry Type
                </label>
                <select
                  id="contact-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value as typeof topic)}
                  className="w-full h-10 px-3 text-sm bg-[#FAF8F4] border border-[#DFD6C7] rounded-lg text-[#1C1917] focus:outline-none focus:bg-white focus:border-[#14532D]"
                >
                  <option value="data_correction">IPO Data / Date / Price Band Correction</option>
                  <option value="registrar_link">Registrar Allotment Link Update</option>
                  <option value="general">Platform Feedback / Technical Issue</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-ipo" className="text-xs font-medium text-[#1C1917] block">
                  IPO / Company Name (Optional)
                </label>
                <input
                  id="contact-ipo"
                  type="text"
                  value={ipoName}
                  onChange={(e) => setIpoName(e.target.value)}
                  placeholder="e.g. Company Name Ltd."
                  className="w-full h-10 px-3 text-sm bg-[#FAF8F4] border border-[#DFD6C7] rounded-lg text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:bg-white focus:border-[#14532D]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-ref" className="text-xs font-medium text-[#1C1917] block">
                  Official NSE / BSE / SEBI Filing URL (Optional)
                </label>
                <input
                  id="contact-ref"
                  type="url"
                  value={referenceUrl}
                  onChange={(e) => setReferenceUrl(e.target.value)}
                  placeholder="https://www.sebi.gov.in/..."
                  className="w-full h-10 px-3 text-sm bg-[#FAF8F4] border border-[#DFD6C7] rounded-lg text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:bg-white focus:border-[#14532D]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-details" className="text-xs font-medium text-[#1C1917] block">
                  Details
                </label>
                <textarea
                  id="contact-details"
                  required
                  rows={4}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Describe the field to update or question..."
                  className="w-full p-3 text-sm bg-[#FAF8F4] border border-[#DFD6C7] rounded-lg text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:bg-white focus:border-[#14532D]"
                />
              </div>

              <button
                type="submit"
                className="w-full h-10 bg-[#14532D] hover:bg-[#0F3F22] text-white text-sm font-medium rounded-lg transition-colors"
              >
                Submit Editorial Note
              </button>
            </form>
          )}
        </div>

        {/* Right: Trust, Editorial Standards & Official Portals */}
        <div className="md:col-span-5 space-y-4">
          <div className="bg-white border border-[#E6DFD3] rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1917]">
              <FileCheck className="w-4 h-4 text-[#14532D]" />
              <span>Data Verification Policy</span>
            </div>
            <p className="text-xs text-[#57534E] leading-relaxed">
              IPO Insiders is an independent financial information platform. We do not provide
              SEBI-registered investment advice, stock tips, or guaranteed allotment services.
              Official IPO terms are always sourced from SEBI DRHP/RHP filings, NSE, BSE, and
              registrar disclosures.
            </p>
            <div className="flex flex-wrap gap-3 pt-1 text-xs font-medium">
              <a
                href="/about"
                onClick={(e) => handleLinkClick(e, '/about')}
                className="text-[#14532D] hover:underline"
              >
                About & Methodology
              </a>
              <a
                href="/disclaimer"
                onClick={(e) => handleLinkClick(e, '/disclaimer')}
                className="text-[#57534E] hover:text-[#1C1917] hover:underline"
              >
                SEBI Disclaimer
              </a>
              <a
                href="/privacy"
                onClick={(e) => handleLinkClick(e, '/privacy')}
                className="text-[#57534E] hover:text-[#1C1917] hover:underline"
              >
                Privacy Policy
              </a>
            </div>
          </div>

          <div className="bg-[#FAF8F4] border border-[#E6DFD3] rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1917]">
              <ShieldCheck className="w-4 h-4 text-[#9A5B13]" />
              <span>Official Primary-Market Sources</span>
            </div>
            <ul className="space-y-2 text-xs text-[#57534E]">
              {[
                { label: 'SEBI Public Issues Repository', url: 'https://www.sebi.gov.in/filings/public-issues.html' },
                { label: 'NSE India Upcoming Issues', url: 'https://www.nseindia.com/market-data/all-upcoming-issues-ipo' },
                { label: 'BSE India Public Issues', url: 'https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx' },
              ].map((src) => (
                <li key={src.label}>
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[#14532D] hover:underline font-medium"
                  >
                    <span>{src.label}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
