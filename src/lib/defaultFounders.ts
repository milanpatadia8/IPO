import { FounderProfile } from '../types/ipo';

const BASE_TIMESTAMP = '2026-10-01T00:00:00.000Z';

/**
 * Starter leadership profile used only before the Admin Console saves
 * custom founder entries in Cloud Firestore (`/founders`).
 * Contains zero fictional identities or fabricated photographs.
 */
export const DEFAULT_FOUNDERS: FounderProfile[] = [
  {
    id: 'founder-milan-patadia',
    name: 'Milan Patadia',
    designation: 'Founder & Managing Director',
    credentials: 'Indian Primary Markets · IPO Insiders',
    bio: [
      'Milan Patadia founded IPO Insiders to build a calm, source-verified primary-market reference desk for Indian Mainboard and SME public issues.',
      'Focused on institutional clarity over market noise, his work emphasizes direct NSE, BSE, SEBI prospectus, and registrar data integrity so retail and high-net-worth investors can review issue schedules, subscription demand, and allotment records with confidence.',
    ].join('\n\n'),
    quote:
      'Disciplined capital allocation begins with verified filings, transparent timelines, and an uncluttered view of the facts.',
    photo_url: '',
    photo_caption: 'Milan Patadia — Founder, IPO Insiders',
    photo_position: 'top',
    linkedin_url: '',
    email: '',
    sort_order: 1,
    visibility: 'public',
    created_at: BASE_TIMESTAMP,
    updated_at: BASE_TIMESTAMP,
  },
];
