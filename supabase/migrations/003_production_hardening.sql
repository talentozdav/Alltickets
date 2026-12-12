-- AllTickets.store Migration 003: Production Hardening, Payment Workflows, VIP Requests & RLS Fixes
-- Safe, idempotent migration designed for Supabase PostgreSQL

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Harden existing profiles RLS (prevent public enumeration of emails/phones)
DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON profiles;
DROP POLICY IF EXISTS "Users view own profile" ON profiles;
CREATE POLICY "Users view own profile" ON profiles FOR SELECT USING (auth.uid() = id);

-- Enable RLS across all core tables (service_role bypasses RLS server-side)
ALTER TABLE IF EXISTS organizers ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS event_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS venues ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS ticket_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS seat_maps ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS reservation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS ticket_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS organizer_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public categories readable" ON event_categories;
CREATE POLICY "Public categories readable" ON event_categories FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public venues readable" ON venues;
CREATE POLICY "Public venues readable" ON venues FOR SELECT USING (true);

DROP POLICY IF EXISTS "Published event ticket types readable" ON ticket_types;
CREATE POLICY "Published event ticket types readable" ON ticket_types FOR SELECT USING (
  EXISTS (SELECT 1 FROM events WHERE events.id = ticket_types.event_id AND events.status = 'published')
);

-- 2. Roles reference table
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name user_role UNIQUE NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO roles (name, description) VALUES
  ('customer', 'Ticket buyer and wallet holder'),
  ('organizer', 'Event producer managing listings, attendees, and payouts'),
  ('staff', 'Venue gate agent authorized to scan and check in tickets'),
  ('admin', 'Platform administrator with governance, payment verification, and moderation privileges')
ON CONFLICT (name) DO NOTHING;

ALTER TABLE roles ENABLE ROW LEVEL SECURITY;

-- 3. Persistent marketplace snapshot store (active runtime mirror)
CREATE TABLE IF NOT EXISTS marketplace_state (
  state_key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE marketplace_state ENABLE ROW LEVEL SECURITY;

-- 4. Payment method instruction configuration (admin-managed)
CREATE TABLE IF NOT EXISTS payment_method_configs (
  method TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  configured BOOLEAN NOT NULL DEFAULT FALSE,
  instructions TEXT DEFAULT '',
  handle TEXT DEFAULT '',
  updated_by TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE payment_method_configs ENABLE ROW LEVEL SECURITY;

-- 5. Manual payment requests (Cash App, PayPal, Zelle, Venmo, Chime, Apple Pay)
CREATE TABLE IF NOT EXISTS payment_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  reservation_id TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL,
  billing_name TEXT NOT NULL,
  billing_email TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash_app', 'paypal', 'zelle', 'venmo', 'chime', 'apple_pay')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'EUR', 'GBP')),
  status TEXT NOT NULL DEFAULT 'pending_instructions' CHECK (status IN ('pending_instructions', 'awaiting_payment', 'payment_submitted', 'approved', 'rejected', 'expired')),
  admin_note TEXT,
  customer_note TEXT,
  order_id TEXT,
  submitted_at TIMESTAMPTZ DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_payment_requests_email ON payment_requests(billing_email);
CREATE INDEX IF NOT EXISTS idx_payment_requests_status ON payment_requests(status);
ALTER TABLE payment_requests ENABLE ROW LEVEL SECURITY;

-- 6. Bitcoin payment submissions (with duplicate txid defense)
CREATE TABLE IF NOT EXISTS bitcoin_payment_submissions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  reservation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  billing_name TEXT NOT NULL,
  billing_email TEXT NOT NULL,
  transaction_id TEXT UNIQUE NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'EUR', 'GBP')),
  btc_amount NUMERIC(18,8) NOT NULL CHECK (btc_amount > 0),
  exchange_rate NUMERIC(18,2) NOT NULL CHECK (exchange_rate > 0),
  wallet_address TEXT NOT NULL DEFAULT '1PVuR8mbkTpJXuGoVZGnZJNxdWKh1j7Anm',
  blockchain_verified BOOLEAN NOT NULL DEFAULT FALSE,
  confirmations INTEGER NOT NULL DEFAULT 0,
  detected_sats BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason TEXT,
  order_id TEXT,
  submitted_at TIMESTAMPTZ DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_btc_submissions_status ON bitcoin_payment_submissions(status);
CREATE INDEX IF NOT EXISTS idx_btc_submissions_email ON bitcoin_payment_submissions(billing_email);
ALTER TABLE bitcoin_payment_submissions ENABLE ROW LEVEL SECURITY;

-- 7. Unified payment transactions ledger
CREATE TABLE IF NOT EXISTS payment_transactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id TEXT,
  reservation_id TEXT,
  provider TEXT NOT NULL,
  provider_ref TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;

-- 8. Refunds ledger
CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ticket_id TEXT NOT NULL,
  order_id TEXT,
  user_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('requested', 'approved', 'rejected', 'completed')),
  processed_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refunds_user ON refunds(user_id);
ALTER TABLE refunds ENABLE ROW LEVEL SECURITY;

-- 9. VIP Experiences Catalog & VIP Approval Certificate Requests
CREATE TABLE IF NOT EXISTS vip_experiences (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  celebrity_name TEXT NOT NULL,
  title TEXT NOT NULL,
  category_label TEXT NOT NULL,
  short_description TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT,
  image_credit TEXT,
  image_source TEXT,
  image_license TEXT,
  image_license_url TEXT,
  base_price_cents INTEGER NOT NULL CHECK (base_price_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'available_for_request' CHECK (status IN ('available_for_request', 'pending_approval', 'unavailable')),
  terms_note TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE vip_experiences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public VIP catalog readable" ON vip_experiences;
CREATE POLICY "Public VIP catalog readable" ON vip_experiences FOR SELECT USING (true);

CREATE TABLE IF NOT EXISTS vip_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  vip_experience_id TEXT NOT NULL REFERENCES vip_experiences(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL,
  applicant_name TEXT NOT NULL,
  applicant_email TEXT NOT NULL,
  preferred_city TEXT,
  preferred_dates TEXT,
  package_notes TEXT,
  quoted_price_cents INTEGER NOT NULL CHECK (quoted_price_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  payment_method TEXT,
  payment_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('available_for_request', 'pending_approval', 'approved', 'rejected', 'fulfillment_in_progress', 'completed', 'refunded')),
  admin_note TEXT,
  reviewed_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vip_requests_email ON vip_requests(applicant_email);
CREATE INDEX IF NOT EXISTS idx_vip_requests_status ON vip_requests(status);
ALTER TABLE vip_requests ENABLE ROW LEVEL SECURITY;

-- 10. Daily Official Event Discovery tables
CREATE TABLE IF NOT EXISTS discovery_runs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  discovered_count INTEGER DEFAULT 0,
  error_message TEXT
);
ALTER TABLE discovery_runs ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS discovered_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  source_key TEXT UNIQUE NOT NULL,
  event_name TEXT NOT NULL,
  category TEXT NOT NULL,
  city TEXT,
  country TEXT,
  venue TEXT,
  starts_at TIMESTAMPTZ,
  timezone TEXT,
  ticket_status TEXT DEFAULT 'not_verified',
  official_url TEXT NOT NULL,
  source_name TEXT,
  date_checked DATE NOT NULL,
  relevance TEXT,
  change_type TEXT NOT NULL DEFAULT 'new_listing',
  verification_status TEXT NOT NULL DEFAULT 'unverified_report',
  publication_status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (publication_status IN ('pending_approval', 'published', 'rejected')),
  approval_required BOOLEAN NOT NULL DEFAULT TRUE,
  run_id UUID REFERENCES discovery_runs(id) ON DELETE SET NULL,
  raw_data JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_discovered_events_pub_status ON discovered_events(publication_status, starts_at);
ALTER TABLE discovered_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Published discoveries readable" ON discovered_events;
CREATE POLICY "Published discoveries readable" ON discovered_events FOR SELECT USING (publication_status = 'published');

-- 11. Notifications audit table
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id TEXT,
  recipient_email TEXT NOT NULL,
  template TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL,
  provider_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
