import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import {
  EventItem,
  EventCategory,
  Venue,
  Profile,
  Organizer,
  ReservationHold,
  Order,
  DigitalTicket,
  CheckInVerificationResult,
  AuditLogEntry,
  AdminStats,
  OrganizerDashboardStats,
  PromoCode,
  Seat,
  SeatMap,
  PaymentMethodId,
  PaymentMethodConfig,
  PaymentRequestRecord,
  BitcoinSubmissionRecord,
  VipExperienceItem,
  VipRequestRecord,
  RefundRecord,
} from '../types';
import { sendOrderConfirmationEmail, sendTransferNotificationEmail } from './emailService.js';
import { supabase } from './db.js';
import { buildSeedVipExperiences } from './vipSeed.js';

export const ALLTICKETS_BTC_ADDRESS = '1PVuR8mbkTpJXuGoVZGnZJNxdWKh1j7Anm';

// Asynchronous Mutex for race-condition-free atomic ticket locking
export class AsyncMutex {
  private queue: (() => void)[] = [];
  private locked = false;

  public async acquire(): Promise<() => void> {
    if (this.locked) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.locked = true;
    return () => {
      this.locked = false;
      const next = this.queue.shift();
      if (next) next();
    };
  }
}

function resolveTicketSigningSecret(): string {
  if (process.env.TICKET_SIGNING_SECRET) return process.env.TICKET_SIGNING_SECRET;
  if (process.env.NODE_ENV === 'production') {
    const seed = process.env.ADMIN_PASSCODE || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SESSION_SECRET;
    if (seed) {
      return crypto.createHash('sha256').update(`alltickets-ticket:${seed}`).digest('hex');
    }
    return crypto.randomBytes(32).toString('hex');
  }
  return 'local-development-only-ticket-secret';
}

const TICKET_SIGNING_SECRET = resolveTicketSigningSecret();

export function isTicketSigningSecretConfigured(): boolean {
  return Boolean(process.env.TICKET_SIGNING_SECRET);
}

export class MarketplaceDataStore {
  public profiles: Map<string, Profile> = new Map();
  public organizers: Map<string, Organizer> = new Map();
  public categories: Map<string, EventCategory> = new Map();
  public venues: Map<string, Venue> = new Map();
  public events: Map<string, EventItem> = new Map();
  public reservations: Map<string, ReservationHold> = new Map();
  public orders: Map<string, Order> = new Map();
  public tickets: Map<string, DigitalTicket> = new Map();
  public auditLogs: AuditLogEntry[] = [];
  public promoCodes: Map<string, PromoCode> = new Map();
  public userCredentials: Map<string, string> = new Map(); // email -> passwordHash
  public paymentMethodConfigs: Map<PaymentMethodId, PaymentMethodConfig> = new Map();
  public paymentRequests: Map<string, PaymentRequestRecord> = new Map();
  public bitcoinSubmissions: Map<string, BitcoinSubmissionRecord> = new Map();
  public vipExperiences: Map<string, VipExperienceItem> = new Map();
  public vipRequests: Map<string, VipRequestRecord> = new Map();
  public refunds: Map<string, RefundRecord> = new Map();
  public usedResetNonces: Set<string> = new Set();
  public platformFeePercentage = 5.0; // 5%
  public platformFixedFeeCents = 150; // $1.50

  private mutex = new AsyncMutex();
  private dataDir = path.resolve(process.cwd(), '.data');
  private storeFilePath = path.resolve(this.dataDir, 'marketplace_store.json');
  private supabaseReady = false;
  private persistenceQueue: Promise<void> = Promise.resolve();
  public readonly ready: Promise<void>;

  constructor() {
    this.ensureDataDir();
    const loaded = this.loadFromDisk();
    if (!loaded) {
      this.seedInitialData();
      this.saveToDisk();
    }
    // Hydrate once per serverless instance before API requests are handled.
    this.ready = this.initializeSupabasePersistence();
  }

  private ensureDataDir() {
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
      }
    } catch (e) {
      console.error('Failed to create .data directory:', e);
    }
  }

  private snapshot() {
    return {
      profiles: Array.from(this.profiles.entries()),
      organizers: Array.from(this.organizers.entries()),
      categories: Array.from(this.categories.entries()),
      venues: Array.from(this.venues.entries()),
      events: Array.from(this.events.entries()),
      reservations: Array.from(this.reservations.entries()),
      orders: Array.from(this.orders.entries()),
      tickets: Array.from(this.tickets.entries()),
      auditLogs: this.auditLogs,
      promoCodes: Array.from(this.promoCodes.entries()),
      userCredentials: Array.from(this.userCredentials.entries()),
      paymentMethodConfigs: Array.from(this.paymentMethodConfigs.entries()),
      paymentRequests: Array.from(this.paymentRequests.entries()),
      bitcoinSubmissions: Array.from(this.bitcoinSubmissions.entries()),
      vipExperiences: Array.from(this.vipExperiences.entries()),
      vipRequests: Array.from(this.vipRequests.entries()),
      refunds: Array.from(this.refunds.entries()),
      usedResetNonces: Array.from(this.usedResetNonces.values()),
      platformFeePercentage: this.platformFeePercentage,
      platformFixedFeeCents: this.platformFixedFeeCents,
    };
  }

  private restoreSnapshot(state: any) {
    this.profiles = new Map(state.profiles || []);
    this.organizers = new Map(state.organizers || []);
    this.categories = new Map(state.categories || []);
    this.venues = new Map(state.venues || []);
    this.events = new Map(state.events || []);
    this.reservations = new Map(state.reservations || []);
    this.orders = new Map(state.orders || []);
    this.tickets = new Map(state.tickets || []);
    this.auditLogs = state.auditLogs || [];
    this.promoCodes = new Map(state.promoCodes || []);
    this.userCredentials = new Map(state.userCredentials || []);
    this.paymentMethodConfigs = new Map(state.paymentMethodConfigs || []);
    this.paymentRequests = new Map(state.paymentRequests || []);
    this.bitcoinSubmissions = new Map(state.bitcoinSubmissions || []);
    this.vipExperiences = new Map(state.vipExperiences || []);
    this.vipRequests = new Map(state.vipRequests || []);
    this.refunds = new Map(state.refunds || []);
    this.usedResetNonces = new Set(state.usedResetNonces || []);
    if (typeof state.platformFeePercentage === 'number') this.platformFeePercentage = state.platformFeePercentage;
    if (typeof state.platformFixedFeeCents === 'number') this.platformFixedFeeCents = state.platformFixedFeeCents;
    this.ensureRequiredDefaults();
  }

  private async initializeSupabasePersistence(): Promise<void> {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from('marketplace_state')
        .select('payload')
        .eq('state_key', 'primary')
        .maybeSingle();
      if (error) throw error;

      if (data?.payload) {
        this.restoreSnapshot(data.payload);
      } else {
        const { error: writeError } = await supabase
          .from('marketplace_state')
          .upsert({ state_key: 'primary', payload: this.snapshot(), updated_at: new Date().toISOString() });
        if (writeError) throw writeError;
      }
      this.supabaseReady = true;
    } catch (error) {
      // Keep the public catalogue available, but make the persistence failure explicit.
      console.error('AllTickets Supabase persistence initialization failed:', error);
    }
  }

  private queueSupabaseSnapshot(state: any) {
    if (!supabase || !this.supabaseReady) return;
    this.persistenceQueue = this.persistenceQueue.then(async () => {
      const { error } = await supabase!
        .from('marketplace_state')
        .upsert({ state_key: 'primary', payload: state, updated_at: new Date().toISOString() });
      if (error) throw error;
    }).catch(error => {
      console.error('AllTickets Supabase persistence write failed:', error);
    });
  }

  public saveToDisk() {
    const state = this.snapshot();
    try {
      const tmpFile = `${this.storeFilePath}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
      fs.renameSync(tmpFile, this.storeFilePath);
    } catch (err) {
      // Local filesystem writes are a development fallback only on serverless hosts.
    }
    this.queueSupabaseSnapshot(state);
  }

  private loadFromDisk(): boolean {
    try {
      if (!fs.existsSync(this.storeFilePath)) return false;
      const raw = fs.readFileSync(this.storeFilePath, 'utf-8');
      this.restoreSnapshot(JSON.parse(raw));
      return true;
    } catch (err) {
      return false;
    }
  }

  private seedInitialData() {
    // 1. Categories
    const categories: EventCategory[] = [
      {
        id: 'cat-1',
        slug: 'concerts',
        name: 'Concerts & Live Music',
        description: 'World tours, arena spectacles, and intimate live performances.',
        iconName: 'Music',
      },
      {
        id: 'cat-2',
        slug: 'cinema',
        name: 'Cinema & Screenings',
        description: 'Exclusive premieres, 70mm screenings, and reserved luxury recliner theatres.',
        iconName: 'Film',
      },
      {
        id: 'cat-3',
        slug: 'celebrity-experiences',
        name: 'VIP Approval Certificate',
        description: 'Exclusive 1-on-1 photo ops, VIP lounge access, and signed memorabilia.',
        iconName: 'Star',
      },
      {
        id: 'cat-4',
        slug: 'festivals',
        name: 'Music Festivals',
        description: 'Multi-day summer festivals, electronic soundscapes, and outdoor stages.',
        iconName: 'Sparkles',
      },
      {
        id: 'cat-5',
        slug: 'theatre',
        name: 'Theatre & Performing Arts',
        description: 'Broadway productions, West End plays, classical opera, and dance.',
        iconName: 'Ticket',
      },
      {
        id: 'cat-6',
        slug: 'comedy',
        name: 'Comedy & Stand-up',
        description: 'World-renowned comedians, stand-up tours, and improv showcases.',
        iconName: 'Smile',
      },
      {
        id: 'cat-7',
        slug: 'sports',
        name: 'Sports & Live Entertainment',
        description: 'Championship fixtures, tennis finals, and international arena sports.',
        iconName: 'Trophy',
      },
    ];
    categories.forEach(c => this.categories.set(c.id, c));

    // 2. Venues
    const venues: Venue[] = [
      {
        id: 'ven-1',
        name: 'Madison Square Arena',
        slug: 'madison-square-arena',
        address: '4 Pennsylvania Plaza',
        city: 'New York',
        country: 'United States',
        postalCode: '10001',
        timezone: 'America/New_York',
        capacity: 19500,
        latitude: 40.7505,
        longitude: -73.9934,
      },
      {
        id: 'ven-2',
        name: 'The Royal Lumière Cinema',
        slug: 'the-royal-lumiere',
        address: '14 Leicester Square',
        city: 'London',
        country: 'United Kingdom',
        postalCode: 'WC2H 7NA',
        timezone: 'Europe/London',
        capacity: 48,
        latitude: 51.5107,
        longitude: -0.1298,
      },
      {
        id: 'ven-3',
        name: 'Grand Palais Garnier',
        slug: 'grand-palais-garnier',
        address: 'Place de l\'Opéra',
        city: 'Paris',
        country: 'France',
        postalCode: '75009',
        timezone: 'Europe/Paris',
        capacity: 1979,
        latitude: 48.8719,
        longitude: 2.3316,
      },
      {
        id: 'ven-4',
        name: 'Tempelhof Arena Park',
        slug: 'tempelhof-arena-park',
        address: 'Tempelhofer Damm 1-7',
        city: 'Berlin',
        country: 'Germany',
        postalCode: '12101',
        timezone: 'Europe/Berlin',
        capacity: 35000,
        latitude: 52.4731,
        longitude: 13.4039,
      },
      {
        id: 'ven-5',
        name: 'The Regency Beverly Hills',
        slug: 'the-regency-beverly-hills',
        address: '9850 Wilshire Blvd',
        city: 'Los Angeles',
        country: 'United States',
        postalCode: '90210',
        timezone: 'America/Los_Angeles',
        capacity: 120,
        latitude: 34.0673,
        longitude: -118.4138,
      },
    ];
    venues.forEach(v => this.venues.set(v.id, v));

    // 3. Organizers
    const orgs: Organizer[] = [
      {
        id: 'org-1',
        profileId: 'usr-org-1',
        businessName: 'Vanguard Live Global',
        businessEmail: 'contact@vanguardlive.com',
        organizationType: 'company',
        country: 'United States',
        businessAddress: '350 5th Ave, New York, NY 10118',
        taxId: 'US-94827103',
        verificationStatus: 'verified',
        stripeAccountId: 'acct_1N9xLiveUnited01',
        commissionRatePercentage: 5.0,
        createdAt: '2026-01-10T10:00:00Z',
      },
      {
        id: 'org-2',
        profileId: 'usr-org-2',
        businessName: 'Lumière Theatrical & Film Group',
        businessEmail: 'screenings@lumieretheatre.co.uk',
        organizationType: 'company',
        country: 'United Kingdom',
        businessAddress: '10 Shaftesbury Ave, London W1D 7ED',
        taxId: 'GB-38491029',
        verificationStatus: 'verified',
        stripeAccountId: 'acct_1N9xLumiereFilm02',
        commissionRatePercentage: 5.0,
        createdAt: '2026-02-14T09:00:00Z',
      },
      {
        id: 'org-3',
        profileId: 'usr-org-3',
        businessName: 'Apex VIP Fan Experiences LLC',
        businessEmail: 'concierge@apexvip.com',
        organizationType: 'company',
        country: 'United States',
        businessAddress: '9000 Sunset Blvd, West Hollywood, CA 90069',
        taxId: 'US-77182944',
        verificationStatus: 'verified',
        stripeAccountId: 'acct_1N9xApexVIP03',
        commissionRatePercentage: 6.0,
        createdAt: '2026-03-01T11:00:00Z',
      },
    ];
    orgs.forEach(o => this.organizers.set(o.id, o));

    // 4. Cinema Seat Map for The Royal Lumière Cinema
    const cinemaSeats: Seat[] = [];
    const rows = ['A', 'B', 'C', 'D', 'E', 'F'];
    const cols = 8;
    for (const r of rows) {
      for (let c = 1; c <= cols; c++) {
        let tier: Seat['tier'] = 'standard';
        let priceCents = 2400; // £24.00
        if (r === 'C' || r === 'D') {
          tier = 'premium';
          priceCents = 3200;
        } else if (r === 'E' || r === 'F') {
          tier = 'vip_recliner';
          priceCents = 4500;
        }
        // pre-occupy a few seats to simulate realistic live cinema
        const isPreSold = (r === 'D' && (c === 4 || c === 5)) || (r === 'E' && c === 3);
        cinemaSeats.push({
          id: `seat-${r}${c}`,
          seatMapId: 'smap-cinema-1',
          rowLabel: r,
          seatNumber: c,
          tier,
          priceCents,
          status: isPreSold ? 'sold' : 'available',
        });
      }
    }

    const cinemaSeatMap: SeatMap = {
      id: 'smap-cinema-1',
      venueId: 'ven-2',
      name: 'Auditorium 1 — Dolby Cinema & Laser Projection',
      auditoriumName: 'Screen 1',
      rows,
      cols,
      seats: cinemaSeats,
    };

    // 5. Events
    const events: EventItem[] = [
      {
        id: 'evt-1',
        organizerId: 'org-1',
        organizerName: 'Vanguard Live Global',
        categoryId: 'cat-1',
        categorySlug: 'concerts',
        categoryName: 'Concerts & Live Music',
        venueId: 'ven-1',
        venue: venues[0],
        title: 'The Solstice World Stadium Tour: Midnight Echoes',
        slug: 'the-solstice-world-tour-midnight-echoes',
        shortDescription: 'The defining stadium concert spectacle of 2026 with monumental visual architecture.',
        description: 'Experience the international stadium phenomenon that has captivated over 1.2 million spectators worldwide. Featuring 360-degree acoustic staging, synchronized stadium light arrays, and exclusive live arrangements of chart-topping anthems.',
        performer: 'Elena Vance & The Northern Symphony',
        imageUrl: '/src/assets/images/hero_stadium_concert_1796004031787.jpg',
        status: 'published',
        startTime: '2026-12-18T20:00:00Z',
        endTime: '2026-12-18T23:30:00Z',
        doorsOpenTime: '2026-12-18T18:00:00Z',
        ageRestriction: 'All Ages (Under 16 accompanied by adult)',
        currency: 'USD',
        isSeated: false,
        featured: true,
        policies: 'Mobile ticket barcode entry only. Clear bag policy enforced. No professional camera rigs without media credential.',
        startingPriceCents: 9500, // $95.00
        tags: ['Trending', 'Stadium', 'World Tour'],
        ticketTypes: [
          {
            id: 'tkt-type-101',
            eventId: 'evt-1',
            name: 'General Admission Floor',
            description: 'Standing access to the main arena floor directly fronting the B-stage.',
            priceCents: 9500,
            feeCents: 625,
            totalInventory: 3000,
            reservedInventory: 14,
            soldInventory: 2450,
            maxPerOrder: 6,
          },
          {
            id: 'tkt-type-102',
            eventId: 'evt-1',
            name: 'Lower Bowl Reserved Tier 1',
            description: 'Prime elevated sightlines with cushioned arena seating in Sections 106-112.',
            priceCents: 16500,
            feeCents: 975,
            totalInventory: 1800,
            reservedInventory: 8,
            soldInventory: 1680,
            maxPerOrder: 6,
          },
          {
            id: 'tkt-type-103',
            eventId: 'evt-1',
            name: 'Ultra VIP Diamond Soundcheck Experience',
            description: 'Early priority entry, private acoustic soundcheck access, commemorative laminate pass, and VIP lounge hospitality.',
            priceCents: 38500,
            feeCents: 1850,
            totalInventory: 150,
            reservedInventory: 2,
            soldInventory: 138,
            maxPerOrder: 4,
          },
        ],
      },
      {
        id: 'evt-2',
        organizerId: 'org-2',
        organizerName: 'Lumière Theatrical & Film Group',
        categoryId: 'cat-2',
        categorySlug: 'cinema',
        categoryName: 'Cinema & Screenings',
        venueId: 'ven-2',
        venue: venues[1],
        title: 'Red Carpet Gala Premiere: "The Glass Horizon" (70mm Dolby Laser)',
        slug: 'glass-horizon-70mm-gala-premiere',
        shortDescription: 'Exclusive world premiere screening with director Q&A and reserved leather recliners.',
        description: 'Join academy-recognized filmmakers and the lead ensemble cast for the premiere screening of the visionary sci-fi epic "The Glass Horizon". Presented in uncompressed 70mm Dolby Vision laser format with Dolby Atmos immersive sound, followed by an in-person 40-minute post-screening conversation.',
        performer: 'Directed by Eliza Reed · Starring Julian Hayes & Camille Moreau',
        imageUrl: '/src/assets/images/cinema_film_premiere_1796004031092.jpg',
        status: 'published',
        startTime: '2026-12-14T19:30:00Z',
        endTime: '2026-12-14T23:00:00Z',
        doorsOpenTime: '2026-12-14T18:45:00Z',
        ageRestriction: 'BBFC 15 (Valid photo ID required)',
        currency: 'GBP',
        isSeated: true,
        featured: true,
        policies: 'Formal evening attire recommended. No photography or audio recording during screening. Red carpet arrival commences 45 minutes prior.',
        startingPriceCents: 2400, // £24.00
        tags: ['Premiere', '70mm', 'Director Q&A'],
        seatMap: cinemaSeatMap,
        ticketTypes: [
          {
            id: 'tkt-type-201',
            eventId: 'evt-2',
            name: 'Standard Auditorium Seat',
            description: 'Unobstructed center-view auditorium seating with Dolby Atmos audio balance.',
            priceCents: 2400,
            feeCents: 250,
            totalInventory: 24,
            reservedInventory: 0,
            soldInventory: 0,
            maxPerOrder: 4,
          },
          {
            id: 'tkt-type-202',
            eventId: 'evt-2',
            name: 'Premium Club Seat',
            description: 'Spacious high-back club chairs with extra legroom in central acoustic sweet-spot rows C & D.',
            priceCents: 3200,
            feeCents: 300,
            totalInventory: 16,
            reservedInventory: 0,
            soldInventory: 2,
            maxPerOrder: 4,
          },
          {
            id: 'tkt-type-203',
            eventId: 'evt-2',
            name: 'VIP Recliner & Reception Pass',
            description: 'Motorized leather recliner seating in Rows E & F, paired with champagne premiere lounge access and signed program brochure.',
            priceCents: 4500,
            feeCents: 400,
            totalInventory: 16,
            reservedInventory: 0,
            soldInventory: 1,
            maxPerOrder: 4,
          },
        ],
      },
      {
        id: 'evt-3',
        organizerId: 'org-3',
        organizerName: 'Apex VIP Fan Experiences LLC',
        categoryId: 'cat-3',
        categorySlug: 'celebrity-experiences',
        categoryName: 'VIP Approval Certificate',
        venueId: 'ven-5',
        venue: venues[4],
        title: 'Intimate Artist Lounge & VIP Approval Certificate: Marcus Sterling',
        slug: 'marcus-sterling-vip-artist-lounge',
        shortDescription: 'Strictly limited capacity 50-guest salon, professional portrait op, and signed custom vinyl.',
        description: 'An unprecedented encounter with Grammy-winning songwriter and producer Marcus Sterling. Hosted in the private Regency Suite, guests enjoy craft cocktails, acoustic unreleased demos, direct conversation, and a professional studio portrait session with Marcus.',
        performer: 'Marcus Sterling (Grammy Winner 2024 & 2025)',
        imageUrl: '/src/assets/images/celebrity_vip_lounge_1796004032515.jpg',
        status: 'published',
        startTime: '2026-12-22T19:00:00Z',
        endTime: '2026-12-22T22:00:00Z',
        doorsOpenTime: '2026-12-22T18:30:00Z',
        ageRestriction: '21+ Only (Government photo ID strictly checked)',
        currency: 'USD',
        isSeated: false,
        featured: true,
        policies: 'Non-transferable without 48-hour organizer authorization. One professional photo per ticket holder taken by platform photographer (digital delivered within 24h).',
        startingPriceCents: 45000, // $450.00
        tags: ['Exclusive', 'VIP Approval Certificate', 'Limited 50 Passes'],
        ticketTypes: [
          {
            id: 'tkt-type-301',
            eventId: 'evt-3',
            name: 'VIP Reception & Acoustic Session',
            description: 'Cocktail hour, acoustic performance, and Q&A discussion.',
            priceCents: 45000,
            feeCents: 2200,
            totalInventory: 35,
            reservedInventory: 1,
            soldInventory: 28,
            maxPerOrder: 2,
          },
          {
            id: 'tkt-type-302',
            eventId: 'evt-3',
            name: 'The Platinum Encounter: 1-on-1 Photo & Signed Master Disc',
            description: 'Direct 5-minute personal meet, professional studio portrait, signed archival pressing, and all VIP reception privileges.',
            priceCents: 85000,
            feeCents: 3800,
            totalInventory: 15,
            reservedInventory: 1,
            soldInventory: 12,
            maxPerOrder: 2,
          },
        ],
      },
      {
        id: 'evt-4',
        organizerId: 'org-1',
        organizerName: 'Vanguard Live Global',
        categoryId: 'cat-4',
        categorySlug: 'festivals',
        categoryName: 'Music Festivals',
        venueId: 'ven-4',
        venue: venues[3],
        title: 'Klangwerk Berlin 2027: Avant-Garde Electronic & Light Festival',
        slug: 'klangwerk-berlin-electronic-festival-2027',
        shortDescription: '3 outdoor stages, 48 international techno & ambient pioneers, 36 hours non-stop.',
        description: 'Berlin\'s historic airfield grounds transformed into an extraordinary cathedral of sound and light. Features world-leading audio fidelity across 3 spatial sound stages, monumental kinetic laser pavilions, and 48 curated live acts.',
        performer: 'Kollektiv Turmstrasse · Jon Hopkins (Live) · Bicep · Paula Temple',
        imageUrl: '/src/assets/images/festival_live_stage_1796004033090.jpg',
        status: 'published',
        startTime: '2027-05-28T14:00:00Z',
        endTime: '2027-05-30T06:00:00Z',
        doorsOpenTime: '2027-05-28T12:00:00Z',
        ageRestriction: '18+ Only',
        currency: 'EUR',
        isSeated: false,
        featured: true,
        policies: 'Multi-day RFID wristband entry. Re-entry permitted. Safe space awareness team on-site 24/7.',
        startingPriceCents: 14500, // €145.00
        tags: ['Festival', 'Electronic', 'Weekend Pass'],
        ticketTypes: [
          {
            id: 'tkt-type-401',
            eventId: 'evt-4',
            name: 'Early Bird Weekend Pass (3-Day)',
            description: 'Full 3-day access to all 3 stages from Friday 14:00 to Sunday night.',
            priceCents: 14500,
            feeCents: 850,
            totalInventory: 2000,
            reservedInventory: 12,
            soldInventory: 1980,
            maxPerOrder: 4,
          },
          {
            id: 'tkt-type-402',
            eventId: 'evt-4',
            name: 'General Admission Weekend Pass',
            description: 'Standard 3-day festival admission.',
            priceCents: 18500,
            feeCents: 1050,
            totalInventory: 8000,
            reservedInventory: 25,
            soldInventory: 4120,
            maxPerOrder: 6,
          },
          {
            id: 'tkt-type-403',
            eventId: 'evt-4',
            name: 'VIP Backstage Pavilion & Fast Track',
            description: 'Dedicated express entrance, elevated viewing decks on Stage 1 & 2, artist lounge access, and private restroom facilities.',
            priceCents: 32000,
            feeCents: 1600,
            totalInventory: 500,
            reservedInventory: 4,
            soldInventory: 390,
            maxPerOrder: 4,
          },
        ],
      },
      {
        id: 'evt-5',
        organizerId: 'org-2',
        organizerName: 'Lumière Theatrical & Film Group',
        categoryId: 'cat-5',
        categorySlug: 'theatre',
        categoryName: 'Theatre & Performing Arts',
        venueId: 'ven-3',
        venue: venues[2],
        title: 'La Tragedia di Verona: Dramatic Opera Production in Four Acts',
        slug: 'la-tragedia-di-verona-palais-garnier',
        shortDescription: 'Spectacular contemporary staging of the Italian masterpiece in Paris\' grandest opera house.',
        description: 'Under the opulent chandeliers of the Palais Garnier, international maestro Alessandro Conti conducts the Paris Philharmonic Orchestra in an unforgettable rendering of Romeo & Juliet\'s operatic legacy. Featuring world-renowned soprano Hélène de Saint-Amand.',
        performer: 'Orchestre Philharmonique de Paris · Cond. Alessandro Conti',
        imageUrl: '/src/assets/images/theatre_grand_stage_1796004033718.jpg',
        status: 'published',
        startTime: '2027-01-15T19:30:00Z',
        endTime: '2027-01-15T22:45:00Z',
        doorsOpenTime: '2027-01-15T18:45:00Z',
        ageRestriction: 'Ages 8+ (Evening dress code requested)',
        currency: 'EUR',
        isSeated: true,
        featured: false,
        policies: 'Late arrivals will not be admitted until intermission. Cloakroom available in the main foyer.',
        startingPriceCents: 7500, // €75.00
        tags: ['Opera', 'Historic Hall', 'Classical'],
        ticketTypes: [
          {
            id: 'tkt-type-501',
            eventId: 'evt-5',
            name: 'Balcony & Upper Circle',
            description: 'Panoramic grand views of the stage and Marc Chagall ceiling.',
            priceCents: 7500,
            feeCents: 500,
            totalInventory: 450,
            reservedInventory: 2,
            soldInventory: 410,
            maxPerOrder: 4,
          },
          {
            id: 'tkt-type-502',
            eventId: 'evt-5',
            name: 'Parterre Orchestra Stall',
            description: 'Ground floor orchestra seats with unmatched acoustic warmth and direct sightlines.',
            priceCents: 15500,
            feeCents: 950,
            totalInventory: 380,
            reservedInventory: 4,
            soldInventory: 320,
            maxPerOrder: 4,
          },
          {
            id: 'tkt-type-503',
            eventId: 'evt-5',
            name: 'Royal Loge Box (Private 4-Person Salon)',
            description: 'Exclusive velvet-draped private box with champagne service prior to curtain rise.',
            priceCents: 28000,
            feeCents: 1500,
            totalInventory: 40,
            reservedInventory: 0,
            soldInventory: 34,
            maxPerOrder: 4,
          },
        ],
      },
      {
        id: 'evt-6',
        organizerId: 'org-1',
        organizerName: 'Vanguard Live Global',
        categoryId: 'cat-6',
        categorySlug: 'comedy',
        categoryName: 'Comedy & Stand-up',
        venueId: 'ven-1',
        venue: venues[0],
        title: 'Midnight Comedy Gala: New York Stand-Up Special',
        slug: 'midnight-comedy-gala-nyc',
        shortDescription: 'Headlining international stand-up ensemble recorded live in New York.',
        description: 'An unscripted evening of flagship stand-up comedy featuring four acclaimed headliners on an intimate in-the-round stage. Mobile barcode tickets required.',
        performer: 'Hosted by Hannah Vance · Special Guest Lineup',
        imageUrl: '/src/assets/images/hero_stadium_concert_1796004031787.jpg',
        status: 'published',
        startTime: '2027-02-06T21:00:00Z',
        endTime: '2027-02-06T23:30:00Z',
        doorsOpenTime: '2027-02-06T19:45:00Z',
        ageRestriction: '18+ Only',
        currency: 'USD',
        isSeated: false,
        featured: false,
        policies: 'No flash photography or audio recording during taping.',
        startingPriceCents: 6500,
        tags: ['Comedy', 'New York'],
        ticketTypes: [
          {
            id: 'tkt-type-601',
            eventId: 'evt-6',
            name: 'Standard Orchestra Seat',
            description: 'Reserved main-floor comedy seating.',
            priceCents: 6500,
            feeCents: 475,
            totalInventory: 600,
            reservedInventory: 0,
            soldInventory: 120,
            maxPerOrder: 6,
          },
          {
            id: 'tkt-type-602',
            eventId: 'evt-6',
            name: 'Front Row Lounge Table',
            description: 'Stage-side table seating with priority check-in.',
            priceCents: 13500,
            feeCents: 825,
            totalInventory: 80,
            reservedInventory: 0,
            soldInventory: 32,
            maxPerOrder: 4,
          },
        ],
      },
      {
        id: 'evt-7',
        organizerId: 'org-1',
        organizerName: 'Vanguard Live Global',
        categoryId: 'cat-7',
        categorySlug: 'sports',
        categoryName: 'Sports & Live Entertainment',
        venueId: 'ven-2',
        venue: {
          ...venues[1],
          id: 'ven-london-arena',
          name: 'London Grand Indoor Arena',
          slug: 'london-grand-indoor-arena',
          address: 'Peninsula Square, Greenwich',
          capacity: 18500,
        },
        title: 'European Championship Tennis Invitational Finals',
        slug: 'european-championship-tennis-finals-london',
        shortDescription: 'Top-seeded singles and doubles championship exhibition in London.',
        description: 'Watch top-ranked international contenders compete under tournament floodlights in London. Includes courtside hospitality tiers and official digital passes.',
        performer: 'ATP & WTA Invitational Exhibition',
        imageUrl: '/src/assets/images/festival_live_stage_1796004033090.jpg',
        status: 'published',
        startTime: '2027-03-12T18:30:00Z',
        endTime: '2027-03-12T22:30:00Z',
        doorsOpenTime: '2027-03-12T17:00:00Z',
        ageRestriction: 'All Ages',
        currency: 'GBP',
        isSeated: false,
        featured: false,
        policies: 'Silence phones during play. Re-entry allowed between sets.',
        startingPriceCents: 8500,
        tags: ['Sports', 'Finals', 'London'],
        ticketTypes: [
          {
            id: 'tkt-type-701',
            eventId: 'evt-7',
            name: 'Upper Tier Baseline View',
            description: 'Elevated panoramic court sightlines.',
            priceCents: 8500,
            feeCents: 575,
            totalInventory: 1200,
            reservedInventory: 0,
            soldInventory: 410,
            maxPerOrder: 6,
          },
          {
            id: 'tkt-type-702',
            eventId: 'evt-7',
            name: 'Courtside Club Hospitality',
            description: 'Lower bowl courtside seating with lounge access.',
            priceCents: 24000,
            feeCents: 1350,
            totalInventory: 160,
            reservedInventory: 0,
            soldInventory: 64,
            maxPerOrder: 4,
          },
        ],
      },
    ];
    events.forEach(e => this.events.set(e.id, e));

    this.ensureRequiredDefaults();

    // 6. Demo Customer Profile & Initial Tickets
    const demoProfile: Profile = {
      id: 'usr-customer-1',
      email: 'customer@alltickets.store',
      fullName: 'Alexander Wright',
      role: 'customer',
      avatarUrl: '',
      phone: '+1 (555) 234-8901',
      country: 'United States',
      preferredCurrency: 'USD',
      createdAt: '2026-04-01T08:00:00Z',
    };
    this.profiles.set(demoProfile.id, demoProfile);

    // 7. Demo Initial Confirmed Order & Tickets for testing wallet & scanner immediately
    const demoOrder: Order = {
      id: 'ord-demo-1',
      userId: demoProfile.id,
      eventId: 'evt-1',
      eventTitle: events[0].title,
      eventDate: events[0].startTime,
      venueName: events[0].venue.name,
      city: events[0].venue.city,
      country: events[0].venue.country,
      orderNumber: 'AT-89K27P',
      status: 'paid',
      currency: 'USD',
      subtotalCents: 19000,
      serviceFeeCents: 1250,
      discountCents: 0,
      totalCents: 20250,
      billingEmail: 'customer@alltickets.store',
      billingName: 'Alexander Wright',
      createdAt: '2026-11-20T14:22:10Z',
      items: [
        {
          id: 'item-demo-1',
          orderId: 'ord-demo-1',
          ticketTypeId: 'tkt-type-101',
          ticketTypeName: 'General Admission Floor',
          quantity: 2,
          unitPriceCents: 9500,
          unitFeeCents: 625,
        },
      ],
      ticketIds: ['tkt-active-1', 'tkt-active-2'],
    };
    this.orders.set(demoOrder.id, demoOrder);

    // Generate cryptographic tokens for the initial tickets
    const tkt1Token = this.createCryptographicToken('tkt-active-1', 'evt-1', demoOrder.id);
    const tkt2Token = this.createCryptographicToken('tkt-active-2', 'evt-1', demoOrder.id);

    const ticket1: DigitalTicket = {
      id: 'tkt-active-1',
      orderId: demoOrder.id,
      orderNumber: demoOrder.orderNumber,
      eventId: 'evt-1',
      eventTitle: events[0].title,
      eventDate: events[0].startTime,
      doorsOpenTime: events[0].doorsOpenTime,
      venueName: events[0].venue.name,
      venueAddress: events[0].venue.address,
      city: events[0].venue.city,
      country: events[0].venue.country,
      ticketTypeId: 'tkt-type-101',
      ticketTypeName: 'General Admission Floor',
      userId: demoProfile.id,
      ticketNumber: 'TKT-78A1-01',
      qrToken: tkt1Token,
      status: 'valid',
      holderName: 'Alexander Wright',
      holderEmail: 'customer@alltickets.store',
      seatInfo: 'Floor GA · Gate 4 Entry',
      priceCents: 9500,
      currency: 'USD',
      entryInstructions: 'Present this digital barcode at Gate 4. Photo ID matching ticket holder name required for GA entry.',
      createdAt: '2026-11-20T14:22:15Z',
    };

    const ticket2: DigitalTicket = {
      id: 'tkt-active-2',
      orderId: demoOrder.id,
      orderNumber: demoOrder.orderNumber,
      eventId: 'evt-1',
      eventTitle: events[0].title,
      eventDate: events[0].startTime,
      doorsOpenTime: events[0].doorsOpenTime,
      venueName: events[0].venue.name,
      venueAddress: events[0].venue.address,
      city: events[0].venue.city,
      country: events[0].venue.country,
      ticketTypeId: 'tkt-type-101',
      ticketTypeName: 'General Admission Floor',
      userId: demoProfile.id,
      ticketNumber: 'TKT-78A1-02',
      qrToken: tkt2Token,
      status: 'valid',
      holderName: 'Alexander Wright (Guest)',
      holderEmail: 'customer@alltickets.store',
      seatInfo: 'Floor GA · Gate 4 Entry',
      priceCents: 9500,
      currency: 'USD',
      entryInstructions: 'Present this digital barcode at Gate 4. Must enter concurrently or arrive with primary purchaser.',
      createdAt: '2026-11-20T14:22:15Z',
    };

    this.tickets.set(ticket1.id, ticket1);
    this.tickets.set(ticket2.id, ticket2);

    // Pre-generate QR data URLs for the demo tickets asynchronously
    QRCode.toDataURL(tkt1Token, { errorCorrectionLevel: 'H', margin: 2, width: 280 }).then(url => {
      ticket1.qrDataUrl = url;
    }).catch(console.error);

    QRCode.toDataURL(tkt2Token, { errorCorrectionLevel: 'H', margin: 2, width: 280 }).then(url => {
      ticket2.qrDataUrl = url;
    }).catch(console.error);

    // 8. Promo Codes
    this.promoCodes.set('ALLACCESS10', {
      code: 'ALLACCESS10',
      discountPercentage: 10,
      validUntil: '2027-12-31T23:59:59Z',
      active: true,
    });
    this.promoCodes.set('VIPEXPERIENCE25', {
      code: 'VIPEXPERIENCE25',
      discountPercentage: 25,
      minSubtotalCents: 20000,
      validUntil: '2027-12-31T23:59:59Z',
      active: true,
    });

    // 9. Initial Audit Log
    this.recordAuditLog('system', 'SYSTEM_INITIALIZATION', 'MarketplaceDataStore', 'core', 'AllTickets marketplace catalog and inventory initialized with US/EU multi-currency seed data.');
  }

  // --- CRYPTOGRAPHIC TICKET TOKEN ENGINE ---
  public createCryptographicToken(ticketId: string, eventId: string, orderId: string): string {
    const payload = `${ticketId}:${eventId}:${orderId}:${Date.now()}`;
    const hmac = crypto.createHmac('sha256', TICKET_SIGNING_SECRET).update(payload).digest('hex');
    // Return structured token: ticketId.timestamp.signature
    return `ATT-${ticketId.replace(/[^a-zA-Z0-9]/g, '')}-${hmac.substring(0, 24).toUpperCase()}`;
  }

  // --- AUDIT LOGGING ---
  public recordAuditLog(userId: string | undefined, action: string, entityType: string, entityId: string, details: string) {
    const entry: AuditLogEntry = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      userId,
      action,
      entityType,
      entityId,
      details,
    };
    this.auditLogs.unshift(entry);
    // Keep last 500 audit logs
    if (this.auditLogs.length > 500) {
      this.auditLogs.pop();
    }
  }

  // --- CONCURRENCY-SAFE RESERVATION HOLD ENGINE ---
  public async createReservation(params: {
    userId: string;
    eventId: string;
    items: {
      ticketTypeId: string;
      seatId?: string;
      quantity: number;
    }[];
  }): Promise<{ success: boolean; reservation?: ReservationHold; error?: string }> {
    const release = await this.mutex.acquire();
    try {
      this.cleanExpiredReservations();

      const event = this.events.get(params.eventId);
      if (!event) {
        return { success: false, error: 'Event not found' };
      }

      if (event.status !== 'published') {
        return { success: false, error: 'Event is not currently open for ticket purchases' };
      }

      // Check inventory availability atomically
      for (const item of params.items) {
        const ticketType = event.ticketTypes.find(t => t.id === item.ticketTypeId);
        if (!ticketType) {
          return { success: false, error: `Invalid ticket type: ${item.ticketTypeId}` };
        }
        const available = ticketType.totalInventory - (ticketType.reservedInventory + ticketType.soldInventory);
        if (item.quantity > available) {
          return { success: false, error: `Only ${available} tickets remaining for ${ticketType.name}` };
        }

        // Check cinema seat collision
        if (item.seatId && event.seatMap) {
          const seat = event.seatMap.seats.find(s => s.id === item.seatId);
          if (!seat) {
            return { success: false, error: `Seat ${item.seatId} does not exist in auditorium plan` };
          }
          if (seat.status !== 'available') {
            return { success: false, error: `Seat Row ${seat.rowLabel}-${seat.seatNumber} is no longer available` };
          }
        }
      }

      // Lock inventory: increment reservedInventory & mark seat as reserved
      const holdItems: ReservationHold['items'] = [];
      let subtotalCents = 0;
      let serviceFeeCents = 0;

      for (const item of params.items) {
        const ticketType = event.ticketTypes.find(t => t.id === item.ticketTypeId)!;
        ticketType.reservedInventory += item.quantity;

        let seatInfo: string | undefined = undefined;
        let unitPrice = ticketType.priceCents;

        if (item.seatId && event.seatMap) {
          const seat = event.seatMap.seats.find(s => s.id === item.seatId)!;
          seat.status = 'reserved';
          seatInfo = `Row ${seat.rowLabel}, Seat ${seat.seatNumber} (${seat.tier.replace('_', ' ')})`;
          unitPrice = seat.priceCents;
        }

        const itemSubtotal = unitPrice * item.quantity;
        const itemFee = Math.round((unitPrice * (this.platformFeePercentage / 100)) + this.platformFixedFeeCents) * item.quantity;

        subtotalCents += itemSubtotal;
        serviceFeeCents += itemFee;

        holdItems.push({
          ticketTypeId: ticketType.id,
          ticketTypeName: ticketType.name,
          seatId: item.seatId,
          seatInfo,
          quantity: item.quantity,
          unitPriceCents: unitPrice,
          feeCents: itemFee,
        });
      }

      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString(); // 10 minute hold
      const reservation: ReservationHold = {
        id: `res-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        userId: params.userId,
        eventId: params.eventId,
        expiresAt,
        items: holdItems,
        subtotalCents,
        serviceFeeCents,
        totalCents: subtotalCents + serviceFeeCents,
        currency: event.currency,
      };

      this.reservations.set(reservation.id, reservation);

      this.recordAuditLog(
        params.userId,
        'RESERVATION_CREATED',
        'Reservation',
        reservation.id,
        `Temporary hold placed on ${holdItems.length} items for event "${event.title}". Expires at ${expiresAt}`
      );

      this.saveToDisk();
      return { success: true, reservation };
    } finally {
      release();
    }
  }

  // --- RELEASE OR CLEANUP EXPIRED RESERVATIONS ---
  public cleanExpiredReservations() {
    const now = Date.now();
    for (const [id, res] of this.reservations.entries()) {
      if (new Date(res.expiresAt).getTime() < now) {
        this.releaseReservation(id, 'Reservation expired after 10-minute hold window');
      }
    }
  }

  public releaseReservation(reservationId: string, reason = 'Cancelled by user') {
    const res = this.reservations.get(reservationId);
    if (!res) return;

    const event = this.events.get(res.eventId);
    if (event) {
      for (const item of res.items) {
        const ticketType = event.ticketTypes.find(t => t.id === item.ticketTypeId);
        if (ticketType) {
          ticketType.reservedInventory = Math.max(0, ticketType.reservedInventory - item.quantity);
        }
        if (item.seatId && event.seatMap) {
          const seat = event.seatMap.seats.find(s => s.id === item.seatId);
          if (seat && seat.status === 'reserved') {
            seat.status = 'available';
          }
        }
      }
    }

    this.reservations.delete(reservationId);
    this.recordAuditLog(res.userId, 'RESERVATION_RELEASED', 'Reservation', reservationId, reason);
  }

  public applyPromoToReservation(reservationId: string, code: string): { success: boolean; reservation?: ReservationHold; error?: string } {
    this.cleanExpiredReservations();
    const reservation = this.reservations.get(reservationId);
    if (!reservation) {
      return { success: false, error: 'Reservation expired or not found.' };
    }
    const cleanCode = code.toUpperCase().trim();
    const promo = this.promoCodes.get(cleanCode);
    if (!promo || !promo.active || new Date(promo.validUntil).getTime() <= Date.now()) {
      return { success: false, error: 'Invalid or expired promotional code.' };
    }
    if (promo.minSubtotalCents && reservation.subtotalCents < promo.minSubtotalCents) {
      return {
        success: false,
        error: `Promo code ${promo.code} requires a ticket subtotal of at least ${(promo.minSubtotalCents / 100).toFixed(2)} ${reservation.currency}.`,
      };
    }
    const discountCents = Math.round((reservation.subtotalCents * promo.discountPercentage) / 100);
    reservation.promoCode = promo.code;
    reservation.discountCents = discountCents;
    reservation.totalCents = Math.max(0, reservation.subtotalCents + reservation.serviceFeeCents - discountCents);
    this.saveToDisk();
    return { success: true, reservation };
  }

  // --- ORDER CONFIRMATION & DIGITAL TICKET GENERATION ---
  public async confirmOrder(params: {
    reservationId: string;
    billingName: string;
    billingEmail: string;
    promoCode?: string;
    paymentIntentId?: string;
  }): Promise<{ success: boolean; order?: Order; tickets?: DigitalTicket[]; error?: string }> {
    const release = await this.mutex.acquire();
    try {
      this.cleanExpiredReservations();

      const reservation = this.reservations.get(params.reservationId);
      if (!reservation) {
        return { success: false, error: 'Reservation has expired or is invalid. Please select your tickets again.' };
      }

      const event = this.events.get(reservation.eventId);
      if (!event) {
        return { success: false, error: 'Event not found' };
      }

      // Apply promo code discount if valid
      let discountCents = 0;
      const effectivePromo = params.promoCode || reservation.promoCode;
      if (effectivePromo) {
        const promo = this.promoCodes.get(effectivePromo.toUpperCase().trim());
        if (promo && promo.active && new Date(promo.validUntil).getTime() > Date.now()) {
          if (!promo.minSubtotalCents || reservation.subtotalCents >= promo.minSubtotalCents) {
            discountCents = Math.round((reservation.subtotalCents * promo.discountPercentage) / 100);
          }
        }
      }

      const finalTotalCents = Math.max(0, reservation.subtotalCents + reservation.serviceFeeCents - discountCents);

      // Atomically transfer reservedInventory to soldInventory & finalize seats
      const orderItems: Order['items'] = [];
      const generatedTickets: DigitalTicket[] = [];
      const orderId = `ord-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const orderNumber = `AT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      let ticketCounter = 1;
      for (const item of reservation.items) {
        const ticketType = event.ticketTypes.find(t => t.id === item.ticketTypeId);
        if (ticketType) {
          ticketType.reservedInventory = Math.max(0, ticketType.reservedInventory - item.quantity);
          ticketType.soldInventory += item.quantity;
        }

        if (item.seatId && event.seatMap) {
          const seat = event.seatMap.seats.find(s => s.id === item.seatId);
          if (seat) {
            seat.status = 'sold';
          }
        }

        orderItems.push({
          id: `oi-${Date.now()}-${ticketCounter}`,
          orderId,
          ticketTypeId: item.ticketTypeId,
          ticketTypeName: item.ticketTypeName,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          unitFeeCents: item.feeCents / item.quantity,
          seatInfo: item.seatInfo,
        });

        // Generate individual digital tickets for each quantity
        for (let q = 0; q < item.quantity; q++) {
          const ticketId = `tkt-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
          const qrToken = this.createCryptographicToken(ticketId, event.id, orderId);
          const ticketNumber = `TKT-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${String(ticketCounter).padStart(2, '0')}`;

          const ticket: DigitalTicket = {
            id: ticketId,
            orderId,
            orderNumber,
            eventId: event.id,
            eventTitle: event.title,
            eventDate: event.startTime,
            doorsOpenTime: event.doorsOpenTime,
            venueName: event.venue?.name || 'AllTickets Partner Venue',
            venueAddress: event.venue?.address || '100 Entertainment Way',
            city: event.venue?.city || 'London',
            country: event.venue?.country || 'United Kingdom',
            ticketTypeId: item.ticketTypeId,
            ticketTypeName: item.ticketTypeName,
            userId: reservation.userId,
            ticketNumber,
            qrToken,
            status: 'valid',
            holderName: params.billingName,
            holderEmail: params.billingEmail,
            seatInfo: item.seatInfo || 'General Admission',
            priceCents: item.unitPriceCents,
            currency: event.currency,
            entryInstructions: `Present this digital barcode at the main gate. Government-issued photo ID matching the name "${params.billingName}" may be requested at entry.`,
            createdAt: new Date().toISOString(),
          };

          // Generate QR code data URL
          try {
            ticket.qrDataUrl = await QRCode.toDataURL(qrToken, {
              errorCorrectionLevel: 'H',
              margin: 2,
              width: 280,
              color: { dark: '#111111', light: '#FFFFFF' },
            });
          } catch (e) {
            console.error('Failed to generate QR data URL:', e);
          }

          generatedTickets.push(ticket);
          this.tickets.set(ticket.id, ticket);
          ticketCounter++;
        }
      }

      const order: Order = {
        id: orderId,
        userId: reservation.userId,
        eventId: event.id,
        eventTitle: event.title,
        eventDate: event.startTime,
        venueName: event.venue.name,
        city: event.venue.city,
        country: event.venue.country,
        orderNumber,
        status: 'paid',
        currency: event.currency,
        subtotalCents: reservation.subtotalCents,
        serviceFeeCents: reservation.serviceFeeCents,
        discountCents,
        totalCents: finalTotalCents,
        billingEmail: params.billingEmail,
        billingName: params.billingName,
        createdAt: new Date().toISOString(),
        items: orderItems,
        ticketIds: generatedTickets.map(t => t.id),
      };

      this.orders.set(order.id, order);
      this.reservations.delete(params.reservationId);

      this.recordAuditLog(
        reservation.userId,
        'ORDER_COMPLETED',
        'Order',
        order.id,
        `Order ${order.orderNumber} successfully completed. ${generatedTickets.length} digital tickets issued. Total: ${event.currency} ${(finalTotalCents / 100).toFixed(2)}.`
      );

      this.saveToDisk();

      // Dispatch confirmation email
      sendOrderConfirmationEmail({
        order,
        tickets: generatedTickets,
        toEmail: params.billingEmail,
        toName: params.billingName,
      }).catch(console.error);

      return { success: true, order, tickets: generatedTickets };
    } finally {
      release();
    }
  }

  // --- STAFF TICKET SCANNING & CHECK-IN ENGINE ---
  public async verifyAndCheckInTicket(params: {
    qrToken: string;
    eventId?: string;
    staffId?: string;
    staffName?: string;
  }): Promise<CheckInVerificationResult> {
    const release = await this.mutex.acquire();
    try {
      const token = params.qrToken.trim();
      let foundTicket: DigitalTicket | undefined;

      for (const t of this.tickets.values()) {
        if (t.qrToken === token || t.ticketNumber.toUpperCase() === token.toUpperCase()) {
          foundTicket = t;
          break;
        }
      }

      if (!foundTicket) {
        this.recordAuditLog(
          params.staffId,
          'SCAN_FAILED_INVALID_TOKEN',
          'Ticket',
          'UNKNOWN',
          `Scanner rejected invalid ticket code or token: "${token.substring(0, 16)}..."`
        );
        return {
          valid: false,
          status: 'invalid_token',
          message: 'Invalid ticket token or unrecognized QR code. Entry refused.',
        };
      }

      // Check event match if eventId specified
      if (params.eventId && foundTicket.eventId !== params.eventId) {
        const scannedEvent = this.events.get(foundTicket.eventId);
        return {
          valid: false,
          status: 'wrong_event',
          message: `Ticket is for a different event: "${scannedEvent?.title || 'Unknown Event'}". Entry refused.`,
          ticket: foundTicket,
        };
      }

      // Check status
      if (foundTicket.status === 'checked_in') {
        return {
          valid: false,
          status: 'already_checked_in',
          message: `DUPLICATE ENTRY ALERT: This ticket was already checked in at ${foundTicket.checkedInAt || 'prior time'}. Entry refused.`,
          ticket: foundTicket,
          previouslyCheckedInAt: foundTicket.checkedInAt,
        };
      }

      if (foundTicket.status === 'refunded') {
        return {
          valid: false,
          status: 'refunded',
          message: 'This ticket was refunded and cancelled. Entry refused.',
          ticket: foundTicket,
        };
      }

      if (foundTicket.status === 'cancelled') {
        return {
          valid: false,
          status: 'cancelled',
          message: 'This ticket was revoked or cancelled by the event organizer. Entry refused.',
          ticket: foundTicket,
        };
      }

      // Atomically mark checked in
      const checkInTime = new Date().toISOString();
      foundTicket.status = 'checked_in';
      foundTicket.checkedInAt = checkInTime;

      this.recordAuditLog(
        params.staffId,
        'TICKET_CHECKED_IN',
        'Ticket',
        foundTicket.id,
        `Ticket #${foundTicket.ticketNumber} (${foundTicket.holderName}) successfully checked in by staff "${params.staffName || 'Gate Agent'}" at ${checkInTime}.`
      );

      this.saveToDisk();

      return {
        valid: true,
        status: 'valid',
        message: `ENTRY GRANTED · ${foundTicket.holderName} · ${foundTicket.seatInfo || foundTicket.ticketTypeName}`,
        ticket: foundTicket,
        checkedInAt: checkInTime,
      };
    } finally {
      release();
    }
  }

  // --- TICKET TRANSFER ENGINE ---
  public async transferTicket(params: {
    ticketId: string;
    fromUserId: string;
    toEmail: string;
    toName: string;
  }): Promise<{ success: boolean; ticket?: DigitalTicket; error?: string }> {
    const release = await this.mutex.acquire();
    try {
      const ticket = this.tickets.get(params.ticketId);
      if (!ticket) return { success: false, error: 'Ticket not found' };
      if (ticket.userId !== params.fromUserId) return { success: false, error: 'Unauthorized ticket transfer attempt' };
      if (ticket.status !== 'valid') return { success: false, error: `Cannot transfer ticket with status: ${ticket.status}` };

      const oldHolder = ticket.holderName;
      ticket.holderName = params.toName;
      ticket.holderEmail = params.toEmail;
      // Generate new QR token to invalidate the previous barcode
      ticket.qrToken = this.createCryptographicToken(ticket.id, ticket.eventId, ticket.orderId);

      // Update QR data url
      try {
        ticket.qrDataUrl = await QRCode.toDataURL(ticket.qrToken, {
          errorCorrectionLevel: 'H',
          margin: 2,
          width: 280,
          color: { dark: '#111111', light: '#FFFFFF' },
        });
      } catch (err) {
        console.error('Error refreshing QR on transfer', err);
      }

      this.recordAuditLog(
        params.fromUserId,
        'TICKET_TRANSFERRED',
        'Ticket',
        ticket.id,
        `Ticket #${ticket.ticketNumber} transferred from ${oldHolder} to ${params.toName} (${params.toEmail}). Token re-keyed.`
      );

      this.saveToDisk();

      sendTransferNotificationEmail({
        ticket,
        fromName: oldHolder,
        toEmail: params.toEmail,
        toName: params.toName,
      }).catch(console.error);

      return { success: true, ticket };
    } finally {
      release();
    }
  }

  // --- REQUEST REFUND ENGINE ---
  public async requestRefund(params: {
    ticketId: string;
    userId: string;
    reason: string;
  }): Promise<{ success: boolean; message?: string; error?: string }> {
    const release = await this.mutex.acquire();
    try {
      const ticket = this.tickets.get(params.ticketId);
      if (!ticket) return { success: false, error: 'Ticket not found' };
      if (ticket.userId !== params.userId) return { success: false, error: 'Unauthorized' };
      if (ticket.status !== 'valid') return { success: false, error: 'Only unused valid tickets can be refunded' };

      ticket.status = 'refunded';

      // Release sold count on ticket type
      const event = this.events.get(ticket.eventId);
      if (event) {
        const type = event.ticketTypes.find(t => t.id === ticket.ticketTypeId);
        if (type) {
          type.soldInventory = Math.max(0, type.soldInventory - 1);
        }
      }

      const refundRecord: RefundRecord = {
        id: `ref-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        ticketId: ticket.id,
        orderId: ticket.orderId,
        userId: params.userId,
        amountCents: ticket.priceCents,
        currency: ticket.currency,
        reason: params.reason,
        status: 'completed',
        processedBy: params.userId,
        createdAt: new Date().toISOString(),
      };
      this.refunds.set(refundRecord.id, refundRecord);

      this.recordAuditLog(
        params.userId,
        'TICKET_REFUNDED',
        'Ticket',
        ticket.id,
        `Ticket #${ticket.ticketNumber} marked as refunded. Reason: ${params.reason}. Inventory restored.`
      );

      this.saveToDisk();
      return { success: true, message: `Ticket #${ticket.ticketNumber} has been refunded and cancelled.` };
    } finally {
      release();
    }
  }

  public ensureRequiredDefaults() {
    if (!this.categories.has('cat-7')) {
      this.categories.set('cat-7', {
        id: 'cat-7',
        slug: 'sports',
        name: 'Sports & Live Entertainment',
        description: 'Championship fixtures, tennis finals, and international arena sports.',
        iconName: 'Trophy',
      });
    }

    if (this.vipExperiences.size === 0) {
      for (const vip of buildSeedVipExperiences()) {
        this.vipExperiences.set(vip.id, vip);
      }
    }

    const now = new Date().toISOString();
    const defaultPaymentMethods: PaymentMethodConfig[] = [
      {
        method: 'bitcoin',
        label: 'Bitcoin (BTC)',
        group: 'Crypto',
        enabled: true,
        configured: true,
        handle: ALLTICKETS_BTC_ADDRESS,
        instructions: `Send the exact quoted BTC amount to ${ALLTICKETS_BTC_ADDRESS} and submit your 64-character transaction hash for blockchain verification and admin approval.`,
        updatedAt: now,
      },
      {
        method: 'paypal',
        label: 'PayPal',
        group: 'Wallet',
        enabled: true,
        configured: false,
        handle: '',
        instructions: '',
        updatedAt: now,
      },
      {
        method: 'cash_app',
        label: 'Cash App',
        group: 'Transfer',
        enabled: true,
        configured: false,
        handle: '',
        instructions: '',
        updatedAt: now,
      },
      {
        method: 'zelle',
        label: 'Zelle',
        group: 'Transfer',
        enabled: true,
        configured: false,
        handle: '',
        instructions: '',
        updatedAt: now,
      },
      {
        method: 'venmo',
        label: 'Venmo',
        group: 'Transfer',
        enabled: true,
        configured: false,
        handle: '',
        instructions: '',
        updatedAt: now,
      },
      {
        method: 'chime',
        label: 'Chime',
        group: 'Transfer',
        enabled: true,
        configured: false,
        handle: '',
        instructions: '',
        updatedAt: now,
      },
      {
        method: 'apple_pay',
        label: 'Apple Pay',
        group: 'Wallet',
        enabled: false,
        configured: false,
        handle: '',
        instructions: 'Apple Pay requires verified Stripe Apple Pay merchant domain integration before activation.',
        updatedAt: now,
      },
    ];

    for (const cfg of defaultPaymentMethods) {
      if (!this.paymentMethodConfigs.has(cfg.method)) {
        this.paymentMethodConfigs.set(cfg.method, cfg);
      }
    }
  }

  public updatePaymentMethodConfig(
    method: PaymentMethodId,
    updates: Partial<Pick<PaymentMethodConfig, 'enabled' | 'configured' | 'handle' | 'instructions'>>,
    adminUserId: string
  ): PaymentMethodConfig | null {
    const existing = this.paymentMethodConfigs.get(method);
    if (!existing) return null;
    if (method === 'bitcoin') {
      // Protect canonical receiving wallet address from accidental overwrite unless instructions change
      existing.instructions = updates.instructions !== undefined ? updates.instructions : existing.instructions;
      existing.enabled = updates.enabled !== undefined ? updates.enabled : existing.enabled;
    } else {
      if (updates.enabled !== undefined) existing.enabled = updates.enabled;
      if (updates.handle !== undefined) existing.handle = updates.handle;
      if (updates.instructions !== undefined) existing.instructions = updates.instructions;
      if (updates.configured !== undefined) {
        existing.configured = updates.configured;
      } else {
        existing.configured = Boolean(existing.instructions && existing.instructions.trim().length >= 8);
      }
    }
    existing.updatedAt = new Date().toISOString();
    existing.updatedBy = adminUserId;
    this.recordAuditLog(adminUserId, 'PAYMENT_METHOD_CONFIG_UPDATED', 'PaymentMethodConfig', method, `Updated ${method} config (enabled=${existing.enabled}, configured=${existing.configured})`);
    this.saveToDisk();
    return existing;
  }

  // --- USER AUTHENTICATION & GDPR COMPLIANCE ---
  public registerUser(profile: Profile, passwordHash: string): Profile {
    this.profiles.set(profile.id, profile);
    this.userCredentials.set(profile.email.toLowerCase().trim(), passwordHash);
    this.saveToDisk();
    return profile;
  }

  public updateUserPasswordHash(email: string, passwordHash: string): boolean {
    const norm = email.toLowerCase().trim();
    const user = this.getUserByEmail(norm);
    if (!user) return false;
    this.userCredentials.set(norm, passwordHash);
    this.saveToDisk();
    return true;
  }

  public getUserByEmail(email: string): Profile | undefined {
    const norm = email.toLowerCase().trim();
    for (const p of this.profiles.values()) {
      if (p.email.toLowerCase() === norm) return p;
    }
    return undefined;
  }

  public getUserById(id: string): Profile | undefined {
    return this.profiles.get(id);
  }

  public getPasswordHash(email: string): string | undefined {
    return this.userCredentials.get(email.toLowerCase().trim());
  }

  public deleteUser(userId: string): boolean {
    const profile = this.profiles.get(userId);
    if (!profile) return false;

    this.profiles.delete(userId);
    this.userCredentials.delete(profile.email.toLowerCase().trim());
    this.recordAuditLog(userId, 'GDPR_USER_DELETED', 'Profile', userId, `User ${profile.email} account deleted per GDPR/CCPA request.`);
    this.saveToDisk();
    return true;
  }

  public getUserFullExport(userId: string): any {
    const profile = this.profiles.get(userId);
    const userOrders = Array.from(this.orders.values()).filter(o => o.userId === userId);
    const userTickets = Array.from(this.tickets.values()).filter(t => t.userId === userId);
    const userVipRequests = Array.from(this.vipRequests.values()).filter(v => v.userId === userId);

    return {
      exportedAt: new Date().toISOString(),
      profile,
      orders: userOrders,
      tickets: userTickets,
      vipRequests: userVipRequests,
    };
  }

  // --- ORGANIZER STATS ---
  public getOrganizerStats(organizerId: string): OrganizerDashboardStats {
    let totalRevenueCents = 0;
    let platformFeesCents = 0;
    let ticketsSold = 0;
    let ticketsRemaining = 0;
    let activeEventsCount = 0;

    const orgEvents = Array.from(this.events.values()).filter(e => e.organizerId === organizerId);
    for (const evt of orgEvents) {
      if (evt.status === 'published') activeEventsCount++;
      for (const t of evt.ticketTypes) {
        ticketsSold += t.soldInventory;
        ticketsRemaining += (t.totalInventory - (t.soldInventory + t.reservedInventory));
        totalRevenueCents += t.soldInventory * t.priceCents;
        platformFeesCents += t.soldInventory * t.feeCents;
      }
    }

    const netEarningsCents = totalRevenueCents - platformFeesCents;

    return {
      totalRevenueCents,
      netEarningsCents,
      platformFeesCents,
      ticketsSold,
      ticketsRemaining,
      activeEventsCount,
      pendingPayoutsCents: Math.round(netEarningsCents * 0.4),
      completedPayoutsCents: Math.round(netEarningsCents * 0.6),
      recentSales: [
        { date: '2026-11-23', revenueCents: Math.round(totalRevenueCents * 0.12), ticketsSold: Math.round(ticketsSold * 0.1) },
        { date: '2026-11-24', revenueCents: Math.round(totalRevenueCents * 0.15), ticketsSold: Math.round(ticketsSold * 0.14) },
        { date: '2026-11-25', revenueCents: Math.round(totalRevenueCents * 0.18), ticketsSold: Math.round(ticketsSold * 0.17) },
        { date: '2026-11-26', revenueCents: Math.round(totalRevenueCents * 0.22), ticketsSold: Math.round(ticketsSold * 0.21) },
        { date: '2026-11-27', revenueCents: Math.round(totalRevenueCents * 0.19), ticketsSold: Math.round(ticketsSold * 0.2) },
        { date: '2026-11-28', revenueCents: Math.round(totalRevenueCents * 0.25), ticketsSold: Math.round(ticketsSold * 0.24) },
        { date: '2026-11-29', revenueCents: Math.round(totalRevenueCents * 0.28), ticketsSold: Math.round(ticketsSold * 0.26) },
      ],
    };
  }

  // --- ADMIN STATS ---
  public getAdminStats(): AdminStats {
    let grossMerchandiseValueCents = 0;
    let platformRevenueCents = 0;
    let totalTicketsSold = 0;
    let activeEventsCount = 0;

    for (const evt of this.events.values()) {
      if (evt.status === 'published') activeEventsCount++;
      for (const t of evt.ticketTypes) {
        totalTicketsSold += t.soldInventory;
        grossMerchandiseValueCents += t.soldInventory * t.priceCents;
        platformRevenueCents += t.soldInventory * t.feeCents;
      }
    }

    const pendingOrganizerApprovals = Array.from(this.organizers.values()).filter(o => o.verificationStatus === 'pending').length;
    const pendingEventApprovals = Array.from(this.events.values()).filter(e => e.status === 'pending_approval').length;

    return {
      grossMerchandiseValueCents,
      platformRevenueCents,
      totalTicketsSold,
      activeEventsCount,
      pendingEventApprovals,
      pendingOrganizerApprovals,
      registeredCustomersCount: this.profiles.size,
      registeredOrganizersCount: this.organizers.size,
      currency: 'USD',
    };
  }
}

export const dataStore = new MarketplaceDataStore();
