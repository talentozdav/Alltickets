-- AllTickets.store Database Schema
-- Supabase / PostgreSQL Migration
-- Enables extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. ENUMS
CREATE TYPE user_role AS ENUM ('customer', 'organizer', 'staff', 'admin');
CREATE TYPE event_status AS ENUM ('draft', 'pending_approval', 'published', 'suspended', 'cancelled', 'completed');
CREATE TYPE reservation_status AS ENUM ('pending', 'confirmed', 'expired', 'cancelled');
CREATE TYPE order_status AS ENUM ('pending', 'paid', 'refunded', 'partially_refunded', 'failed');
CREATE TYPE ticket_status AS ENUM ('valid', 'checked_in', 'transferred', 'refunded', 'cancelled');
CREATE TYPE verification_status AS ENUM ('unverified', 'pending', 'verified', 'rejected');
CREATE TYPE payout_status AS ENUM ('pending', 'processing', 'completed', 'failed');

-- 2. USERS & PROFILES
CREATE TABLE profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role user_role DEFAULT 'customer',
    avatar_url TEXT,
    phone TEXT,
    country TEXT DEFAULT 'US',
    preferred_currency TEXT DEFAULT 'USD',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. ORGANIZERS
CREATE TABLE organizers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    business_name TEXT NOT NULL,
    business_email TEXT NOT NULL,
    organization_type TEXT DEFAULT 'company',
    country TEXT NOT NULL,
    business_address TEXT,
    tax_id TEXT,
    verification_status verification_status DEFAULT 'pending',
    stripe_account_id TEXT,
    commission_rate_percentage NUMERIC(5,2) DEFAULT 5.00,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. EVENT CATEGORIES
CREATE TABLE event_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    icon TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. VENUES
CREATE TABLE venues (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    country TEXT NOT NULL,
    postal_code TEXT,
    timezone TEXT NOT NULL DEFAULT 'America/New_York',
    latitude NUMERIC(9,6),
    longitude NUMERIC(9,6),
    capacity INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. EVENTS
CREATE TABLE events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organizer_id UUID REFERENCES organizers(id) ON DELETE RESTRICT,
    category_id UUID REFERENCES event_categories(id) ON DELETE RESTRICT,
    venue_id UUID REFERENCES venues(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    short_description TEXT,
    description TEXT NOT NULL,
    performer TEXT,
    image_url TEXT NOT NULL,
    status event_status DEFAULT 'draft',
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    doors_open_time TIMESTAMPTZ,
    age_restriction TEXT DEFAULT 'All Ages',
    currency TEXT DEFAULT 'USD',
    is_seated BOOLEAN DEFAULT FALSE,
    policies TEXT,
    featured BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. TICKET TYPES & INVENTORY
CREATE TABLE ticket_types (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID REFERENCES events(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    price_cents INTEGER NOT NULL, -- Stored in minor currency units (cents / pence)
    fee_cents INTEGER NOT NULL DEFAULT 0,
    total_inventory INTEGER NOT NULL,
    reserved_inventory INTEGER NOT NULL DEFAULT 0,
    sold_inventory INTEGER NOT NULL DEFAULT 0,
    max_per_order INTEGER DEFAULT 8,
    sales_start_time TIMESTAMPTZ,
    sales_end_time TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. CINEMA & SEATED VENUE MAPS
CREATE TABLE seat_maps (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    venue_id UUID REFERENCES venues(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    auditorium_name TEXT,
    rows INTEGER NOT NULL,
    cols INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE seats (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    seat_map_id UUID REFERENCES seat_maps(id) ON DELETE CASCADE,
    row_label TEXT NOT NULL,
    seat_number INTEGER NOT NULL,
    tier TEXT DEFAULT 'standard', -- standard, premium, vip_recliner, wheelchair
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(seat_map_id, row_label, seat_number)
);

-- 9. RESERVATIONS (Concurrency Locking Engine)
CREATE TABLE reservations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    event_id UUID REFERENCES events(id) ON DELETE CASCADE,
    status reservation_status DEFAULT 'pending',
    expires_at TIMESTAMPTZ NOT NULL,
    total_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE reservation_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reservation_id UUID REFERENCES reservations(id) ON DELETE CASCADE,
    ticket_type_id UUID REFERENCES ticket_types(id) ON DELETE CASCADE,
    seat_id UUID REFERENCES seats(id) ON DELETE SET NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_price_cents INTEGER NOT NULL
);

-- 10. ORDERS & PAYMENTS
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE RESTRICT,
    event_id UUID REFERENCES events(id) ON DELETE RESTRICT,
    reservation_id UUID REFERENCES reservations(id) ON DELETE SET NULL,
    order_number TEXT UNIQUE NOT NULL,
    status order_status DEFAULT 'pending',
    currency TEXT NOT NULL DEFAULT 'USD',
    subtotal_cents INTEGER NOT NULL,
    service_fee_cents INTEGER NOT NULL,
    tax_cents INTEGER NOT NULL DEFAULT 0,
    discount_cents INTEGER NOT NULL DEFAULT 0,
    total_cents INTEGER NOT NULL,
    stripe_payment_intent_id TEXT,
    billing_email TEXT NOT NULL,
    billing_name TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE order_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
    ticket_type_id UUID REFERENCES ticket_types(id) ON DELETE RESTRICT,
    quantity INTEGER NOT NULL,
    unit_price_cents INTEGER NOT NULL,
    unit_fee_cents INTEGER NOT NULL
);

-- 11. DIGITAL TICKETS & QR TOKENS
CREATE TABLE tickets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID REFERENCES orders(id) ON DELETE RESTRICT,
    event_id UUID REFERENCES events(id) ON DELETE RESTRICT,
    ticket_type_id UUID REFERENCES ticket_types(id) ON DELETE RESTRICT,
    user_id UUID REFERENCES profiles(id) ON DELETE RESTRICT,
    seat_id UUID REFERENCES seats(id) ON DELETE SET NULL,
    ticket_number TEXT UNIQUE NOT NULL,
    qr_token TEXT UNIQUE NOT NULL, -- Cryptographic hash / HMAC verification token
    status ticket_status DEFAULT 'valid',
    holder_name TEXT NOT NULL,
    holder_email TEXT NOT NULL,
    seat_info TEXT, -- E.g. 'Row D, Seat 12'
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. CHECK-INS (Staff Verification Engine)
CREATE TABLE check_ins (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ticket_id UUID REFERENCES tickets(id) ON DELETE RESTRICT,
    event_id UUID REFERENCES events(id) ON DELETE RESTRICT,
    staff_profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    checked_in_at TIMESTAMPTZ DEFAULT NOW(),
    device_info TEXT,
    UNIQUE(ticket_id)
);

-- 13. TICKET TRANSFERS
CREATE TABLE ticket_transfers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ticket_id UUID REFERENCES tickets(id) ON DELETE CASCADE,
    from_user_id UUID REFERENCES profiles(id) ON DELETE RESTRICT,
    to_email TEXT NOT NULL,
    to_name TEXT NOT NULL,
    status TEXT DEFAULT 'completed',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 14. ORGANIZER PAYOUTS & PLATFORM REVENUE
CREATE TABLE organizer_payouts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organizer_id UUID REFERENCES organizers(id) ON DELETE RESTRICT,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status payout_status DEFAULT 'pending',
    stripe_transfer_id TEXT,
    period_start TIMESTAMPTZ NOT NULL,
    period_end TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 15. AUDIT LOGS
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    details JSONB,
    ip_address TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- INDEXES FOR SCALE
CREATE INDEX idx_events_slug ON events(slug);
CREATE INDEX idx_events_status ON events(status);
CREATE INDEX idx_events_category ON events(category_id);
CREATE INDEX idx_events_venue ON events(venue_id);
CREATE INDEX idx_events_start_time ON events(start_time);
CREATE INDEX idx_tickets_qr_token ON tickets(qr_token);
CREATE INDEX idx_tickets_order_id ON tickets(order_id);
CREATE INDEX idx_tickets_user_id ON tickets(user_id);
CREATE INDEX idx_orders_user_id ON orders(user_id);
CREATE INDEX idx_reservations_expires_at ON reservations(expires_at);

-- ROW LEVEL SECURITY (RLS) POLICIES
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE check_ins ENABLE ROW LEVEL SECURITY;

-- Profiles: Users can read public profile data, edit their own
CREATE POLICY "Public profiles are viewable by everyone" ON profiles FOR SELECT USING (true);
CREATE POLICY "Users can update own profile" ON profiles FOR UPDATE USING (auth.uid() = id);

-- Events: Published events visible to everyone, organizers view/edit their own
CREATE POLICY "Published events are viewable by everyone" ON events FOR SELECT USING (status = 'published');
CREATE POLICY "Organizers manage their events" ON events FOR ALL USING (
    EXISTS (SELECT 1 FROM organizers WHERE organizers.id = events.organizer_id AND organizers.profile_id = auth.uid())
);

-- Tickets: Customers view their own tickets, Staff view tickets for events they manage
CREATE POLICY "Users view own tickets" ON tickets FOR SELECT USING (auth.uid() = user_id);

-- Orders: Users view own orders
CREATE POLICY "Users view own orders" ON orders FOR SELECT USING (auth.uid() = user_id);
