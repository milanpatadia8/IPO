import { useEffect } from 'react';
import { IPO } from '../types/ipo';

export const DEFAULT_SITE_URL = 'https://ipoinsiders.ai.studio';
export const SITE_NAME = 'IPO Insiders';
export const DEFAULT_DESCRIPTION =
  'Track live Indian Mainboard & SME IPOs on NSE and BSE — open dates, real-time QIB/NII/Retail subscription status, indicative unlisted prices, IPO calendar, and registrar allotment status.';

export interface BreadcrumbItem {
  label: string;
  path: string;
}

export interface FAQItem {
  question: string;
  answer: string;
}

export interface PageSEOConfig {
  title: string;
  description: string;
  path: string;
  robots?: string;
  ogType?: 'website' | 'article';
  keywords?: string[];
  structuredData?: Record<string, unknown>[];
}

export function getSiteOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin.replace(/\/+$/, '');
    if (/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(origin)) {
      return DEFAULT_SITE_URL;
    }
    return origin;
  }
  return DEFAULT_SITE_URL;
}

export function buildCanonicalUrl(path: string): string {
  const origin = getSiteOrigin();
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return cleanPath === '/' ? `${origin}/` : `${origin}${cleanPath.replace(/\/+$/, '')}`;
}

export function buildOrganizationSchema(): Record<string, unknown> {
  const origin = getSiteOrigin();
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url: `${origin}/`,
    description: DEFAULT_DESCRIPTION,
    areaServed: {
      '@type': 'Country',
      name: 'India',
    },
    sameAs: [
      'https://www.nseindia.com/',
      'https://www.bseindia.com/',
      'https://www.sebi.gov.in/',
    ],
  };
}

export function buildWebSiteSchema(): Record<string, unknown> {
  const origin = getSiteOrigin();
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    alternateName: 'IPO Insiders India',
    url: `${origin}/`,
    inLanguage: 'en-IN',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${origin}/ipo/ongoing?search={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildBreadcrumbSchema(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.label,
      item: buildCanonicalUrl(item.path),
    })),
  };
}

export function buildFAQSchema(faqs: FAQItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

export function buildCollectionSchema(params: {
  name: string;
  description: string;
  path: string;
  ipos: IPO[];
}): Record<string, unknown> {
  const canonical = buildCanonicalUrl(params.path);
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: params.name,
    description: params.description,
    url: canonical,
    inLanguage: 'en-IN',
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: params.ipos.length,
      itemListElement: params.ipos.slice(0, 25).map((ipo, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: `${ipo.company?.name || ipo.slug} IPO`,
        url: buildCanonicalUrl(`/ipo/${ipo.slug}`),
      })),
    },
  };
}

export function buildIPOFinancialProductSchema(ipo: IPO): Record<string, unknown> {
  const companyName = ipo.company?.name || ipo.slug;
  const canonical = buildCanonicalUrl(`/ipo/${ipo.slug}`);
  const priceMax = ipo.issue_price || ipo.price_band_max || ipo.price_band_min;
  const priceBand =
    ipo.price_band_min && ipo.price_band_max
      ? `₹${ipo.price_band_min} - ₹${ipo.price_band_max}`
      : priceMax
      ? `₹${priceMax}`
      : undefined;

  const additionalProperty: Array<Record<string, unknown>> = [];
  if (priceBand) {
    additionalProperty.push({
      '@type': 'PropertyValue',
      name: 'priceBand',
      value: priceBand,
      unitCode: 'INR',
    });
  }
  if (ipo.open_date) {
    additionalProperty.push({
      '@type': 'PropertyValue',
      name: 'startDate',
      value: ipo.open_date,
    });
  }
  if (ipo.close_date) {
    additionalProperty.push({
      '@type': 'PropertyValue',
      name: 'endDate',
      value: ipo.close_date,
    });
  }
  if (ipo.listing_date) {
    additionalProperty.push({
      '@type': 'PropertyValue',
      name: 'listingDate',
      value: ipo.listing_date,
    });
  }
  if (ipo.allotment_date) {
    additionalProperty.push({
      '@type': 'PropertyValue',
      name: 'allotmentDate',
      value: ipo.allotment_date,
    });
  }
  if (ipo.lot_size) {
    additionalProperty.push({
      '@type': 'PropertyValue',
      name: 'lotSize',
      value: ipo.lot_size,
      unitText: 'shares',
    });
  }
  if (ipo.issue_size) {
    additionalProperty.push({
      '@type': 'PropertyValue',
      name: 'issueSize',
      value: ipo.issue_size,
      unitText: 'INR Crores',
    });
  }
  if (ipo.registrar_name) {
    additionalProperty.push({
      '@type': 'PropertyValue',
      name: 'registrar',
      value: ipo.registrar_name,
    });
  }

  const financialProduct: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'FinancialProduct',
    name: `${companyName} IPO`,
    identifier: ipo.slug,
    description:
      ipo.company?.description ||
      `${companyName} ${ipo.category} IPO on ${ipo.exchange}. Track issue dates, price band, lot size, subscription status, and registrar allotment details.`,
    url: canonical,
    category: `${ipo.category} IPO`,
    provider: {
      '@type': 'Organization',
      name: companyName,
      ...(ipo.company?.website_url ? { url: ipo.company.website_url } : {}),
    },
    broker: {
      '@type': 'Organization',
      name: ipo.exchange,
    },
    areaServed: {
      '@type': 'Country',
      name: 'India',
    },
    ...(priceBand ? { priceBand } : {}),
    ...(ipo.open_date ? { startDate: ipo.open_date } : {}),
    ...(ipo.close_date ? { endDate: ipo.close_date } : {}),
    ...(ipo.listing_date ? { listingDate: ipo.listing_date } : {}),
    ...(additionalProperty.length > 0 ? { additionalProperty } : {}),
  };

  if (priceMax) {
    financialProduct.offers = {
      '@type': 'Offer',
      priceCurrency: 'INR',
      price: priceMax,
      ...(ipo.open_date ? { validFrom: ipo.open_date } : {}),
      ...(ipo.close_date ? { validThrough: ipo.close_date } : {}),
      ...(ipo.price_band_min && ipo.price_band_max
        ? {
            priceSpecification: {
              '@type': 'PriceSpecification',
              minPrice: ipo.price_band_min,
              maxPrice: ipo.price_band_max,
              priceCurrency: 'INR',
            },
          }
        : {}),
      availability:
        ipo.status === 'ongoing'
          ? 'https://schema.org/InStock'
          : ipo.status === 'upcoming'
          ? 'https://schema.org/PreOrder'
          : 'https://schema.org/SoldOut',
    };
  }

  return financialProduct;
}

export function buildIPOEventSchema(ipo: IPO): Record<string, unknown> | null {
  if (!ipo.open_date) return null;
  const companyName = ipo.company?.name || ipo.slug;
  const canonical = buildCanonicalUrl(`/ipo/${ipo.slug}`);

  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: `${companyName} IPO Subscription Window`,
    startDate: ipo.open_date,
    ...(ipo.close_date ? { endDate: ipo.close_date } : {}),
    eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
    eventStatus:
      ipo.status === 'postponed'
        ? 'https://schema.org/EventPostponed'
        : ipo.status === 'withdrawn'
        ? 'https://schema.org/EventCancelled'
        : 'https://schema.org/EventScheduled',
    location: {
      '@type': 'VirtualLocation',
      url: canonical,
    },
    organizer: {
      '@type': 'Organization',
      name: ipo.exchange,
    },
    description: `${companyName} ${ipo.category} public issue bidding window on ${ipo.exchange}.`,
  };
}

export function buildIPODetailSchemas(ipo: IPO): Record<string, unknown>[] {
  const schemas: Record<string, unknown>[] = [buildIPOFinancialProductSchema(ipo)];
  const eventSchema = buildIPOEventSchema(ipo);
  if (eventSchema) {
    schemas.push(eventSchema);
  }
  return schemas;
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function syncStructuredData(schemas: Record<string, unknown>[]) {
  if (typeof document === 'undefined') return;
  document.head
    .querySelectorAll('script[type="application/ld+json"][data-seo-ld="true"]')
    .forEach((node) => node.remove());

  schemas.forEach((schema) => {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-seo-ld', 'true');
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);
  });
}

export function applyPageSEO(config: PageSEOConfig): void {
  if (typeof document === 'undefined') return;

  const fullTitle = config.title.includes(SITE_NAME)
    ? config.title
    : `${config.title} | ${SITE_NAME}`;
  const cleanDescription = (config.description || DEFAULT_DESCRIPTION).trim().slice(0, 300);
  const canonical = buildCanonicalUrl(config.path);
  const robots = config.robots || 'index, follow, max-snippet:-1, max-image-preview:large';
  const ogType = config.ogType || 'website';

  document.title = fullTitle;
  upsertCanonical(canonical);

  upsertMetaTag('name', 'description', cleanDescription);
  upsertMetaTag('name', 'robots', robots);
  if (config.keywords && config.keywords.length > 0) {
    upsertMetaTag('name', 'keywords', config.keywords.join(', '));
  }

  // OpenGraph
  upsertMetaTag('property', 'og:site_name', SITE_NAME);
  upsertMetaTag('property', 'og:locale', 'en_IN');
  upsertMetaTag('property', 'og:type', ogType);
  upsertMetaTag('property', 'og:title', fullTitle);
  upsertMetaTag('property', 'og:description', cleanDescription);
  upsertMetaTag('property', 'og:url', canonical);

  // Twitter
  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:title', fullTitle);
  upsertMetaTag('name', 'twitter:description', cleanDescription);

  const schemas = config.structuredData || [];
  syncStructuredData(schemas);
}

export function usePageSEO(config: PageSEOConfig): void {
  const serializedSchemas = JSON.stringify(config.structuredData || []);
  const serializedKeywords = (config.keywords || []).join(',');

  useEffect(() => {
    applyPageSEO(config);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    config.title,
    config.description,
    config.path,
    config.robots,
    config.ogType,
    serializedKeywords,
    serializedSchemas,
  ]);
}
