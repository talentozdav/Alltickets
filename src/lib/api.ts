import {
  EventItem,
  EventCategory,
  Venue,
  ReservationHold,
  Order,
  DigitalTicket,
  CheckInVerificationResult,
  OrganizerDashboardStats,
  AdminStats,
  AuditLogEntry,
  Profile,
  UserRole,
} from '../types';

// In-memory token storage (never localStorage per securecoder guidelines)
let inMemoryToken: string | null = null;

export function setSessionToken(token: string | null) {
  inMemoryToken = token;
}

export function getSessionToken(): string | null {
  return inMemoryToken;
}

function authHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const merged: Record<string, string> = { ...headers };
  if (inMemoryToken) {
    merged['Authorization'] = `Bearer ${inMemoryToken}`;
  }
  return merged;
}

export const api = {
  // Session & Role Management
  getSessionToken,

  async switchRole(role: UserRole): Promise<{ profile: Profile; token: string }> {
    const res = await fetch('/api/auth/switch-role', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to switch role');
    setSessionToken(data.token);
    return data;
  },

  async claimAdmin(passcode?: string, newPassword?: string): Promise<{ profile: Profile; token: string }> {
    const res = await fetch('/api/auth/claim-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Admin verification failed');
    setSessionToken(data.token);
    return data;
  },

  async getAdminStatus(): Promise<{ isConfigured: boolean; isEnvSet: boolean }> {
    const res = await fetch('/api/auth/admin-status');
    return await res.json();
  },

  async getSystemStatus(): Promise<any> {
    const res = await fetch('/api/system/status');
    return await res.json();
  },

  // Public Catalog
  async getCategories(): Promise<EventCategory[]> {
    const res = await fetch('/api/categories');
    const data = await res.json();
    return data.categories || [];
  },

  async getVenues(): Promise<Venue[]> {
    const res = await fetch('/api/venues');
    const data = await res.json();
    return data.venues || [];
  },

  async getEvents(params: {
    category?: string;
    city?: string;
    country?: string;
    search?: string;
    featured?: boolean;
    isSeated?: boolean;
    sort?: string;
  } = {}): Promise<EventItem[]> {
    const query = new URLSearchParams();
    if (params.category && params.category !== 'all') query.set('category', params.category);
    if (params.city && params.city !== 'all') query.set('city', params.city);
    if (params.country && params.country !== 'all') query.set('country', params.country);
    if (params.search) query.set('search', params.search);
    if (params.featured) query.set('featured', 'true');
    if (params.isSeated) query.set('isSeated', 'true');
    if (params.sort) query.set('sort', params.sort);

    const res = await fetch(`/api/events?${query.toString()}`);
    const data = await res.json();
    return data.events || [];
  },

  async getEvent(slug: string): Promise<EventItem> {
    const res = await fetch(`/api/events/${encodeURIComponent(slug)}`);
    if (!res.ok) throw new Error('Event not found');
    const data = await res.json();
    return data.event;
  },

  // Concurrency-Safe Reservations
  async createReservation(params: {
    userId?: string;
    eventId: string;
    items: {
      ticketTypeId: string;
      seatId?: string;
      quantity: number;
    }[];
  }): Promise<ReservationHold> {
    const res = await fetch('/api/reservations', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to reserve tickets');
    return data.reservation;
  },

  async releaseReservation(reservationId: string): Promise<void> {
    await fetch(`/api/reservations/${reservationId}`, { method: 'DELETE' });
  },

  async getBitcoinConfig(): Promise<any> { const res = await fetch('/api/bitcoin/config'); const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Bitcoin unavailable'); return data; },
  async getBitcoinQuote(reservationId: string): Promise<any> { const res = await fetch(`/api/bitcoin/quote?reservationId=${encodeURIComponent(reservationId)}`, { headers: authHeaders() }); const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Bitcoin quote unavailable'); return data; },

  async submitBitcoinPayment(params: { reservationId: string; billingName: string; billingEmail: string; transactionId: string; quotedBtcAmount: number; quotedAt: string }): Promise<any> {
    const res = await fetch('/api/bitcoin/submit', { method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(params) });
    const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Bitcoin submission failed'); return data;
  },

  async createPaymentRequest(params: {
    reservationId: string;
    billingName: string;
    billingEmail: string;
    paymentMethod: 'cash_app' | 'paypal' | 'zelle' | 'venmo' | 'chime' | 'apple_pay';
  }): Promise<any> {
    const res = await fetch('/api/payment-requests', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not request payment instructions');
    return data;
  },

  async getPaymentRequest(id: string, billingEmail: string): Promise<any> {
    const query = new URLSearchParams({ email: billingEmail });
    const res = await fetch(`/api/payment-requests/${encodeURIComponent(id)}?${query.toString()}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not refresh payment request');
    return data;
  },

  async submitPaymentProof(id: string, billingEmail: string, reference: string): Promise<any> {
    const res = await fetch(`/api/payment-requests/${encodeURIComponent(id)}/proof`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ billingEmail, reference }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not submit payment reference');
    return data;
  },

  // Stripe Payment Intent Creation
  async createPaymentIntent(params: {
    reservationId: string;
    billingEmail: string;
    promoCode?: string;
  }): Promise<{ clientSecret: string; paymentIntentId: string; amountCents: number; currency: string; isLive: boolean }> {
    const res = await fetch('/api/checkout/create-intent', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to initialize payment');
    return data;
  },

  // Checkout Finalization
  async checkout(params: {
    reservationId: string;
    billingName: string;
    billingEmail: string;
    promoCode?: string;
    paymentIntentId?: string;
  }): Promise<{ order: Order; tickets: DigitalTicket[] }> {
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Checkout failed');
    return { order: data.order, tickets: data.tickets };
  },

  // Tickets & Wallet
  async getTickets(userId?: string): Promise<DigitalTicket[]> {
    const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    const res = await fetch(`/api/tickets${query}`, {
      headers: authHeaders(),
    });
    if (res.status === 401 || res.status === 403) return [];
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to load tickets');
    return data.tickets || [];
  },

  async getTicket(ticketId: string): Promise<DigitalTicket> {
    const res = await fetch(`/api/tickets/${ticketId}`, {
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Ticket not found');
    return data.ticket;
  },

  async verifyTicket(params: {
    qrToken: string;
    eventId?: string;
    staffId?: string;
    staffName?: string;
  }): Promise<CheckInVerificationResult> {
    const res = await fetch('/api/tickets/verify', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return await res.json();
  },

  async transferTicket(params: {
    ticketId: string;
    fromUserId?: string;
    toEmail: string;
    toName: string;
  }): Promise<DigitalTicket> {
    const res = await fetch(`/api/tickets/${params.ticketId}/transfer`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Transfer failed');
    return data.ticket;
  },

  async requestRefund(ticketId: string, reason: string): Promise<string> {
    const res = await fetch(`/api/tickets/${ticketId}/refund`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Refund request failed');
    return data.message;
  },

  async verifyPromoCode(code: string): Promise<{ code: string; discountPercentage: number; minSubtotalCents?: number }> {
    const res = await fetch(`/api/promo/verify?code=${encodeURIComponent(code)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Invalid promo code');
    return data.promo;
  },

  // Organizer Endpoints
  async getOrganizerStats(orgId?: string): Promise<OrganizerDashboardStats> {
    const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
    const res = await fetch(`/api/organizer/stats${query}`, {
      headers: authHeaders(),
    });
    const data = await res.json();
    return data.stats;
  },

  async getOrganizerEvents(orgId?: string): Promise<EventItem[]> {
    const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
    const res = await fetch(`/api/organizer/events${query}`, {
      headers: authHeaders(),
    });
    const data = await res.json();
    return data.events || [];
  },

  async createOrganizerEvent(payload: any): Promise<EventItem> {
    const res = await fetch('/api/organizer/events', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create event');
    return data.event;
  },

  async getOrganizerAttendees(orgId?: string): Promise<any[]> {
    const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
    const res = await fetch(`/api/organizer/attendees${query}`, {
      headers: authHeaders(),
    });
    const data = await res.json();
    return data.attendees || [];
  },

  async connectStripeOrganizer(payload: any): Promise<{ url?: string; accountId?: string }> {
    const res = await fetch('/api/organizer/stripe-connect', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return await res.json();
  },

  // SuperAdmin Endpoints
  async getAdminStats(): Promise<AdminStats> {
    const res = await fetch('/api/admin/stats', {
      headers: authHeaders(),
    });
    const data = await res.json();
    return data.stats;
  },

  async getAdminAuditLogs(): Promise<AuditLogEntry[]> {
    const res = await fetch('/api/admin/audit-logs', {
      headers: authHeaders(),
    });
    const data = await res.json();
    return data.logs || [];
  },

  async updateEventStatus(eventId: string, status: string, reason?: string): Promise<void> {
    const res = await fetch(`/api/admin/events/${eventId}/status`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status, reason }),
    });
    if (!res.ok) throw new Error('Failed to update event status');
  },

  async verifyOrganizer(orgId: string, status: string, reason?: string): Promise<void> {
    const res = await fetch(`/api/admin/organizers/${orgId}/verify`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status, reason }),
    });
    if (!res.ok) throw new Error('Failed to update organizer verification');
  },

  // GDPR Rights
  async exportUserData(): Promise<void> {
    const res = await fetch('/api/user/export-data', {
      headers: authHeaders(),
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `alltickets-gdpr-export-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  },

  async deleteAccount(): Promise<void> {
    const res = await fetch('/api/user/delete-account', {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Failed to delete account');
  },
};
