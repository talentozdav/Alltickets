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
} from '../types';

export const api = {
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
    if (!res.ok) {
      throw new Error('Event not found');
    }
    const data = await res.json();
    return data.event;
  },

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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to reserve tickets');
    }
    return data.reservation;
  },

  async releaseReservation(reservationId: string): Promise<void> {
    await fetch(`/api/reservations/${reservationId}`, { method: 'DELETE' });
  },

  async checkout(params: {
    reservationId: string;
    billingName: string;
    billingEmail: string;
    promoCode?: string;
    paymentIntentId?: string;
  }): Promise<{ order: Order; tickets: DigitalTicket[] }> {
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Checkout failed');
    }
    return { order: data.order, tickets: data.tickets };
  },

  async getTickets(userId?: string): Promise<DigitalTicket[]> {
    const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    const res = await fetch(`/api/tickets${query}`);
    const data = await res.json();
    return data.tickets || [];
  },

  async getTicket(ticketId: string): Promise<DigitalTicket> {
    const res = await fetch(`/api/tickets/${ticketId}`);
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Transfer failed');
    return data.ticket;
  },

  async requestRefund(ticketId: string, reason: string): Promise<string> {
    const res = await fetch(`/api/tickets/${ticketId}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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

  async getOrganizerStats(orgId?: string): Promise<OrganizerDashboardStats> {
    const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
    const res = await fetch(`/api/organizer/stats${query}`);
    const data = await res.json();
    return data.stats;
  },

  async getOrganizerEvents(orgId?: string): Promise<EventItem[]> {
    const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
    const res = await fetch(`/api/organizer/events${query}`);
    const data = await res.json();
    return data.events || [];
  },

  async createOrganizerEvent(payload: any): Promise<EventItem> {
    const res = await fetch('/api/organizer/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create event');
    return data.event;
  },

  async getOrganizerAttendees(orgId?: string): Promise<any[]> {
    const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
    const res = await fetch(`/api/organizer/attendees${query}`);
    const data = await res.json();
    return data.attendees || [];
  },

  async getAdminStats(): Promise<AdminStats> {
    const res = await fetch('/api/admin/stats');
    const data = await res.json();
    return data.stats;
  },

  async getAdminAuditLogs(): Promise<AuditLogEntry[]> {
    const res = await fetch('/api/admin/audit-logs');
    const data = await res.json();
    return data.logs || [];
  },

  async updateEventStatus(eventId: string, status: string, reason?: string): Promise<void> {
    const res = await fetch(`/api/admin/events/${eventId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, reason }),
    });
    if (!res.ok) throw new Error('Failed to update event status');
  },

  async verifyOrganizer(orgId: string, status: string, reason?: string): Promise<void> {
    const res = await fetch(`/api/admin/organizers/${orgId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, reason }),
    });
    if (!res.ok) throw new Error('Failed to update organizer verification');
  },
};
