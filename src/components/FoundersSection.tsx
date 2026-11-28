import React, { useEffect, useState } from 'react';
import { ArrowUpRight, PenLine } from 'lucide-react';
import { FounderPhotoPosition, FounderProfile } from '../types/ipo';
import { api } from '../lib/api';
import { DEFAULT_FOUNDERS } from '../lib/defaultFounders';
import { useSitePageContent } from '../lib/siteContent';
import { useAuth } from '../lib/auth';
import { PageNoticeBanner, PageExtraSections } from './PageCustomSections';

interface FoundersSectionProps {
  navigate: (route: string) => void;
  /** 'embedded' renders cleanly inside Home or About; 'standalone' renders full-page H1 */
  variant?: 'embedded' | 'standalone';
  /** Optional pre-loaded founders list (used by standalone page to avoid double fetch) */
  initialFounders?: FounderProfile[];
  /** Optional admin callback to jump directly into the Admin Founders editor */
  onEditInAdmin?: () => void;
}

function getSafeImageSrc(url?: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return trimmed;
  return '';
}

function getSafeExternalUrl(url?: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  return /^https?:\/\/\S+$/i.test(trimmed) ? trimmed : '';
}

function getObjectPositionClass(pos?: FounderPhotoPosition): string {
  if (pos === 'center') return 'object-center';
  if (pos === 'upper') return 'object-[50%_20%]';
  return 'object-top';
}

function getMonogram(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'II';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const FoundersSection: React.FC<FoundersSectionProps> = ({
  navigate,
  variant = 'embedded',
  initialFounders,
  onEditInAdmin,
}) => {
  const { isSuperAdmin } = useAuth();
  const pageContent = useSitePageContent('founders');
  const [founders, setFounders] = useState<FounderProfile[]>(initialFounders || []);
  const [loading, setLoading] = useState(!initialFounders);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (initialFounders) {
      setFounders(initialFounders);
      setLoading(false);
      return;
    }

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
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialFounders]);

  const eyebrow = pageContent.eyebrow || 'Leadership & Governance';
  const headline = pageContent.title || 'Our Founders';
  const subtitle =
    pageContent.subtitle ||
    'IPO Insiders was established with a singular institutional mandate: to bring clarity, source discipline, and timely primary-market intelligence to Indian investors navigating Mainboard and SME public issues.';
  const closingStatement = (pageContent.custom_fields.closing_statement || '').trim();

  const handleNav = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(path);
  };

  if (!loading && founders.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="our-founders-heading"
      className={
        variant === 'standalone'
          ? 'bg-white border border-[#E2E6EC]'
          : 'bg-white border-y border-[#E2E6EC] -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8'
      }
    >
      <div
        className={
          variant === 'standalone'
            ? 'px-6 sm:px-10 lg:px-14 py-12 sm:py-16 lg:py-20 space-y-12'
            : 'max-w-6xl mx-auto py-16 sm:py-20 lg:py-24 space-y-14'
        }
      >
        {/* Asymmetrical Editorial Section Header */}
        <header className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-end pb-10 border-b border-[#DCE1E8]">
          <div className="lg:col-span-5 space-y-3">
            <div className="text-[11px] font-semibold tracking-[0.18em] uppercase text-[#0F2544]">
              {eyebrow}
            </div>
            {variant === 'standalone' ? (
              <h1
                id="our-founders-heading"
                className="text-3xl sm:text-4xl lg:text-[46px] font-display font-medium tracking-tight text-[#0A0F1A] leading-[1.08] text-balance"
              >
                {headline}
              </h1>
            ) : (
              <h2
                id="our-founders-heading"
                className="text-3xl sm:text-4xl lg:text-[42px] font-display font-medium tracking-tight text-[#0A0F1A] leading-[1.1] text-balance"
              >
                {headline}
              </h2>
            )}
          </div>

          <div className="lg:col-span-7 space-y-4">
            {subtitle && (
              <p className="text-[15px] sm:text-base text-[#334155] leading-[1.8] max-w-2xl">
                {subtitle}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              {variant === 'embedded' && (
                <a
                  href="/founders"
                  onClick={(e) => handleNav(e, '/founders')}
                  className="inline-flex items-center gap-1 font-medium text-[#0F2544] hover:text-[#0A0F1A] underline underline-offset-4 decoration-[#CBD5E1] hover:decoration-[#0F2544] transition-colors"
                >
                  <span>View Leadership Monograph</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              )}
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    if (onEditInAdmin) {
                      onEditInAdmin();
                    } else {
                      navigate('/admin?tab=founders');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 font-medium text-[#475569] hover:text-[#0F2544] transition-colors"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>Edit Founders &amp; Portraits in Admin</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <PageNoticeBanner
          title={pageContent.notice_banner_title}
          body={pageContent.notice_banner_body}
        />

        {/* Editorial Founder Spreads */}
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start animate-pulse py-6">
            <div className="lg:col-span-7 aspect-[3/4] bg-[#F1F3F6] border border-[#E2E6EC]" />
            <div className="lg:col-span-5 lg:pt-12 space-y-4">
              <div className="h-3 w-12 bg-[#E5E8EE]" />
              <div className="h-8 w-56 bg-[#E5E8EE]" />
              <div className="h-4 w-44 bg-[#E5E8EE]" />
              <div className="space-y-2.5 pt-4">
                <div className="h-3.5 w-full bg-[#F1F3F6]" />
                <div className="h-3.5 w-11/12 bg-[#F1F3F6]" />
                <div className="h-3.5 w-4/5 bg-[#F1F3F6]" />
              </div>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E6EC]">
            {founders.map((founder, idx) => {
              const isReversed = idx % 2 === 1;
              const indexLabel = String(idx + 1).padStart(2, '0');
              const safePhoto = getSafeImageSrc(founder.photo_url);
              const showPhoto = Boolean(safePhoto && !brokenImages[founder.id]);
              const safeLinkedin = getSafeExternalUrl(founder.linkedin_url);
              const bioParagraphs = founder.bio
                .split(/\n{2,}/)
                .map((p) => p.trim())
                .filter(Boolean);
              const captionText =
                (founder.photo_caption || '').trim() ||
                `${founder.name} — ${founder.designation}`;

              return (
                <article
                  key={founder.id}
                  className={
                    idx === 0
                      ? 'pb-14 sm:pb-16 lg:pb-20'
                      : 'py-14 sm:py-16 lg:py-20 first:pt-0 last:pb-0'
                  }
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 xl:gap-16 items-start">
                    {/* Large Sharp-Edged Full-Portrait Photographic Plate */}
                    <figure
                      className={`lg:col-span-7 ${
                        isReversed ? 'lg:order-2' : 'lg:order-1'
                      }`}
                    >
                      <div className="relative bg-[#F3F4F6] border border-[#DCE1E8] overflow-hidden shadow-[0_28px_60px_-30px_rgba(10,15,26,0.22)]">
                        {showPhoto ? (
                          <div className="relative aspect-[4/5] sm:aspect-[3/4] w-full bg-[#EFECE8]">
                            <img
                              src={safePhoto}
                              alt={`${founder.name}, ${founder.designation} at IPO Insiders`}
                              loading={idx === 0 ? 'eager' : 'lazy'}
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImages((prev) => ({ ...prev, [founder.id]: true }))
                              }
                              className={`w-full h-full object-cover ${getObjectPositionClass(
                                founder.photo_position
                              )}`}
                            />
                            {/* Subtle museum-grade inner hairline matte frame */}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-black/[0.06]"
                            />
                          </div>
                        ) : (
                          /* Architectural Monochrome Studio Portrait Plate (when no photo is uploaded yet) */
                          <div className="relative aspect-[4/5] sm:aspect-[3/4] w-full bg-[#F5F6F8] flex flex-col justify-between p-8 sm:p-12 select-none">
                            <div className="flex items-center justify-between text-[11px] font-mono tracking-[0.16em] uppercase text-[#64748B]">
                              <span>Plate {indexLabel}</span>
                              <span>IPO Insiders</span>
                            </div>

                            <div className="my-auto py-8 flex flex-col items-center justify-center text-center space-y-5">
                              <div className="w-24 h-px bg-[#CBD5E1]" />
                              <div className="text-6xl sm:text-7xl lg:text-8xl font-display font-normal tracking-tight text-[#0F2544]/85">
                                {getMonogram(founder.name)}
                              </div>
                              <div className="w-24 h-px bg-[#CBD5E1]" />
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (onEditInAdmin) {
                                      onEditInAdmin();
                                    } else {
                                      navigate('/admin?tab=founders');
                                    }
                                  }}
                                  className="mt-2 px-4 py-2 text-xs font-medium text-[#0F2544] bg-white border border-[#CBD5E1] hover:border-[#0F2544] transition-colors"
                                >
                                  Upload Portrait in Admin Console
                                </button>
                              )}
                            </div>

                            <div className="flex items-center justify-between text-[11px] text-[#64748B] border-t border-[#E2E6EC] pt-4">
                              <span>{founder.name}</span>
                              <span>{founder.designation}</span>
                            </div>
                          </div>
                        )}
                      </div>

                      <figcaption className="mt-3.5 flex items-baseline justify-between gap-4 text-xs text-[#64748B] border-b border-[#EEF0F3] pb-2.5">
                        <span className="font-mono tabular-nums text-[#0F2544] tracking-wider uppercase text-[11px] shrink-0">
                          Fig. {indexLabel}
                        </span>
                        <span className="text-right text-[#475569]">{captionText}</span>
                      </figcaption>
                    </figure>

                    {/* Asymmetrical Offset Editorial Biography Column */}
                    <div
                      className={`lg:col-span-5 space-y-6 ${
                        isReversed
                          ? 'lg:order-1 lg:pt-14 xl:pt-20'
                          : 'lg:order-2 lg:pt-10 xl:pt-16'
                      }`}
                    >
                      <div className="flex items-center gap-4">
                        <span className="font-mono tabular-nums text-xs tracking-[0.14em] text-[#0F2544] font-medium">
                          {indexLabel}
                        </span>
                        <span className="h-px w-12 bg-[#0F2544]/30" aria-hidden="true" />
                      </div>

                      <div className="space-y-2">
                        <h3 className="text-2xl sm:text-3xl lg:text-[34px] font-display font-medium tracking-tight text-[#0A0F1A] leading-[1.15]">
                          {founder.name}
                        </h3>
                        <p className="text-sm sm:text-[15px] font-medium text-[#0F2544] tracking-[0.01em]">
                          {founder.designation}
                        </p>
                        {founder.credentials && (
                          <p className="text-xs text-[#64748B] pt-0.5">{founder.credentials}</p>
                        )}
                      </div>

                      <div className="h-px w-full bg-[#E5E7EB]" aria-hidden="true" />

                      <div className="space-y-4 text-[15px] sm:text-base text-[#334155] leading-[1.82]">
                        {bioParagraphs.map((paragraph, pIdx) => (
                          <p key={pIdx} className="whitespace-pre-line">
                            {paragraph}
                          </p>
                        ))}
                      </div>

                      {founder.quote && founder.quote.trim().length > 0 && (
                        <blockquote className="py-5 border-y border-[#E2E6EC] my-2">
                          <p className="font-display italic text-lg sm:text-[19px] text-[#0A0F1A] leading-relaxed">
                            &ldquo;{founder.quote.trim()}&rdquo;
                          </p>
                        </blockquote>
                      )}

                      {(safeLinkedin || founder.email) && (
                        <div className="flex flex-wrap items-center gap-6 pt-2 text-xs">
                          {safeLinkedin && (
                            <a
                              href={safeLinkedin}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[#0F2544] hover:text-[#0A0F1A] underline underline-offset-4 decoration-[#CBD5E1] hover:decoration-[#0F2544] transition-colors"
                            >
                              <span>LinkedIn Profile</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {founder.email && (
                            <a
                              href={`mailto:${founder.email}`}
                              className="inline-flex items-center gap-1 font-medium text-[#475569] hover:text-[#0F2544] underline underline-offset-4 decoration-[#CBD5E1] hover:decoration-[#0F2544] transition-colors"
                            >
                              <span>{founder.email}</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Optional Closing Institutional Statement */}
        {closingStatement && (
          <footer className="pt-8 border-t border-[#DCE1E8] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-[#475569] leading-relaxed max-w-3xl">
              {closingStatement}
            </p>
            <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#64748B] shrink-0">
              IPO Insiders · India
            </span>
          </footer>
        )}

        <PageExtraSections sections={pageContent.extra_sections} />
      </div>
    </section>
  );
};
