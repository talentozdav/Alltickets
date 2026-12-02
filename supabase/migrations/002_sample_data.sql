-- AllTickets.store Sample Seed Data Migration
-- Adds demonstration organizers, venues, events across US and Europe, categories, ticket types, and cinema seating.

INSERT INTO event_categories (id, slug, name, description, icon) VALUES
('11111111-1111-1111-1111-111111111101', 'concerts', 'Concerts & Live Music', 'Stadium tours, arena spectacles, and intimate acoustic sets', 'Music'),
('11111111-1111-1111-1111-111111111102', 'cinema', 'Cinema & Screenings', 'Exclusive red carpet premieres, 70mm screenings, and festivals', 'Film'),
('11111111-1111-1111-1111-111111111103', 'celebrity-experiences', 'VIP Approval Certificate Experiences', 'Exclusive photo opportunities, autograph signings, and VIP lounge access', 'Star'),
('11111111-1111-1111-1111-111111111104', 'festivals', 'Music Festivals', 'Multi-day summer festivals, electronic soundscapes, and outdoor stages', 'Sparkles'),
('11111111-1111-1111-1111-111111111105', 'theatre', 'Theatre & Performing Arts', 'West End & Broadway productions, dramatic operas, and musicals', 'Ticket'),
('11111111-1111-1111-1111-111111111106', 'comedy', 'Comedy & Stand-up', 'World tours from leading stand-up comedians and improv troupes', 'Smile')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO venues (id, name, slug, address, city, country, postal_code, timezone, capacity) VALUES
('22222222-2222-2222-2222-222222222201', 'Madison Square Arena', 'madison-square-arena', '4 Pennsylvania Plaza', 'New York', 'United States', '10001', 'America/New_York', 19500),
('22222222-2222-2222-2222-222222222202', 'The Royal Lumière Cinema', 'royal-lumiere-london', '14 Leicester Square', 'London', 'United Kingdom', 'WC2H 7NA', 'Europe/London', 680),
('22222222-2222-2222-2222-222222222203', 'Grand Palais Garnier', 'palais-garnier-paris', 'Place de l''Opéra', 'Paris', 'France', '75009', 'Europe/Paris', 1979),
('22222222-2222-2222-2222-222222222204', 'Tempelhof Arena Park', 'tempelhof-arena-berlin', 'Tempelhofer Damm 1-7', 'Berlin', 'Germany', '12101', 'Europe/Berlin', 35000),
('22222222-2222-2222-2222-222222222205', 'Beverly Hills Regency Hall', 'beverly-hills-regency', '9850 Wilshire Blvd', 'Los Angeles', 'United States', '90210', 'America/Los_Angeles', 850)
ON CONFLICT (slug) DO NOTHING;
