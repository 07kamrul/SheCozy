/** Shapes for the engagement & system admin endpoints (Q&A, affiliates, newsletter, audit, …). */

export interface AdminQuestion {
  id: number;
  question: string;
  answer: string | null;
  author_name: string;
  created_at: string | null;
  product_id: number;
  product_name: string | null;
  user_id: number | null;
  guest_name: string | null;
  status: string;
}

export type AffiliateStatus = 'pending' | 'approved' | 'rejected';

export interface AffiliateApplication {
  id: number;
  user_id: number;
  full_name: string | null;
  affiliate_code: string | null;
  full_address: string;
  channel_description: string;
  /** Decimal serialised as a string by the API. */
  commission_percent: string | number;
  status: AffiliateStatus | string;
  created_at: string | null;
}

export interface NewsletterSubscriber {
  id: number;
  email: string;
  created_at: string | null;
  [extra: string]: unknown;
}

export interface AuditLogEntry {
  id: number;
  actor_id: number | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  note: string | null;
  created_at: string | null;
}

export interface ReindexResult {
  queued: number;
}

export interface BroadcastResult {
  recipients: number;
}
