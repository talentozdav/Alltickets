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
  VipExperienceItem,
  VipRequestRecord,
  VipRequestStatus,
  PaymentMethodConfig,
  PaymentMethodId,
  Organizer,
  RefundRecord,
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
  getSessionToken,
  setSessionToken,

  // Auth & Accounts
  async register(payload: {
    email: string;
    password: string;
    fullName: string;
    role?: 'customer' | 'organizer';
    country?: string;
    preferredCurrency?: string;
  }): Promise<{ profile: Profile; token: string }> {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Registration failed');
    setSessionToken(data.token);
    return data;
  },

  async login(email: string, password: string): Promise<{ profile: Profile; token: string }> {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Login failed');
    setSessionToken(data.token);
    return data;
  },

  async forgotPassword(email: string): Promise<{ success: boolean; emailConfigured: boolean; message: string }> {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Password reset request failed');
    return data;
  },

  async resetPassword(token: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Password reset failed');
    return data;
  },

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

  // Public Catalog & VIP Approval Certificates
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

  async getVipExperiences(): Promise<VipExperienceItem[]> {
    const res = await fetch('/api/vip-experiences');
    const data = await res.json();
    return data.experiences || [];
  },

  async createVipRequest(payload: {
    vipExperienceId: string;
    applicantName: string;
    applicantEmail: string;
    preferredCity?: string;
    preferredDates?: string;
    packageNotes?: string;
    paymentMethod?: PaymentMethodId;
  }): Promise<{ request: VipRequestRecord; message: string }> {
    const res = await fetch('/api/vip-requests', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not submit VIP Approval Certificate request');
    return data;
  },

  async lookupVipRequests(email?: string, id?: string): Promise<VipRequestRecord[]> {
    const query = new URLSearchParams();
    if (email) query.set('email', email);
    if (id) query.set('id', id);
    const res = await fetch(`/api/vip-requests/lookup?${query.toString()}`, { headers: authHeaders() });
    if (!res.ok) return [];
    const data = await res.json();
    return data.requests || [];
  },

  async lookupOrders(email?: string, reference?: string): Promise<{
    orders: Order[];
    tickets: DigitalTicket[];
    paymentRequests: any[];
    bitcoinSubmissions: any[];
    vipRequests: VipRequestRecord[];
  }> {
    const query = new URLSearchParams();
    if (email) query.set('email', email);
    if (reference) query.set('reference', reference);
    const res = await fetch(`/api/orders/lookup?${query.toString()}`, { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Order lookup failed');
    return data;
  },

  // Reservations & Payments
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

  async applyPromoToReservation(reservationId: string, code: string): Promise<ReservationHold> {
    const res = await fetch(`/api/reservations/${encodeURIComponent(reservationId)}/promo`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ code }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Promo code invalid');
    return data.reservation;
  },

  async releaseReservation(reservationId: string): Promise<void> {
    await fetch(`/api/reservations/${reservationId}`, { method: 'DELETE' });
  },

  async getPublicPaymentMethods(): Promise<any[]> {
    const res = await fetch('/api/payment-methods/public');
    const data = await res.json();
    return data.methods || [];
  },

  async getBitcoinConfig(): Promise<any> {
    const res = await fetch('/api/bitcoin/config');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Bitcoin unavailable');
    return data;
  },

  async getBitcoinQuote(reservationId: string): Promise<any> {
    const res = await fetch(`/api/bitcoin/quote?reservationId=${encodeURIComponent(reservationId)}`, {
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Bitcoin quote unavailable');
    return data;
  },

  async submitBitcoinPayment(params: {
    reservationId: string;
    billingName: string;
    billingEmail: string;
    transactionId: string;
    quotedBtcAmount: number;
    quotedAt: string;
  }): Promise<any> {
    const res = await fetch('/api/bitcoin/submit', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Bitcoin submission failed');
    return data;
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
    const res = await fetch(`/api/payment-requests/${encodeURIComponent(id)}?${query.toString()}`, {
      headers: authHeaders(),
    });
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
    const res = await fetch(`/api/organizer/stats${query}`, { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to load organizer stats');
    return data.stats;
  },

  async getOrganizerEvents(orgId?: string): Promise<EventItem[]> {
    const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
    const res = await fetch(`/api/organizer/events${query}`, { headers: authHeaders() });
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

  async updateOrganizerEvent(eventId: string, payload: any): Promise<EventItem> {
    const res = await fetch(`/api/organizer/events/${encodeURIComponent(eventId)}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update event');
    return data.event;
  },

  async getOrganizerAttendees(orgId?: string): Promise<any[]> {
    const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
    const res = await fetch(`/api/organizer/attendees${query}`, { headers: authHeaders() });
    const data = await res.json();
    return data.attendees || [];
  },

  async getOrganizerOrders(orgId?: string): Promise<Order[]> {
    const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
    const res = await fetch(`/api/organizer/orders${query}`, { headers: authHeaders() });
    const data = await res.json();
    return data.orders || [];
  },

  // SuperAdmin Endpoints
  async getAdminStats(): Promise<AdminStats> {
    const res = await fetch('/api/admin/stats', { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unauthorized');
    return data.stats;
  },

  async getAdminAuditLogs(): Promise<AuditLogEntry[]> {
    const res = await fetch('/api/admin/audit-logs', { headers: authHeaders() });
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

  async updatePlatformFees(percentage: number, fixedCents: number): Promise<{ platformFeePercentage: number; platformFixedFeeCents: number }> {
    const res = await fetch('/api/admin/platform-fees', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ percentage, fixedCents }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update fees');
    return data;
  },

  async getAdminPaymentMethods(): Promise<{ methods: PaymentMethodConfig[]; stripeConfigured: boolean }> {
    const res = await fetch('/api/admin/payment-methods', { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to load payment configurations');
    return data;
  },

  async updateAdminPaymentMethod(method: PaymentMethodId, payload: Partial<PaymentMethodConfig>): Promise<PaymentMethodConfig> {
    const res = await fetch(`/api/admin/payment-methods/${method}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update payment method');
    return data.method;
  },

  async getAdminManualPayments(): Promise<any[]> {
    const res = await fetch('/api/admin/payment-requests', { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to load payment requests');
    return data.requests || [];
  },

  async issueManualPaymentInstructions(id: string, instructions: string): Promise<any> {
    const res = await fetch(`/api/admin/payment-requests/${id}/instructions`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ instructions }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to issue instructions');
    return data.request;
  },

  async reviewManualPayment(id: string, decision: 'approve' | 'reject', note?: string): Promise<any> {
    const res = await fetch(`/api/admin/payment-requests/${id}/review`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ decision, note }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Payment review failed');
    return data;
  },

  async getAdminBitcoinPayments(): Promise<any[]> {
    const res = await fetch('/api/admin/bitcoin-payments', { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to load Bitcoin submissions');
    return data.payments || [];
  },

  async verifyBitcoinChain(id: string): Promise<{ payment: any; chainCheck: any }> {
    const res = await fetch(`/api/admin/bitcoin-payments/${id}/verify-chain`, {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Blockchain check failed');
    return data;
  },

  async reviewBitcoinPayment(id: string, decision: 'approved' | 'rejected', reason?: string): Promise<any> {
    const res = await fetch(`/api/admin/bitcoin-payments/${id}/review`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ decision, reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Bitcoin review failed');
    return data;
  },

  async getAdminVipRequests(): Promise<VipRequestRecord[]> {
    const res = await fetch('/api/admin/vip-requests', { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to load VIP requests');
    return data.requests || [];
  },

  async updateAdminVipExperience(id: string, payload: { basePriceCents?: number; status?: string; description?: string; termsNote?: string }): Promise<VipExperienceItem> {
    const res = await fetch(`/api/admin/vip-experiences/${id}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update VIP listing');
    return data.experience;
  },

  async reviewAdminVipRequest(id: string, status: VipRequestStatus, adminNote?: string): Promise<VipRequestRecord> {
    const res = await fetch(`/api/admin/vip-requests/${id}/review`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status, adminNote }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update VIP request');
    return data.request;
  },

  async getAdminOrders(): Promise<Order[]> {
    const res = await fetch('/api/admin/orders', { headers: authHeaders() });
    const data = await res.json();
    return data.orders || [];
  },

  async getAdminOrganizers(): Promise<Organizer[]> {
    const res = await fetch('/api/admin/organizers', { headers: authHeaders() });
    const data = await res.json();
    return data.organizers || [];
  },

  async getAdminCustomers(): Promise<Profile[]> {
    const res = await fetch('/api/admin/customers', { headers: authHeaders() });
    const data = await res.json();
    return data.customers || [];
  },

  async getAdminRefunds(): Promise<RefundRecord[]> {
    const res = await fetch('/api/admin/refunds', { headers: authHeaders() });
    const data = await res.json();
    return data.refunds || [];
  },

  async adminRefundTicket(ticketId: string, reason: string): Promise<string> {
    const res = await fetch(`/api/admin/refunds/${ticketId}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Refund failed');
    return data.message;
  },

  async getAdminDiscoveryQueue(): Promise<any[]> {
    const res = await fetch('/api/admin/discovery', { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to load discovery queue');
    return data.events || [];
  },

  async reviewAdminDiscovery(id: string, decision: 'published' | 'rejected'): Promise<void> {
    const res = await fetch(`/api/admin/discovery/${id}/review`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ decision }),
    });
    if (!res.ok) throw new Error('Discovery review failed');
  },

  // GDPR Rights
  async exportUserData(): Promise<void> {
    const res = await fetch('/api/user/export-data', {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Sign in to export your personal data archive.');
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
