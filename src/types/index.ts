export type UserRole = 'customer' | 'organizer' | 'staff' | 'admin';
export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type EventStatus = 'draft' | 'pending_approval' | 'published' | 'suspended' | 'cancelled' | 'completed';
export type TicketStatus = 'valid' | 'checked_in' | 'transferred' | 'refunded' | 'cancelled';
export type OrderStatus = 'pending' | 'paid' | 'refunded' | 'partially_refunded' | 'failed';
export type CurrencyCode = 'USD' | 'EUR' | 'GBP';

export interface Profile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  avatarUrl?: string;
  phone?: string;
  country: string;
  preferredCurrency: CurrencyCode;
  createdAt: string;
}

export interface Organizer {
  id: string;
  profileId: string;
  businessName: string;
  businessEmail: string;
  organizationType: 'individual' | 'company' | 'non_profit';
  country: string;
  businessAddress: string;
  taxId?: string;
  verificationStatus: VerificationStatus;
  stripeAccountId?: string;
  commissionRatePercentage: number;
  createdAt: string;
}

export interface EventCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  iconName: string;
}

export interface Venue {
  id: string;
  name: string;
  slug: string;
  address: string;
  city: string;
  country: string;
  postalCode?: string;
  timezone: string;
  capacity: number;
  latitude?: number;
  longitude?: number;
}

export interface TicketType {
  id: string;
  eventId: string;
  name: string;
  description?: string;
  priceCents: number; // in minor units (e.g. 8500 = $85.00)
  feeCents: number;
  totalInventory: number;
  reservedInventory: number;
  soldInventory: number;
  maxPerOrder: number;
  salesStartTime?: string;
  salesEndTime?: string;
}

export interface Seat {
  id: string;
  seatMapId: string;
  rowLabel: string;
  seatNumber: number;
  tier: 'standard' | 'premium' | 'vip_recliner' | 'wheelchair';
  priceCents: number;
  status: 'available' | 'reserved' | 'sold';
}

export interface SeatMap {
  id: string;
  venueId: string;
  name: string;
  auditoriumName: string;
  rows: string[];
  cols: number;
  seats: Seat[];
}

export interface EventItem {
  id: string;
  organizerId: string;
  organizerName: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  venueId: string;
  venue: Venue;
  title: string;
  slug: string;
  shortDescription: string;
  description: string;
  performer?: string;
  imageUrl: string;
  status: EventStatus;
  startTime: string;
  endTime: string;
  doorsOpenTime?: string;
  ageRestriction: string;
  currency: CurrencyCode;
  isSeated: boolean;
  policies?: string;
  featured?: boolean;
  ticketTypes: TicketType[];
  seatMap?: SeatMap;
  startingPriceCents: number;
  tags?: string[];
}

export interface ReservationHold {
  id: string;
  userId: string;
  eventId: string;
  expiresAt: string; // ISO String, 10 min window
  items: {
    ticketTypeId: string;
    ticketTypeName: string;
    seatId?: string;
    seatInfo?: string;
    quantity: number;
    unitPriceCents: number;
    feeCents: number;
  }[];
  subtotalCents: number;
  serviceFeeCents: number;
  totalCents: number;
  currency: CurrencyCode;
}

export interface OrderItem {
  id: string;
  orderId: string;
  ticketTypeId: string;
  ticketTypeName: string;
  quantity: number;
  unitPriceCents: number;
  unitFeeCents: number;
  seatInfo?: string;
}

export interface Order {
  id: string;
  userId: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  venueName: string;
  city: string;
  country: string;
  orderNumber: string;
  status: OrderStatus;
  currency: CurrencyCode;
  subtotalCents: number;
  serviceFeeCents: number;
  discountCents: number;
  totalCents: number;
  billingEmail: string;
  billingName: string;
  createdAt: string;
  items: OrderItem[];
  ticketIds: string[];
}

export interface DigitalTicket {
  id: string;
  orderId: string;
  orderNumber: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  doorsOpenTime?: string;
  venueName: string;
  venueAddress: string;
  city: string;
  country: string;
  ticketTypeId: string;
  ticketTypeName: string;
  userId: string;
  ticketNumber: string;
  qrToken: string; // HMAC token verified server-side
  qrDataUrl?: string; // Rendered QR code
  status: TicketStatus;
  holderName: string;
  holderEmail: string;
  seatInfo?: string;
  priceCents: number;
  currency: CurrencyCode;
  entryInstructions: string;
  checkedInAt?: string;
  createdAt: string;
}

export interface CheckInVerificationResult {
  valid: boolean;
  status: TicketStatus | 'wrong_event' | 'invalid_token' | 'already_checked_in';
  message: string;
  ticket?: DigitalTicket;
  checkedInAt?: string;
  previouslyCheckedInAt?: string;
}

export interface OrganizerDashboardStats {
  totalRevenueCents: number;
  netEarningsCents: number;
  platformFeesCents: number;
  ticketsSold: number;
  ticketsRemaining: number;
  activeEventsCount: number;
  pendingPayoutsCents: number;
  completedPayoutsCents: number;
  recentSales: {
    date: string;
    revenueCents: number;
    ticketsSold: number;
  }[];
}

export interface AdminStats {
  grossMerchandiseValueCents: number;
  platformRevenueCents: number;
  totalTicketsSold: number;
  activeEventsCount: number;
  pendingEventApprovals: number;
  pendingOrganizerApprovals: number;
  registeredCustomersCount: number;
  registeredOrganizersCount: number;
  currency: CurrencyCode;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId?: string;
  userEmail?: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}

export interface PromoCode {
  code: string;
  discountPercentage: number;
  discountCents?: number;
  minSubtotalCents?: number;
  validUntil: string;
  active: boolean;
}
