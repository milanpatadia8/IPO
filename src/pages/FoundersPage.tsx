import React, { useEffect, useMemo, useState } from 'react';
import { FounderProfile } from '../types/ipo';
import { api } from '../lib/api';
import { DEFAULT_FOUNDERS } from '../lib/defaultFounders';
import { useSitePageContent } from '../lib/siteContent';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { FoundersSection } from '../components/FoundersSection';
import { SEOContentBlock } from '../components/SEOContentBlock';
import {
  usePageSEO,
  buildBreadcrumbSchema,
  buildCanonicalUrl,
  SITE_NAME,
} from '../lib/seo';

interface FoundersPageProps {
  navigate: (route: string) => void;
  onEditInAdmin?: () => void;
}

export const FoundersPage: React.FC<FoundersPageProps> = ({ navigate, onEditInAdmin }) => {
  const pageContent = useSitePageContent('founders');
  const [founders, setFounders] = useState<FounderProfile[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getFounders(false)
      .then((list) => {
        if (!active) return;
        setFounders(list.filter((f) => f.visibility === 'public'));
      })
      .catch(() => {
        if (!active) return;
        setFounders(DEFAULT_FOUNDERS);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const breadcrumbs = useMemo(
    () => [
      { label: 'Home', path: '/' },
      { label: pageContent.title || 'Our Founders', path: '/founders' },
    ],
    [pageContent.title]
  );

  const structuredData = useMemo(() => {
    const canonical = buildCanonicalUrl('/founders');
    const personNodes = founders.map((f) => ({
      '@type': 'Person',
      name: f.name,
      jobTitle: f.designation,
      description: f.bio.slice(0, 400),
      worksFor: {
        '@type': 'Organization',
        name: SITE_NAME,
      },
      ...(f.linkedin_url && /^https?:\/\//i.test(f.linkedin_url)
        ? { sameAs: [f.linkedin_url] }
        : {}),
    }));

    return [
      buildBreadcrumbSchema(breadcrumbs),
      {
        '@context': 'https://schema.org',
        '@type': 'AboutPage',
        name: `${pageContent.title || 'Our Founders'} | ${SITE_NAME}`,
        url: canonical,
        description:
          pageContent.subtitle ||
          'Meet the founders behind IPO Insiders and learn about our institutional standards for Indian primary-market tracking.',
        mainEntity: {
          '@type': 'Organization',
          name: SITE_NAME,
          url: buildCanonicalUrl('/'),
          ...(personNodes.length > 0 ? { founder: personNodes } : {}),
        },
      },
    ];
  }, [breadcrumbs, founders, pageContent.subtitle, pageContent.title]);

  usePageSEO({
    title: `${pageContent.title || 'Our Founders'} – Leadership & Governance`,
    description:
      pageContent.subtitle ||
      'Meet the founders of IPO Insiders. Learn about the leadership, source verification discipline, and editorial governance behind our Indian IPO platform.',
    path: '/founders',
    keywords: [
      'IPO Insiders founders',
      'IPO Insiders leadership',
      'Indian IPO platform governance',
      'About IPO Insiders',
    ],
    structuredData,
  });

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
      <Breadcrumbs items={breadcrumbs} navigate={navigate} />

      <FoundersSection
        navigate={navigate}
        variant="standalone"
        initialFounders={loaded ? founders : undefined}
        onEditInAdmin={onEditInAdmin}
      />

      <SEOContentBlock
        relatedLinks={[
          {
            label: 'About & Methodology',
            description: 'Read how official NSE, BSE, SEBI, and registrar disclosures are verified.',
            path: '/about',
          },
          {
            label: 'Open IPOs Today',
            description: 'Live QIB, NII, and Retail subscription status for active issues.',
            path: '/ipo/ongoing',
          },
          {
            label: 'Upcoming IPO Pipeline',
            description: 'Review DRHP filings, expected dates, and price bands.',
            path: '/ipo/upcoming',
          },
          {
            label: 'Contact & Corrections',
            description: 'Reach our editorial desk for data updates or support.',
            path: '/contact',
          },
        ]}
        navigate={navigate}
      />
    </div>
  );
};
