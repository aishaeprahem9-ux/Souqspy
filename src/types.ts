import type { ArabDialect, CoArenaModelId } from './server/coarena';
import type { CurrencyCode, PlanId } from './utils/pricing';

export type Language =
  | 'ar'
  | 'en'
  | 'fr'
  | 'es'
  | 'pt'
  | 'tr'
  | 'de'
  | 'it'
  | 'nl'
  | 'pl'
  | 'ru'
  | 'hi'
  | 'bn'
  | 'id'
  | 'vi'
  | 'th'
  | 'ja'
  | 'ko'
  | 'zh'
  | 'ur'
  | 'fa'
  | 'sw';

export interface UserProfile {
  uid: string;
  user_id?: string;
  gmail: string;
  name: string;
  photo: string | null;
  country: string;
  plan: 'NONE' | PlanId;
  expires_at: unknown | null;
  ai_credits: number;
  ai_unlimited?: boolean;
  suspended?: boolean;
  note?: string;
  unlocked_features?: string[];
  locked_features?: string[];
  last_payment_id?: string;
  last_receipt_hash?: string;
  dialect: ArabDialect;
  created_at?: unknown;
  last_login?: unknown;
  updated_at?: unknown;
}

export interface PendingActivationDoc {
  id: string;
  gmail: string;
  name: string;
  country: string;
  dialect: ArabDialect;
  user_id: string;
  plan: 'NONE' | PlanId;
  expires_at: unknown | null;
  ai_credits: number;
  ai_unlimited: boolean;
  suspended: boolean;
  source_doc_id: string;
  created_at?: unknown;
}

export interface CollectionDoc {
  id: string;
  uid: string;
  userId?: string;
  ownerId?: string;
  name: string;
  created_at?: unknown;
}

export interface FavoriteGroupDoc {
  id: string;
  uid: string;
  userId: string;
  ownerId: string;
  name: string;
  created_at?: unknown;
}

export interface FollowedCompetitorDoc {
  id: string;
  uid: string;
  userId?: string;
  ownerId?: string;
  competitor_name: string;
  country: string;
  platform?: string;
  created_at?: unknown;
}

export interface SubscriptionDoc {
  id: string;
  uid: string;
  userId?: string;
  ownerId?: string;
  gmail: string;
  plan: PlanId;
  amount: number;
  currency: CurrencyCode;
  duration_days: number;
  starts_at?: unknown;
  expires_at?: unknown;
  status: 'active' | 'expired' | 'cancelled';
  note?: string;
  created_at?: unknown;
}

export interface RealAdDoc {
  id: string;
  advertiser_name: string;
  ad_text: string;
  media_url: string | null;
  media_type: 'image' | 'video';
  country: string;
  platform: 'Facebook' | 'Instagram' | 'TikTok';
  start_date: string;
  days_running: number;
  ad_library_url: string;
  price?: number | null;
  previous_price?: number | null;
  currency?: string;
  cod_detected?: boolean;
  category?: string;
  dialect?: string;
  video_type?: 'UGC' | 'Animation' | 'Review' | 'Unboxing' | 'Static';
  is_top10?: boolean;
  top10_region?: string;
  source?: 'apify';
  fetched_by: string;
  userId?: string;
  ownerId?: string;
  created_at?: unknown;
}

export interface PaymentMethodDoc {
  id: string;
  name: string;
  wallet_number: string;
  network?: string;
  instructions: string;
  active: boolean;
  created_at?: unknown;
  updated_at?: unknown;
}

export interface PaymentManualDoc {
  id: string;
  uid: string;
  userId?: string;
  ownerId?: string;
  user_id?: string;
  user_name?: string;
  gmail: string;
  plan: PlanId;
  amount: number;
  currency: CurrencyCode;
  method: string;
  method_id?: string;
  wallet_snapshot?: string;
  network_snapshot?: string;
  cloudinary_url?: string;
  public_id?: string;
  uploaded_at?: unknown;
  screenshot_url: string;
  receipt_hash?: string;
  transfer_time?: string;
  tx_reference?: string;
  ai_verified?: boolean;
  ai_reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  notes?: string;
  created_at?: unknown;
  updated_at?: unknown;
}

export interface SupportTicketDoc {
  id: string;
  uid?: string | null;
  userId?: string;
  ownerId?: string;
  user_id: string;
  user_name: string;
  user_gmail?: string;
  plan: string;
  message: string;
  escalated_to_owner: boolean;
  owner_whatsapp: string;
  created_at_iso: string;
  created_at?: unknown;
}

export interface DiscountCodeDoc {
  id: string;
  code: string;
  discount_percent: number;
  expires_at: string;
  max_uses: number;
  used_count: number;
  active: boolean;
  created_at?: unknown;
}

export interface AIUsageDoc {
  id: string;
  uid: string;
  userId?: string;
  ownerId?: string;
  user_gmail: string;
  feature: string;
  ai_used: CoArenaModelId | 'failed';
  tokens: number;
  cost: number;
  status: 'success' | 'fallback' | 'error';
  dialect?: string;
  created_at?: unknown;
}

export interface FavoriteDoc {
  id: string;
  uid: string;
  userId?: string;
  ownerId?: string;
  collection_name: string;
  ad_id: string;
  advertiser_name?: string;
  ad_text?: string;
  media_url?: string | null;
  country?: string;
  ad_library_url?: string;
  is_shared?: boolean;
  created_at?: unknown;
}

export interface SavedAdDoc {
  id: string;
  uid: string;
  userId: string;
  ownerId: string;
  collection_name: string;
  ad_id: string;
  advertiser_name?: string;
  ad_text?: string;
  media_url?: string | null;
  media_type?: 'image' | 'video';
  country?: string;
  platform?: string;
  ad_library_url?: string;
  price?: number | null;
  currency?: string;
  created_at?: unknown;
}

export interface SavedSearchDoc {
  id: string;
  uid: string;
  userId: string;
  ownerId: string;
  title: string;
  query: string;
  country: string;
  platform?: string;
  category?: string;
  dialect?: string;
  created_at?: unknown;
}

export interface SearchHistoryDoc {
  id: string;
  uid: string;
  userId: string;
  ownerId: string;
  query: string;
  country: string;
  platform?: string;
  category?: string;
  dialect?: string;
  results_count: number;
  created_at?: unknown;
}

export interface AlertDoc {
  id: string;
  uid: string;
  userId?: string;
  ownerId?: string;
  competitor_name: string;
  country: string;
  last_ad_count: number;
  new_ads_found: number;
  created_at?: unknown;
  updated_at?: unknown;
}

export interface ConnectedAccountDoc {
  id: string;
  uid: string;
  userId?: string;
  ownerId?: string;
  platform: string;
  account_name: string;
  country: string;
  created_at?: unknown;
}

export interface LandingPageDoc {
  id: string;
  uid: string;
  userId?: string;
  ownerId?: string;
  title: string;
  product_name: string;
  price: number;
  currency: string;
  dialect: ArabDialect;
  headline: string;
  subheadline: string;
  benefits: string[];
  cta_text: string;
  template: string;
  image_url?: string | null;
  published: boolean;
  orders_count: number;
  created_at?: unknown;
}

export interface AuditLogDoc {
  id: string;
  actor_gmail: string;
  action: string;
  target: string;
  details?: string;
  created_at?: unknown;
}
