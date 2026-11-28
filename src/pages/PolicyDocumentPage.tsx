import React, { useMemo } from 'react';
import { ArrowLeft } from 'lucide-react';
import { SitePolicy } from '../types/ipo';
import { formatIndianDate } from '../lib/calculations';
import { getPolicyRoutePath } from '../lib/defaultPolicies';
import { usePageSEO, buildBreadcrumbSchema } from '../lib/seo';
import { Breadcrumbs } from '../components/Breadcrumbs';

interface PolicyDocumentPageProps {
  policy?: SitePolicy;
  loading?: boolean;
  navigate: (route: string) => void;
}

const CATEGORY_LABELS: Record<SitePolicy['category'], string> = {
  disclaimer: 'Disclaimer & Regulatory Notice',
  terms: 'Terms of Use',
  privacy: 'Privacy Policy',
  policy: 'Platform Policy',
  disclosure: 'Disclosure & Governance',
};

export const PolicyDocumentPage: React.FC<PolicyDocumentPageProps> = ({
  policy,
  loading = false,
  navigate,
}) => {
  const policyPath = policy ? getPolicyRoutePath(policy.slug) : '/';
  const breadcrumbs = useMemo(
    () =>
      policy
        ? [
            { label: 'Home', path: '/' },
            { label: policy.title, path: policyPath },
          ]
        : [{ label: 'Home', path: '/' }],
    [policy, policyPath]
  );

  usePageSEO({
    title: policy ? policy.title : 'Document Not Available',
    description:
      policy?.subtitle ||
      policy?.footer_summary?.slice(0, 155) ||
      'Official platform disclosures, SEBI disclaimer, methodology, terms of use, and privacy policy for IPO Insiders.',
    path: policyPath,
    robots: policy ? 'index, follow' : 'noindex, follow',
    structuredData: [buildBreadcrumbSchema(breadcrumbs)],
  });

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-8 text-sm text-[#78716C]">
          Loading document...
        </div>
      </div>
    );
  }

  if (!policy) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-8 text-center space-y-4">
          <h1 className="text-xl font-display font-semibold text-[#1C1917]">
            Document Not Available
          </h1>
          <p className="text-sm text-[#57534E]">
            This policy or disclosure page has been removed or is not currently published.
          </p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14532D] hover:bg-[#0F3F22] text-white text-sm font-medium rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
      <div className="space-y-4">
        <Breadcrumbs items={breadcrumbs} navigate={navigate} />

        <div className="space-y-2.5 border-b border-[#E6DFD3] pb-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
            <span className="font-semibold uppercase tracking-wider text-[#9A5B13]">
              {CATEGORY_LABELS[policy.category]}
            </span>
            {policy.updated_at && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  Last updated {formatIndianDate(policy.updated_at.slice(0, 10))}
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#1C1917] tracking-tight">
            {policy.title}
          </h1>
          {policy.subtitle && (
            <p className="text-base text-[#57534E] leading-relaxed">{policy.subtitle}</p>
          )}
        </div>
      </div>

      {policy.sections.length === 0 && policy.footer_summary ? (
        <div className="bg-white border border-[#E6DFD3] rounded-xl p-6 space-y-3 text-sm text-[#57534E] leading-relaxed">
          {policy.footer_summary
            .split(/\n{2,}/)
            .filter((p) => p.trim().length > 0)
            .map((paragraph, idx) => (
              <p key={idx} className="whitespace-pre-line">
                {paragraph.trim()}
              </p>
            ))}
        </div>
      ) : (
        <div className="space-y-5">
          {policy.sections.map((section, idx) => (
            <section
              key={idx}
              className="bg-white border border-[#E6DFD3] rounded-xl p-6 space-y-3 text-sm text-[#57534E] leading-relaxed"
            >
              {section.heading && (
                <h2 className="text-base font-display font-semibold text-[#1C1917]">
                  {section.heading}
                </h2>
              )}
              {section.body
                .split(/\n{2,}/)
                .filter((p) => p.trim().length > 0)
                .map((paragraph, pIdx) => (
                  <p key={pIdx} className="whitespace-pre-line">
                    {paragraph.trim()}
                  </p>
                ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
