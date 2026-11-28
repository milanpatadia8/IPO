import React from 'react';
import { ChevronDown, ShieldCheck, ExternalLink, ArrowRight } from 'lucide-react';
import { FAQItem } from '../lib/seo';

export interface RelatedLinkItem {
  label: string;
  description: string;
  path: string;
}

interface SEOContentBlockProps {
  guideHeading?: string;
  guideIntro?: string;
  guidePoints?: Array<{ title: string; body: string }>;
  faqs?: FAQItem[];
  relatedLinks?: RelatedLinkItem[];
  navigate: (route: string) => void;
  showMethodologyBar?: boolean;
  lastUpdatedText?: string;
}

export const SEOContentBlock: React.FC<SEOContentBlockProps> = ({
  guideHeading,
  guideIntro,
  guidePoints = [],
  faqs = [],
  relatedLinks = [],
  navigate,
  showMethodologyBar = true,
  lastUpdatedText,
}) => {
  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(path);
  };

  return (
    <div className="space-y-8 pt-6 border-t border-[#E6DFD3]">
      {/* Editorial Insights / Guide */}
      {(guideHeading || guidePoints.length > 0) && (
        <section className="space-y-4">
          <div className="space-y-1.5 max-w-3xl">
            {guideHeading && (
              <h2 className="text-lg sm:text-xl font-display font-semibold tracking-tight text-[#1C1917]">
                {guideHeading}
              </h2>
            )}
            {guideIntro && (
              <p className="text-sm text-[#57534E] leading-relaxed">{guideIntro}</p>
            )}
          </div>

          {guidePoints.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {guidePoints.map((pt, idx) => (
                <article
                  key={idx}
                  className="bg-white border border-[#E6DFD3] rounded-xl p-5 space-y-2"
                >
                  <h3 className="text-sm font-semibold text-[#1C1917]">{pt.title}</h3>
                  <p className="text-xs sm:text-sm text-[#57534E] leading-relaxed">{pt.body}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Structured FAQ Accordion */}
      {faqs.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-display font-semibold tracking-tight text-[#1C1917]">
            Frequently Asked Questions
          </h2>
          <div className="bg-white border border-[#E6DFD3] rounded-xl divide-y divide-[#EFE9DE]">
            {faqs.map((faq, idx) => (
              <details key={idx} className="group px-5 py-4" open={idx === 0}>
                <summary className="flex items-center justify-between gap-4 cursor-pointer list-none text-sm font-semibold text-[#1C1917] hover:text-[#14532D] transition-colors">
                  <span>{faq.question}</span>
                  <ChevronDown className="w-4 h-4 text-[#78716C] shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="pt-2.5 text-sm text-[#57534E] leading-relaxed max-w-4xl">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>
      )}

      {/* Internal Cross-Linking Directory */}
      {relatedLinks.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-[#1C1917] uppercase tracking-wider">
            Explore Indian IPO Hubs
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {relatedLinks.map((item) => (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => handleLinkClick(e, item.path)}
                className="group bg-white border border-[#E6DFD3] hover:border-[#14532D]/40 rounded-xl p-4 flex flex-col justify-between gap-2 transition-colors"
              >
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#1C1917] group-hover:text-[#14532D] transition-colors flex items-center justify-between gap-2">
                    <span>{item.label}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#A8A29E] group-hover:text-[#14532D] shrink-0" />
                  </div>
                  <p className="text-xs text-[#57534E] leading-relaxed">{item.description}</p>
                </div>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Trust & Data Verification Methodology Strip */}
      {showMethodologyBar && (
        <section
          aria-label="Data Sources and Verification Methodology"
          className="bg-[#FAF8F4] border border-[#E6DFD3] rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs text-[#57534E]"
        >
          <div className="flex items-start gap-3 max-w-3xl">
            <ShieldCheck className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[#1C1917]">
                Official Exchange Filings vs. Indicative Unlisted References
              </div>
              <p className="leading-relaxed">
                Issue dates, price bands, lot sizes, quotas, and live subscription multiples are
                compiled from official NSE, BSE, SEBI DRHP/RHP filings, and registrar notices.
                Indicative Unlisted Price figures are unofficial, unverified market references
                presented strictly for informational tracking and are not exchange-regulated.
                {lastUpdatedText ? ` Last catalog refresh: ${lastUpdatedText}.` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0 text-xs font-medium">
            <a
              href="/about"
              onClick={(e) => handleLinkClick(e, '/about')}
              className="text-[#14532D] hover:underline whitespace-nowrap"
            >
              Methodology
            </a>
            <a
              href="/disclaimer"
              onClick={(e) => handleLinkClick(e, '/disclaimer')}
              className="text-[#57534E] hover:text-[#1C1917] hover:underline whitespace-nowrap"
            >
              SEBI Disclaimer
            </a>
            <a
              href="https://www.sebi.gov.in/filings/public-issues.html"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#57534E] hover:text-[#1C1917] hover:underline whitespace-nowrap"
            >
              <span>SEBI Filings</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </section>
      )}
    </div>
  );
};
