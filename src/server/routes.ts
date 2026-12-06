import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { dataStore } from './dataStore.js';
import {
  authenticateRequest,
  requireAuth,
  requireRole,
  rateLimiter,
  hashPassword,
  verifyPassword,
  createSessionToken,
  isMasterAdminConfigured,
  getAdminPasscodeConfigured,
  claimFirstRunAdmin,
  verifyAdminPasscode,
  SessionPayload,
} from './security.js';
import {
  isValidEmail,
  sanitizeText,
  isValidUUID,
  isValidPositiveInteger,
} from './validation.js';
import {
  createStripePaymentIntent,
  verifyStripeWebhookEvent,
  hasProcessedWebhookEvent,
  markWebhookEventProcessed,
  createOrganizerConnectLink,
  isStripeConfigured,
  isStripeWebhookConfigured,
} from './stripeService.js';
import { testSupabaseConnection, isSupabaseConfigured, supabase } from './db.js';
import { Profile, UserRole } from '../types';

export const apiRouter = Router();

// Apply session authentication to all API requests
apiRouter.use(authenticateRequest);
// Keep client diagnostics available even if marketplace data initialization fails.
// Browser-side diagnostics: store only bounded error text; never accept or log cookies,
// authorization headers, request bodies, or full page URLs.
apiRouter.post('/client-errors', rateLimiter(20, 60000), (req: Request, res: Response) => {
  const body = req.body || {};
  const kind = sanitizeText(typeof body.kind === 'string' ? body.kind : 'unknown', 40);
  const message = sanitizeText(typeof body.message === 'string' ? body.message : 'Unknown client error', 500);
  const stack = sanitizeText(typeof body.stack === 'string' ? body.stack : '', 1800);
  console.error('[AllTickets client error]', { kind, message, stack, receivedAt: new Date().toISOString() });
  return res.status(202).json({ received: true });
});

apiRouter.use(async (_req: Request, res: Response, next) => {
  try {
    await dataStore.ready;
    next();
  } catch (error) {
    console.error('Marketplace data initialization failed:', error);
    res.status(503).json({ error: 'Marketplace data is temporarily unavailable. Please retry shortly.' });
  }
});

// ==========================================
// 1. PUBLIC CATALOG & DISCOVERY
// ==========================================

apiRouter.get('/categories', (_req: Request, res: Response) => {
  res.json({ categories: Array.from(dataStore.categories.values()) });
});

apiRouter.get('/venues', (_req: Request, res: Response) => {
  res.json({ venues: Array.from(dataStore.venues.values()) });
});

apiRouter.get('/events', (req: Request, res: Response) => {
  const { category, city, country, search, featured, isSeated, sort } = req.query;

  let list = Array.from(dataStore.events.values()).filter(e =>
    e.status === 'published' &&
    !e.id.startsWith('evt-concurrency-') &&
    Boolean(e.venue && typeof e.venue.city === 'string' && typeof e.venue.country === 'string') &&
    typeof e.categorySlug === 'string' && typeof e.title === 'string' && typeof e.startTime === 'string'
  );

  if (category && typeof category === 'string' && category !== 'all') {
    list = list.filter(e => e.categorySlug.toLowerCase() === category.toLowerCase());
  }

  if (city && typeof city === 'string' && city !== 'all') {
    list = list.filter(e => e.venue.city.toLowerCase() === city.toLowerCase());
  }

  if (country && typeof country === 'string' && country !== 'all') {
    list = list.filter(e => e.venue.country.toLowerCase().includes(country.toLowerCase()));
  }

  if (featured === 'true') {
    list = list.filter(e => e.featured);
  }

  if (isSeated === 'true') {
    list = list.filter(e => e.isSeated);
  }

  if (search && typeof search === 'string' && search.trim()) {
    const q = sanitizeText(search.toLowerCase());
    list = list.filter(
      e =>
        e.title.toLowerCase().includes(q) ||
        (e.performer && e.performer.toLowerCase().includes(q)) ||
        e.venue.name.toLowerCase().includes(q) ||
        e.venue.city.toLowerCase().includes(q) ||
        e.categoryName.toLowerCase().includes(q)
    );
  }

  if (sort === 'date_asc') {
    list.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  } else if (sort === 'price_low') {
    list.sort((a, b) => a.startingPriceCents - b.startingPriceCents);
  } else if (sort === 'price_high') {
    list.sort((a, b) => b.startingPriceCents - a.startingPriceCents);
  } else {
    list.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
  }

  res.json({ events: list, total: list.length });
});

apiRouter.get('/events/:slug', (req: Request, res: Response) => {
  const slug = req.params.slug;
  const event = Array.from(dataStore.events.values()).find(
    e => e.slug === slug || e.id === slug
  );

  if (!event) {
    return res.status(404).json({ error: 'Event not found' });
  }

  res.json({ event });
});

// Promo code verification
apiRouter.get('/promo/verify', rateLimiter(20, 60000), (req: Request, res: Response) => {
  const code = (req.query.code as string || '').toUpperCase().trim();
  const promo = dataStore.promoCodes.get(code);

  if (!promo || !promo.active || new Date(promo.validUntil).getTime() < Date.now()) {
    return res.status(404).json({ valid: false, message: 'Invalid or expired promotional code' });
  }

  res.json({
    valid: true,
    promo: {
      code: promo.code,
      discountPercentage: promo.discountPercentage,
      minSubtotalCents: promo.minSubtotalCents,
    },
  });
});

// ==========================================
// 2. AUTHENTICATION & ADMIN CLAIM FLOWS
// ==========================================

apiRouter.post('/auth/register', rateLimiter(10, 60000), async (req: Request, res: Response) => {
  const { email, password, fullName, role, country, preferredCurrency } = req.body;

  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Valid email address is required.' });
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }
  if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
    return res.status(400).json({ error: 'Full name is required.' });
  }

  const existing = dataStore.getUserByEmail(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  // Self-registration grants customer or organizer role, never admin
  const assignedRole: UserRole = role === 'organizer' ? 'organizer' : 'customer';
  const passwordHash = await hashPassword(password);
  const userId = `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  const profile: Profile = {
    id: userId,
    email: email.toLowerCase().trim(),
    fullName: sanitizeText(fullName, 100),
    role: assignedRole,
    country: country || 'US',
    preferredCurrency: preferredCurrency || 'USD',
    createdAt: new Date().toISOString(),
  };

  dataStore.registerUser(profile, passwordHash);

  const token = createSessionToken({
    id: profile.id,
    email: profile.email,
    role: profile.role,
    fullName: profile.fullName,
  });

  res.status(201).json({ profile, token });
});

apiRouter.post('/auth/login', rateLimiter(15, 60000), async (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!isValidEmail(email) || !password) {
    return res.status(400).json({ error: 'Email and password required.' });
  }

  const user = dataStore.getUserByEmail(email);
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const savedHash = dataStore.getPasswordHash(email);
  if (!savedHash) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const isValid = await verifyPassword(password, savedHash);
  if (!isValid) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const token = createSessionToken({
    id: user.id,
    email: user.email,
    role: user.role,
    fullName: user.fullName,
  });

  res.json({ profile: user, token });
});

apiRouter.get('/auth/me', (req: Request, res: Response) => {
  const session = (req as any).user as SessionPayload | null;
  if (!session) {
    // Return null profile for unauthenticated preview guests
    return res.json({ profile: null, role: 'customer' });
  }

  const profile = dataStore.getUserById(session.userId) || {
    id: session.userId,
    email: session.email,
    fullName: session.fullName,
    role: session.role,
    country: 'US',
    preferredCurrency: 'USD',
    createdAt: new Date().toISOString(),
  };

  res.json({ profile, role: session.role });
});

// Admin Setup & Passcode Claim Verification
apiRouter.get('/auth/admin-status', (_req: Request, res: Response) => {
  res.json({
    isConfigured: isMasterAdminConfigured(),
    isEnvSet: getAdminPasscodeConfigured(),
  });
});

apiRouter.post('/auth/claim-admin', rateLimiter(5, 60000), async (req: Request, res: Response) => {
  const { passcode, newPassword } = req.body;

  if (process.env.NODE_ENV === 'production' && !getAdminPasscodeConfigured()) {
    return res.status(503).json({ error: 'Administrator access is not configured. Set ADMIN_PASSCODE in the production environment before claiming an administrator session.' });
  }

  if (getAdminPasscodeConfigured()) {
    // Verify against configured process.env.ADMIN_PASSCODE
    const matches = await verifyAdminPasscode(passcode || '');
    if (!matches) {
      return res.status(401).json({ error: 'Incorrect administrator passcode.' });
    }
  } else if (!isMasterAdminConfigured()) {
    // First-run admin claim flow
    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({ error: 'Admin master password must be at least 8 characters long.' });
    }
    await claimFirstRunAdmin(newPassword);
  } else {
    // Already claimed via setup form
    const matches = await verifyAdminPasscode(passcode || '');
    if (!matches) {
      return res.status(401).json({ error: 'Incorrect administrator passcode.' });
    }
  }

  // Issue privileged Admin session
  const adminProfile: Profile = {
    id: 'usr-admin-master',
    email: 'admin@alltickets.store',
    fullName: 'Master Administrator',
    role: 'admin',
    country: 'US',
    preferredCurrency: 'USD',
    createdAt: new Date().toISOString(),
  };

  const token = createSessionToken({
    id: adminProfile.id,
    email: adminProfile.email,
    role: 'admin',
    fullName: adminProfile.fullName,
  });

  res.json({ success: true, profile: adminProfile, token });
});

// Role switch session generator for preview evaluation
apiRouter.post('/auth/switch-role', (req: Request, res: Response) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).json({ error: 'Not found' });
  }
  const { role } = req.body;
  if (!['customer', 'organizer', 'staff'].includes(role)) {
    return res.status(400).json({ error: 'Invalid preview role' });
  }
  const profile: Profile = {
    id: `usr-${role}-preview`,
    email: `${role}@alltickets.store`,
    fullName: role === 'organizer' ? 'Vanguard Live Partner' : role === 'staff' ? 'Gate Lead Jenkins' : 'Alexander Wright',
    role: role as UserRole,
    country: 'US',
    preferredCurrency: 'USD',
    createdAt: new Date().toISOString(),
  };
  const token = createSessionToken({
    id: profile.id,
    email: profile.email,
    role: profile.role,
    fullName: profile.fullName,
  });
  res.json({ profile, token });
});

// ==========================================
// 3. CONCURRENCY-SAFE RESERVATIONS & CHECKOUT
// ==========================================

apiRouter.post('/reservations', rateLimiter(30, 60000), async (req: Request, res: Response) => {
  const { userId, eventId, items } = req.body;
  const user = (req as any).user as SessionPayload | null;

  if (!eventId || !items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Invalid reservation request payload' });
  }

  const result = await dataStore.createReservation({
    userId: user?.userId || userId || 'usr-customer-1',
    eventId,
    items,
  });

  if (!result.success) {
    return res.status(409).json({ error: result.error });
  }

  res.json({ reservation: result.reservation });
});

apiRouter.delete('/reservations/:id', (req: Request, res: Response) => {
  dataStore.releaseReservation(req.params.id, 'User dismissed reservation hold');
  res.json({ success: true });
});

// Manual payment request workflow. No ticket is issued until an administrator
// verifies the transfer and approves the request. Provider integrations are enabled
// separately once valid merchant credentials and receiving details are configured.
const ALLOWED_MANUAL_PAYMENT_METHODS = ['cash_app', 'paypal', 'zelle', 'venmo', 'chime', 'apple_pay'] as const;

apiRouter.post('/payment-requests', rateLimiter(8, 60000), async (req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Payment requests are temporarily unavailable.' });
  const { reservationId, billingName, billingEmail, paymentMethod } = req.body || {};
  if (!reservationId || typeof reservationId !== 'string' ||
      typeof billingName !== 'string' || billingName.trim().length < 2 ||
      !isValidEmail(billingEmail) ||
      !ALLOWED_MANUAL_PAYMENT_METHODS.includes(paymentMethod)) {
    return res.status(400).json({ error: 'Enter your name, a valid email, and select a payment method.' });
  }
  const user = (req as any).user as SessionPayload | null;
  const reservation = dataStore.reservations.get(reservationId);
  if (!reservation || (user && reservation.userId !== user.userId)) {
    return res.status(404).json({ error: 'Reservation not found. Please select your tickets again.' });
  }
  if (new Date(reservation.expiresAt).getTime() <= Date.now()) {
    dataStore.releaseReservation(reservationId, 'Expired before payment request');
    return res.status(409).json({ error: 'Your reservation expired. Please select tickets again.' });
  }
  try {
    const { data, error } = await supabase.from('payment_requests').insert({
      reservation_id: reservation.id,
      user_id: reservation.userId,
      billing_name: sanitizeText(billingName, 100),
      billing_email: billingEmail.toLowerCase().trim(),
      payment_method: paymentMethod,
      amount_cents: reservation.totalCents,
      currency: reservation.currency,
      status: 'pending_instructions'
    }).select('id, reservation_id, payment_method, amount_cents, currency, status, submitted_at').single();
    if (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'A payment request already exists for this reservation.' });
      throw error;
    }
    reservation.expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    dataStore.saveToDisk();
    dataStore.recordAuditLog(reservation.userId, 'PAYMENT_REQUEST_CREATED', 'PaymentRequest', data.id, 'Customer requested manual payment instructions; funds not yet received.');
    dataStore.saveToDisk();
    return res.status(201).json({
      request: data,
      message: 'Your payment method request is recorded. Payment instructions are not configured yet. Do not send funds until official AllTickets instructions are provided. Tickets are issued only after payment verification.'
    });
  } catch (error: any) {
    console.error('Payment request creation failed:', error?.message || error);
    return res.status(503).json({ error: 'Could not save your payment request. Please try again.' });
  }
});

apiRouter.get('/payment-requests/:id', rateLimiter(30, 60000), async (req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Payment requests are temporarily unavailable.' });
  const email = String(req.query.email || '').toLowerCase().trim();
  if (!isValidEmail(email)) return res.status(400).json({ error: 'A valid checkout email is required.' });
  const { data: payment, error } = await supabase.from('payment_requests')
    .select('id, reservation_id, payment_method, amount_cents, currency, status, admin_note, customer_note, order_id, submitted_at, reviewed_at')
    .eq('id', req.params.id).eq('billing_email', email).maybeSingle();
  if (error || !payment) return res.status(404).json({ error: 'Payment request not found.' });
  const order = payment.order_id ? dataStore.orders.get(payment.order_id) || null : null;
  const tickets = order ? Array.from(dataStore.tickets.values()).filter(ticket => ticket.orderId === order.id) : [];
  return res.json({ request: payment, order, tickets });
});

apiRouter.post('/payment-requests/:id/proof', rateLimiter(5, 60000), async (req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Payment submissions are temporarily unavailable.' });
  const { billingEmail, reference } = req.body || {};
  if (!isValidEmail(billingEmail) || typeof reference !== 'string' || reference.trim().length < 4) {
    return res.status(400).json({ error: 'Enter the checkout email and a valid transfer reference.' });
  }
  const { data: request, error: lookupError } = await supabase.from('payment_requests').select('id, billing_email, status, reservation_id').eq('id', req.params.id).maybeSingle();
  if (lookupError || !request || request.billing_email !== billingEmail.toLowerCase().trim()) {
    return res.status(404).json({ error: 'Payment request not found.' });
  }
  if (request.status !== 'awaiting_payment') {
    return res.status(409).json({ error: 'Payment instructions have not been issued for this request yet.' });
  }
  const { data, error } = await supabase.from('payment_requests').update({
    status: 'payment_submitted',
    customer_note: sanitizeText(reference, 180)
  }).eq('id', request.id).eq('status', 'awaiting_payment')
    .select('id, status, submitted_at').single();
  if (error || !data) return res.status(409).json({ error: 'Could not submit the payment reference. Please retry.' });
  return res.json({ request: data, message: 'Payment reference submitted for manual verification. Tickets are not issued until approval.' });
});

// Admin-only payment request queue. The service-role key never reaches the browser.
apiRouter.get('/admin/payment-requests', requireRole(['admin']), async (_req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Payment database is unavailable.' });
  const { data, error } = await supabase.from('payment_requests').select('*').order('submitted_at', { ascending: false }).limit(100);
  if (error) return res.status(500).json({ error: 'Unable to load payment requests.' });
  return res.json({ requests: data || [] });
});

apiRouter.post('/admin/payment-requests/:id/instructions', requireRole(['admin']), async (req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Payment database is unavailable.' });
  const instructions = typeof req.body?.instructions === 'string' ? sanitizeText(req.body.instructions, 1000) : '';
  if (instructions.length < 10) return res.status(400).json({ error: 'Provide complete payment instructions.' });
  const { data, error } = await supabase.from('payment_requests').update({
    status: 'awaiting_payment',
    admin_note: instructions
  }).eq('id', req.params.id).eq('status', 'pending_instructions')
    .select('id, status, admin_note').maybeSingle();
  if (error || !data) return res.status(409).json({ error: 'Payment request is not awaiting instructions.' });
  return res.json({ request: data });
});

apiRouter.post('/admin/payment-requests/:id/review', requireRole(['admin']), async (req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Payment database is unavailable.' });
  const decision = req.body?.decision;
  if (!['approve', 'reject'].includes(decision)) return res.status(400).json({ error: 'Choose approve or reject.' });
  const { data: payment, error: lookupError } = await supabase.from('payment_requests').select('*').eq('id', req.params.id).maybeSingle();
  if (lookupError || !payment) return res.status(404).json({ error: 'Payment request not found.' });
  if (payment.status !== 'payment_submitted') return res.status(409).json({ error: 'Only submitted payment references can be reviewed.' });
  if (decision === 'reject') {
    const { data, error } = await supabase.from('payment_requests').update({
      status: 'rejected', admin_note: sanitizeText(req.body?.note || 'Payment could not be verified.', 500), reviewed_at: new Date().toISOString()
    }).eq('id', payment.id).eq('status', 'payment_submitted').select('id, status').single();
    if (error) return res.status(500).json({ error: 'Unable to reject payment request.' });
    return res.json({ request: data });
  }
  const reservation = dataStore.reservations.get(payment.reservation_id);
  if (!reservation || new Date(reservation.expiresAt).getTime() <= Date.now()) {
    return res.status(409).json({ error: 'The ticket reservation has expired. Do not approve this payment until inventory is re-reserved.' });
  }
  const result = await dataStore.confirmOrder({
    reservationId: payment.reservation_id,
    billingName: payment.billing_name,
    billingEmail: payment.billing_email
  });
  if (!result.success || !result.order) return res.status(409).json({ error: result.error || 'Order could not be finalized.' });
  const { data, error } = await supabase.from('payment_requests').update({
    status: 'approved', order_id: result.order.id, reviewed_at: new Date().toISOString()
  }).eq('id', payment.id).eq('status', 'payment_submitted').select('id, status, order_id').single();
  if (error) {
    console.error('Order issued but payment request status update failed:', error.message);
    return res.status(500).json({ error: 'Order was finalized, but payment review status needs administrator reconciliation.' });
  }
  return res.json({ request: data, order: result.order, tickets: result.tickets });
});

// Stripe card/wallet charging remains unavailable until a valid Stripe merchant key is configured.
apiRouter.post('/checkout/create-intent', (_req: Request, res: Response) => {
  if (!isStripeConfigured()) return res.status(503).json({ error: 'Card and Apple Pay processing is not configured yet. Select a manual payment request method instead.' });
  return res.status(501).json({ error: 'Card checkout setup requires merchant account verification before activation.' });
});
apiRouter.post('/checkout', (_req: Request, res: Response) => {
  return res.status(409).json({ error: 'Orders are created only after verified payment approval.' });
});

// ==========================================
// 4. STRIPE SIGNED WEBHOOK HANDLING
// ==========================================

apiRouter.post('/webhooks/stripe', async (req: Request, res: Response) => {
  const sig = req.headers['stripe-signature'] as string;
  const rawBody = (req as any).rawBody;

  if (!isStripeConfigured() || !isStripeWebhookConfigured()) {
    return res.status(200).json({ received: true, note: 'Stripe webhook not configured' });
  }

  if (!sig || !rawBody) {
    return res.status(400).json({ error: 'Missing webhook signature or raw body' });
  }

  let event: any;
  try {
    event = verifyStripeWebhookEvent(rawBody, sig);
    if (!event) throw new Error('Signature verification returned null');
  } catch (err: any) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Idempotency check to prevent duplicate ticket issuance on webhook retry
  if (hasProcessedWebhookEvent(event.id)) {
    return res.json({ received: true, note: 'Event already processed' });
  }
  markWebhookEventProcessed(event.id);

  try {
    switch (event.type) {
      case 'payment_intent.succeeded': {
        const paymentIntent = event.data.object;
        const reservationId = paymentIntent.metadata?.reservationId;
        const customerEmail = paymentIntent.receipt_email || paymentIntent.metadata?.customerEmail;

        if (reservationId) {
          await dataStore.confirmOrder({
            reservationId,
            billingName: 'Verified Cardholder',
            billingEmail: customerEmail || 'customer@alltickets.store',
            paymentIntentId: paymentIntent.id,
          });
        }
        break;
      }

      case 'payment_intent.payment_failed':
      case 'payment_intent.canceled': {
        const paymentIntent = event.data.object;
        const reservationId = paymentIntent.metadata?.reservationId;
        if (reservationId) {
          dataStore.releaseReservation(reservationId, `Payment intent failed: ${paymentIntent.last_payment_error?.message || 'Cancelled'}`);
        }
        break;
      }

      case 'charge.refunded': {
        const charge = event.data.object;
        dataStore.recordAuditLog(
          'system',
          'STRIPE_CHARGE_REFUNDED',
          'Charge',
          charge.id,
          `Stripe refund processed for payment ${charge.payment_intent}. Amount: ${charge.amount_refunded}`
        );
        break;
      }
    }

    res.json({ received: true });
  } catch (err: any) {
    console.error('Error handling Stripe webhook event:', err);
    res.status(500).json({ error: 'Internal processing error' });
  }
});

// ==========================================
// 5. DIGITAL TICKETS & GATE VERIFICATION
// ==========================================

apiRouter.get('/tickets', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload | null;
  const targetUserId = (req.query.userId as string) || user!.userId;

  // Authorization check: User can only list their own tickets unless staff/admin
  if (user!.role === 'customer' && user!.userId !== targetUserId) {
    return res.status(403).json({ error: 'Unauthorized ticket access' });
  }

  const list = Array.from(dataStore.tickets.values()).filter(t => t.userId === targetUserId);
  list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ tickets: list });
});

apiRouter.get('/tickets/:id', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload | null;
  const ticket = dataStore.tickets.get(req.params.id);
  if (!ticket) {
    return res.status(404).json({ error: 'Ticket not found' });
  }

  if (user!.role === 'customer' && user!.userId !== ticket.userId) {
    return res.status(403).json({ error: 'Access denied' });
  }

  res.json({ ticket });
});

// Staff ticket scan verification (Race-condition protected with mutex)
apiRouter.post('/tickets/verify', rateLimiter(60, 60000), requireRole(['staff', 'admin']), async (req: Request, res: Response) => {
  const { qrToken, eventId, staffId, staffName } = req.body;
  const user = (req as any).user as SessionPayload | null;

  if (!qrToken || typeof qrToken !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid QR code token' });
  }

  const result = await dataStore.verifyAndCheckInTicket({
    qrToken: sanitizeText(qrToken, 150),
    eventId: eventId ? sanitizeText(eventId, 50) : undefined,
    staffId: user?.userId || staffId || 'usr-staff-1',
    staffName: user?.fullName || staffName || 'Gate Agent',
  });

  res.json(result);
});

apiRouter.post('/tickets/:id/transfer', rateLimiter(10, 60000), requireAuth, async (req: Request, res: Response) => {
  const { fromUserId, toEmail, toName } = req.body;
  const user = (req as any).user as SessionPayload | null;

  if (!toEmail || !isValidEmail(toEmail)) {
    return res.status(400).json({ error: 'Valid recipient email required' });
  }
  if (!toName || typeof toName !== 'string' || toName.trim().length < 2) {
    return res.status(400).json({ error: 'Recipient name required' });
  }

  const effectiveUserId = user!.userId;

  const result = await dataStore.transferTicket({
    ticketId: req.params.id,
    fromUserId: effectiveUserId,
    toEmail: toEmail.toLowerCase().trim(),
    toName: sanitizeText(toName, 80),
  });

  if (!result.success) {
    return res.status(400).json({ error: result.error });
  }

  res.json(result);
});

apiRouter.post('/tickets/:id/refund', rateLimiter(10, 60000), requireAuth, async (req: Request, res: Response) => {
  const { userId, reason } = req.body;
  const user = (req as any).user as SessionPayload | null;
  const effectiveUserId = user!.userId;

  const result = await dataStore.requestRefund({
    ticketId: req.params.id,
    userId: effectiveUserId,
    reason: sanitizeText(reason || 'Customer requested refund via wallet', 200),
  });

  if (!result.success) {
    return res.status(400).json({ error: result.error });
  }

  res.json(result);
});

// ==========================================
// 6. ORGANIZER WORKSPACE & STRIPE CONNECT
// ==========================================

apiRouter.get('/organizer/stats', requireRole(['organizer', 'admin']), (req: Request, res: Response) => {
  const orgId = (req.query.orgId as string) || 'org-1';
  const stats = dataStore.getOrganizerStats(orgId);
  res.json({ stats });
});

apiRouter.get('/organizer/events', requireRole(['organizer', 'admin']), (req: Request, res: Response) => {
  const orgId = (req.query.orgId as string) || 'org-1';
  const list = Array.from(dataStore.events.values()).filter(e => e.organizerId === orgId);
  res.json({ events: list });
});

apiRouter.post('/organizer/events', requireRole(['organizer', 'admin']), (req: Request, res: Response) => {
  const {
    title,
    categoryId,
    venueId,
    shortDescription,
    description,
    performer,
    startTime,
    endTime,
    ageRestriction,
    currency,
    ticketTypes,
    policies,
  } = req.body;

  if (!title || !categoryId || !venueId || !startTime || !ticketTypes || !Array.isArray(ticketTypes)) {
    return res.status(400).json({ error: 'Missing required event fields' });
  }

  const category = dataStore.categories.get(categoryId);
  const venue = dataStore.venues.get(venueId);

  if (!category || !venue) {
    return res.status(400).json({ error: 'Invalid category or venue ID' });
  }

  const eventId = `evt-${Date.now()}`;
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const startingPriceCents = Math.min(...ticketTypes.map((t: any) => t.priceCents || 5000));

  const newEvent: any = {
    id: eventId,
    organizerId: 'org-1',
    organizerName: 'Vanguard Live Global',
    categoryId,
    categorySlug: category.slug,
    categoryName: category.name,
    venueId,
    venue,
    title: sanitizeText(title, 150),
    slug: `${slug}-${Math.random().toString(36).substring(2, 5)}`,
    shortDescription: sanitizeText(shortDescription || 'Newly created live entertainment experience on AllTickets.', 200),
    description: sanitizeText(description || 'Experience this newly scheduled performance.', 2000),
    performer: sanitizeText(performer || 'Featured Artist', 100),
    imageUrl: '/src/assets/images/hero_stadium_concert_1796004031787.jpg',
    status: 'pending_approval',
    startTime,
    endTime: endTime || startTime,
    doorsOpenTime: startTime,
    ageRestriction: sanitizeText(ageRestriction || 'All Ages', 50),
    currency: currency || 'USD',
    isSeated: false,
    featured: false,
    policies: sanitizeText(policies || 'Standard admission policies apply.', 1000),
    startingPriceCents,
    tags: ['New Listing', 'Pending Review'],
    ticketTypes: ticketTypes.map((t: any, idx: number) => ({
      id: `tkt-custom-${eventId}-${idx}`,
      eventId,
      name: sanitizeText(t.name, 60),
      description: sanitizeText(t.description || 'Standard admission tier', 150),
      priceCents: Math.max(0, parseInt(t.priceCents, 10) || 5000),
      feeCents: Math.round((parseInt(t.priceCents, 10) || 5000) * 0.05 + 150),
      totalInventory: Math.max(1, parseInt(t.totalInventory, 10) || 500),
      reservedInventory: 0,
      soldInventory: 0,
      maxPerOrder: 6,
    })),
  };

  dataStore.events.set(newEvent.id, newEvent);
  dataStore.saveToDisk();

  dataStore.recordAuditLog(
    'usr-org-1',
    'EVENT_SUBMITTED',
    'Event',
    newEvent.id,
    `New event "${newEvent.title}" submitted by organizer for administrative moderation.`
  );

  res.status(201).json({ event: newEvent });
});

apiRouter.get('/organizer/attendees', requireRole(['organizer', 'admin']), (req: Request, res: Response) => {
  const orgId = (req.query.orgId as string) || 'org-1';
  const orgEvents = Array.from(dataStore.events.values()).filter(e => e.organizerId === orgId);
  const eventIds = new Set(orgEvents.map(e => e.id));

  const attendees = Array.from(dataStore.tickets.values())
    .filter(t => eventIds.has(t.eventId))
    .map(t => ({
      ticketId: t.id,
      ticketNumber: t.ticketNumber,
      eventTitle: t.eventTitle,
      tier: t.ticketTypeName,
      holderName: t.holderName,
      holderEmail: t.holderEmail,
      seatInfo: t.seatInfo,
      status: t.status,
      checkedInAt: t.checkedInAt,
      issuedAt: t.createdAt,
    }));

  res.json({ attendees });
});

apiRouter.post('/organizer/stripe-connect', requireRole(['organizer', 'admin']), async (req: Request, res: Response) => {
  const { organizerId, businessEmail, businessName, country } = req.body;

  const result = await createOrganizerConnectLink({
    organizerId: organizerId || 'org-1',
    businessEmail: businessEmail || 'contact@vanguardlive.com',
    businessName: businessName || 'Vanguard Live Global',
    country: country || 'United States',
  });

  if (!result) {
    return res.status(503).json({
      error: 'Stripe Connect requires STRIPE_SECRET_KEY in server environment. Simulated onboarding account active.',
      simulated: true,
      accountId: 'acct_1N9xLiveUnited01',
    });
  }

  res.json(result);
});

// ==========================================
// 7. SUPERADMIN GOVERNANCE & AUDIT LOGS
// ==========================================

apiRouter.get('/admin/stats', requireRole(['admin']), (_req: Request, res: Response) => {
  res.json({ stats: dataStore.getAdminStats() });
});

apiRouter.get('/admin/audit-logs', requireRole(['admin']), (_req: Request, res: Response) => {
  res.json({ logs: dataStore.auditLogs });
});

apiRouter.post('/admin/events/:id/status', requireRole(['admin']), (req: Request, res: Response) => {
  const { status, reason } = req.body;
  const event = dataStore.events.get(req.params.id);

  if (!event) return res.status(404).json({ error: 'Event not found' });

  const prevStatus = event.status;
  event.status = status;
  dataStore.saveToDisk();

  dataStore.recordAuditLog(
    'usr-admin-1',
    'ADMIN_EVENT_STATUS_CHANGED',
    'Event',
    event.id,
    `Event "${event.title}" status changed from "${prevStatus}" to "${status}". Reason: ${reason || 'Administrative review'}`
  );

  res.json({ event });
});

apiRouter.post('/admin/organizers/:id/verify', requireRole(['admin']), (req: Request, res: Response) => {
  const { status, reason } = req.body;
  const org = dataStore.organizers.get(req.params.id);

  if (!org) return res.status(404).json({ error: 'Organizer not found' });

  org.verificationStatus = status;
  dataStore.saveToDisk();

  dataStore.recordAuditLog(
    'usr-admin-1',
    'ADMIN_ORGANIZER_VERIFIED',
    'Organizer',
    org.id,
    `Organizer "${org.businessName}" verification updated to "${status}". Reason: ${reason || 'KYC review complete'}`
  );

  res.json({ organizer: org });
});

apiRouter.post('/admin/platform-fees', requireRole(['admin']), (req: Request, res: Response) => {
  const { percentage, fixedCents } = req.body;
  if (typeof percentage === 'number' && percentage >= 0 && percentage <= 50) {
    dataStore.platformFeePercentage = percentage;
  }
  if (typeof fixedCents === 'number' && fixedCents >= 0 && fixedCents <= 5000) {
    dataStore.platformFixedFeeCents = fixedCents;
  }
  dataStore.saveToDisk();

  dataStore.recordAuditLog(
    'usr-admin-1',
    'ADMIN_FEE_UPDATED',
    'PlatformConfig',
    'fee-settings',
    `Platform fee settings updated to ${dataStore.platformFeePercentage}% + ${dataStore.platformFixedFeeCents} cents`
  );

  res.json({
    platformFeePercentage: dataStore.platformFeePercentage,
    platformFixedFeeCents: dataStore.platformFixedFeeCents,
  });
});

// ==========================================
// 8. GDPR & UK GDPR DATA RIGHTS
// ==========================================

apiRouter.get('/user/export-data', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const data = dataStore.getUserFullExport(user.userId);
  res.setHeader('Content-Disposition', `attachment; filename=alltickets-data-${user.userId}.json`);
  res.json(data);
});

apiRouter.delete('/user/delete-account', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const success = dataStore.deleteUser(user.userId);
  if (!success) return res.status(404).json({ error: 'User not found' });
  res.json({ success: true, message: 'Account and associated personal records successfully deleted per GDPR/CCPA request.' });
});

// ==========================================
// 8A. DAILY OFFICIAL EVENT DISCOVERY
// ==========================================

apiRouter.get('/discovery', async (req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Discovery database is not configured.' });
  const query = supabase.from('discovered_events').select('*').eq('publication_status', 'published').order('starts_at', { ascending: true, nullsFirst: false }).limit(150);
  const { data, error } = await query;
  if (error) return res.status(500).json({ error: 'Unable to load discovery listings.' });
  res.json({ events: data || [] });
});

apiRouter.get('/discovery/run', async (req: Request, res: Response) => {
  const cronSecret = process.env.CRON_SECRET;
  const authorization = req.headers.authorization || '';
  if (!cronSecret || authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized scheduled discovery request.' });
  }
  if (!supabase) return res.status(503).json({ error: 'Supabase is not configured.' });
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });

  const runInsert = await supabase.from('discovery_runs').insert({ status: 'running' }).select('id').single();
  if (runInsert.error || !runInsert.data) return res.status(500).json({ error: 'Could not create discovery run.' });
  const runId = runInsert.data.id;

  try {
    const prompt = `You are the AllTickets official event-discovery researcher. Search the web for newly announced and recently changed ticketed events across the United States and Europe, prioritising official artist, venue, promoter, festival, sports league, cinema and authorised ticketing sources. Cover concerts, festivals, cinema, theatre, comedy, sports, VIP Approval Certificate, VIP appearances and other ticketed experiences. Focus on announcements and changes in the last 7 days and upcoming on-sales. Return ONLY factual candidates with a directly relevant official source URL. Never invent prices, inventory, appearances, dates or ticket status. Distinguish confirmed facts from reports. Deduplicate by event, city, venue and date. For each candidate return: eventName, category, city, country, venue, startDateTime (ISO 8601 or null), timezone, ticketStatus (only if verified else "not_verified"), officialUrl, sourceName, dateChecked (today YYYY-MM-DD), relevance, changeType (new_listing, date_change, venue_change, cancellation, postponement, on_sale, sold_out, other), verificationStatus ("official_source" or "unverified_report"), approvalRequired (true for every VIP Approval Certificate, VIP package, ambiguous listing, cancellation, postponement or material change; also true unless official source clearly verifies the listing), and sourceTier ("official" or "unverified"). Return JSON object { "events": [...] } with no markdown. Limit to 40 high-quality candidates.`;
    const aiResponse = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + encodeURIComponent(geminiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
      })
    });
    if (!aiResponse.ok) throw new Error(`Discovery provider returned HTTP ${aiResponse.status}`);
    const aiJson: any = await aiResponse.json();
    const text = aiJson.candidates?.[0]?.content?.parts?.map((part: any) => part.text || '').join('\n') || '';
    const parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
    const candidates = Array.isArray(parsed.events) ? parsed.events : [];
    const groundedUrls = new Set((aiJson.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
      .map((chunk: any) => chunk.web?.uri)
      .filter((uri: any) => typeof uri === 'string')
      .map((uri: string) => {
        const parsedUrl = new URL(uri);
        return `${parsedUrl.origin}${parsedUrl.pathname.replace(/\/$/, '')}`;
      }));
    const rows = candidates.filter((event: any) =>
      typeof event.eventName === 'string' &&
      typeof event.category === 'string' &&
      typeof event.officialUrl === 'string' &&
      /^https:\/\//i.test(event.officialUrl)
    ).map((event: any) => {
      const normalized = [event.eventName, event.city || '', event.country || '', event.venue || '', event.startDateTime || ''].join('|').toLowerCase().replace(/\s+/g, ' ').trim();
      const sourceKey = crypto.createHash('sha256').update(normalized).digest('hex');
      const officialUrl = new URL(event.officialUrl);
      const sourceVerified = groundedUrls.has(`${officialUrl.origin}${officialUrl.pathname.replace(/\/$/, '')}`);
      const sensitive = /meet.?and.?greet|vip|celebrity/i.test([event.category, event.eventName].join(' ')) ||
        ['date_change','venue_change','cancellation','postponement','on_sale','sold_out'].includes(event.changeType);
      const approvalRequired = sensitive || !sourceVerified || event.approvalRequired !== false || event.sourceTier !== 'official' || event.verificationStatus !== 'official_source';
      return {
        source_key: sourceKey,
        event_name: event.eventName.slice(0, 240),
        category: event.category.slice(0, 80),
        city: typeof event.city === 'string' ? event.city.slice(0, 120) : null,
        country: typeof event.country === 'string' ? event.country.slice(0, 120) : null,
        venue: typeof event.venue === 'string' ? event.venue.slice(0, 240) : null,
        starts_at: event.startDateTime || null,
        timezone: event.timezone || null,
        ticket_status: event.ticketStatus || 'not_verified',
        official_url: event.officialUrl,
        source_name: event.sourceName || null,
        date_checked: new Date().toISOString().slice(0, 10),
        relevance: event.relevance || null,
        change_type: event.changeType || 'new_listing',
        verification_status: sourceVerified ? 'official_source' : 'unverified_report',
        publication_status: approvalRequired ? 'pending_approval' : 'published',
        approval_required: approvalRequired,
        run_id: runId,
        raw_data: event
      };
    });

    if (rows.length) {
      const keys = rows.map((row: any) => row.source_key);
      const existingResult = await supabase.from('discovered_events').select('source_key, publication_status, approval_required').in('source_key', keys);
      if (existingResult.error) throw existingResult.error;
      const mergedRows = rows.map((row: any) => {
        const existing: any = (existingResult.data || []).find((item: any) => item.source_key === row.source_key);
        if (existing && ['published', 'rejected'].includes(existing.publication_status) && !row.approval_required) {
          return { ...row, publication_status: existing.publication_status, approval_required: existing.approval_required };
        }
        return row;
      });
      const { error } = await supabase.from('discovered_events').upsert(mergedRows, { onConflict: 'source_key' });
      if (error) throw error;
    }
    await supabase.from('discovery_runs').update({ status: 'completed', completed_at: new Date().toISOString(), discovered_count: rows.length }).eq('id', runId);
    return res.json({ success: true, runId, discovered: rows.length, pendingApproval: rows.filter((row: any) => row.approval_required).length });
  } catch (error: any) {
    await supabase.from('discovery_runs').update({ status: 'failed', completed_at: new Date().toISOString(), error_message: String(error?.message || 'Unknown discovery error').slice(0, 500) }).eq('id', runId);
    return res.status(502).json({ error: 'Daily discovery run failed. See discovery run history.', runId });
  }
});

apiRouter.get('/admin/discovery', requireRole(['admin']), async (_req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase is not configured.' });
  const { data, error } = await supabase.from('discovered_events').select('*').eq('publication_status', 'pending_approval').order('date_checked', { ascending: false }).limit(200);
  if (error) return res.status(500).json({ error: 'Unable to load approval queue.' });
  res.json({ events: data || [] });
});

apiRouter.post('/admin/discovery/:id/review', requireRole(['admin']), async (req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase is not configured.' });
  const { decision } = req.body;
  if (!['published', 'rejected'].includes(decision)) return res.status(400).json({ error: 'Decision must be published or rejected.' });
  const { data, error } = await supabase.from('discovered_events').update({
    publication_status: decision,
    approval_required: false,
    updated_at: new Date().toISOString()
  }).eq('id', req.params.id).select('*').single();
  if (error || !data) return res.status(404).json({ error: 'Discovery listing not found.' });
  res.json({ event: data });
});

// ==========================================
 // MANUAL BITCOIN PAYMENT SUBMISSIONS
// ==========================================
const ALLTICKETS_BTC_ADDRESS = '1PVuR8mbkTpJXuGoVZGnZJNxdWKh1j7Anm';

apiRouter.get('/bitcoin/config', (_req: Request, res: Response) => {
  res.json({ enabled: true, address: ALLTICKETS_BTC_ADDRESS, reviewWindowMinutes: 60, method: 'manual' });
});

apiRouter.get('/bitcoin/quote', requireAuth, async (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const reservationId = String(req.query.reservationId || '');
  const reservation = dataStore.reservations.get(reservationId);
  if (!reservation || reservation.userId !== user.userId || new Date(reservation.expiresAt).getTime() <= Date.now()) {
    return res.status(404).json({ error: 'Reservation not found or expired.' });
  }
  try {
    const response = await fetch('https://api.coinbase.com/v2/exchange-rates?currency=BTC');
    if (!response.ok) throw new Error('Rate unavailable');
    const payload: any = await response.json();
    const rate = Number(payload?.data?.rates?.[reservation.currency]);
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('Rate unavailable');
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ currency: reservation.currency, fiatAmount: reservation.totalCents / 100, btcAmount: Number(((reservation.totalCents / 100) / rate).toFixed(8)), fiatPerBtc: rate, quotedAt: new Date().toISOString(), validForMinutes: 5 });
  } catch {
    return res.status(503).json({ error: 'Live Bitcoin exchange rate is unavailable. Please retry shortly.' });
  }
});

apiRouter.post('/bitcoin/submit', rateLimiter(5, 60000), requireAuth, async (req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Payment submission is temporarily unavailable.' });
  const user = (req as any).user as SessionPayload;
  const { reservationId, billingName, billingEmail, transactionId, quotedBtcAmount, quotedAt } = req.body || {};
  if (!reservationId || typeof reservationId !== 'string' ||
      !billingName || typeof billingName !== 'string' || billingName.trim().length < 2 ||
      !isValidEmail(billingEmail) ||
      !transactionId || typeof transactionId !== 'string' || !/^[a-fA-F0-9]{64}$/.test(transactionId.trim())) {
    return res.status(400).json({ error: 'Enter your name, a valid email, and the 64-character Bitcoin transaction ID.' });
  }
  const reservation = dataStore.reservations.get(reservationId);
  if (!reservation || reservation.userId !== user.userId) {
    return res.status(404).json({ error: 'Reservation not found or expired. Please select tickets again.' });
  }
  if (new Date(reservation.expiresAt).getTime() <= Date.now()) {
    dataStore.releaseReservation(reservationId, 'Expired before Bitcoin transaction submission');
    return res.status(409).json({ error: 'Your reservation expired. Please select tickets again.' });
  }
  if (!Number.isFinite(Number(quotedBtcAmount)) || Number(quotedBtcAmount) <= 0 ||
      !quotedAt || (Date.now() - new Date(quotedAt).getTime()) > 5 * 60 * 1000 || new Date(quotedAt).getTime() > Date.now() + 60000) {
    return res.status(400).json({ error: 'Refresh the Bitcoin quote and submit the exact quoted BTC amount.' });
  }
  try {
    const ratesResponse = await fetch('https://api.coinbase.com/v2/exchange-rates?currency=BTC');
    if (!ratesResponse.ok) throw new Error('Bitcoin exchange rate unavailable');
    const ratesPayload: any = await ratesResponse.json();
    const fiatPerBtc = Number(ratesPayload?.data?.rates?.[reservation.currency]);
    if (!Number.isFinite(fiatPerBtc) || fiatPerBtc <= 0) throw new Error('Bitcoin exchange rate unavailable');
    const fiatAmount = reservation.totalCents / 100;
    const btcAmount = Number((fiatAmount / fiatPerBtc).toFixed(8));
    if (!Number.isFinite(btcAmount) || btcAmount <= 0 || Math.abs(Number(quotedBtcAmount) - btcAmount) / btcAmount > 0.01) return res.status(409).json({ error: 'Bitcoin exchange rate moved by more than 1%. Refresh the quote before submitting.' });
    const extendedExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    reservation.expiresAt = extendedExpiry;
    dataStore.saveToDisk();
    const { data, error } = await supabase.from('bitcoin_payment_submissions').insert({
      reservation_id: reservationId,
      user_id: user.userId,
      billing_name: sanitizeText(billingName, 100),
      billing_email: billingEmail.toLowerCase().trim(),
      transaction_id: transactionId.trim().toLowerCase(),
      amount_cents: reservation.totalCents,
      currency: reservation.currency,
      btc_amount: btcAmount,
      exchange_rate: fiatPerBtc,
      status: 'pending'
    }).select('id, reservation_id, transaction_id, amount_cents, currency, btc_amount, exchange_rate, status, submitted_at').single();
    if (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'This transaction ID has already been submitted.' });
      throw error;
    }
    dataStore.recordAuditLog(user.userId, 'BITCOIN_PAYMENT_SUBMITTED', 'BitcoinPayment', data.id, 'Bitcoin transaction submitted for manual verification.');
    dataStore.saveToDisk();
    return res.status(201).json({
      payment: data,
      walletAddress: ALLTICKETS_BTC_ADDRESS,
      message: 'Bitcoin payment submitted. An administrator will review it within one hour. Tickets are not issued until approval.'
    });
  } catch (error: any) {
    console.error('Bitcoin payment submission failed:', error?.message || error);
    return res.status(503).json({ error: 'Could not create a Bitcoin payment request. Please retry; no payment submission was recorded.' });
  }
});

apiRouter.get('/admin/bitcoin-payments', requireRole(['admin']), async (_req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Payment database unavailable.' });
  const { data, error } = await supabase.from('bitcoin_payment_submissions')
    .select('*').order('submitted_at', { ascending: true }).limit(200);
  if (error) return res.status(500).json({ error: 'Unable to load Bitcoin payment queue.' });
  res.json({ payments: data || [] });
});

apiRouter.post('/admin/bitcoin-payments/:id/review', requireRole(['admin']), async (req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Payment database unavailable.' });
  const user = (req as any).user as SessionPayload;
  const { decision, reason } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ error: 'Choose approve or reject.' });
  const { data: payment, error: lookupError } = await supabase.from('bitcoin_payment_submissions')
    .select('*').eq('id', req.params.id).single();
  if (lookupError || !payment) return res.status(404).json({ error: 'Bitcoin payment submission not found.' });
  if (payment.status !== 'pending') return res.status(409).json({ error: 'This payment has already been reviewed.' });
  if (decision === 'approved') {
    const reservation = dataStore.reservations.get(payment.reservation_id);
    if (!reservation || reservation.userId !== payment.user_id) return res.status(409).json({ error: 'The reserved tickets are no longer available. Do not approve this payment; contact the customer.' });
    const result = await dataStore.confirmOrder({
      reservationId: payment.reservation_id,
      billingName: payment.billing_name,
      billingEmail: payment.billing_email
    });
    if (!result.success || !result.order) return res.status(409).json({ error: result.error || 'Could not complete order.' });
    const { error: updateError } = await supabase.from('bitcoin_payment_submissions').update({
      status: 'approved', reviewed_at: new Date().toISOString(), reviewed_by: user.userId, order_id: result.order.id
    }).eq('id', payment.id).eq('status', 'pending');
    if (updateError) return res.status(500).json({ error: 'Order created but payment review record could not be updated. Contact support immediately.' });
    dataStore.recordAuditLog(user.userId, 'BITCOIN_PAYMENT_APPROVED', 'BitcoinPayment', payment.id, 'Bitcoin payment verified manually; order ' + result.order.orderNumber + ' created and tickets issued.');
    dataStore.saveToDisk();
    return res.json({ success: true, order: result.order, message: 'Payment approved and tickets issued.' });
  }
  const { error: updateError } = await supabase.from('bitcoin_payment_submissions').update({
    status: 'rejected', reviewed_at: new Date().toISOString(), reviewed_by: user.userId,
    rejection_reason: sanitizeText(typeof reason === 'string' ? reason : 'Transaction could not be verified.', 300)
  }).eq('id', payment.id).eq('status', 'pending');
  if (updateError) return res.status(500).json({ error: 'Unable to reject payment.' });
  dataStore.releaseReservation(payment.reservation_id, 'Bitcoin payment rejected by administrator');
  dataStore.recordAuditLog(user.userId, 'BITCOIN_PAYMENT_REJECTED', 'BitcoinPayment', payment.id, 'Bitcoin payment rejected after manual review.');
  dataStore.saveToDisk();
  return res.json({ success: true, message: 'Payment rejected and reservation released.' });
});


// ==========================================
// 9. SYSTEM INTEGRATION PROBER & HEALTH
// ==========================================

apiRouter.get('/system/status', async (_req: Request, res: Response) => {
  const supabaseStatus = await testSupabaseConnection();

  res.json({
    platform: 'AllTickets.store',
    version: '1.2.0-production',
    timestamp: new Date().toISOString(),
    database: {
      supabaseConfigured: isSupabaseConfigured(),
      connectionTest: supabaseStatus,
      localStoreActive: true,
      records: {
        events: dataStore.events.size,
        orders: dataStore.orders.size,
        tickets: dataStore.tickets.size,
      },
    },
    payments: {
      stripeConfigured: isStripeConfigured(),
      stripeWebhookConfigured: isStripeWebhookConfigured(),
      mode: isStripeConfigured() ? 'live' : 'test_sandbox',
    },
    security: {
      masterAdminConfigured: isMasterAdminConfigured(),
      envPasscodeSet: getAdminPasscodeConfigured(),
      hmacTicketSignatures: true,
      rateLimitingActive: true,
    },
  });
});
