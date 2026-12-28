import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { dataStore, ALLTICKETS_BTC_ADDRESS, isTicketSigningSecretConfigured } from './dataStore.js';
import {
  authenticateRequest,
  requireAuth,
  requireRole,
  rateLimiter,
  hashPassword,
  verifyPassword,
  createSessionToken,
  createPasswordResetToken,
  verifyPasswordResetToken,
  isMasterAdminConfigured,
  getAdminPasscodeConfigured,
  isSessionSecretConfigured,
  claimFirstRunAdmin,
  verifyAdminPasscode,
  SessionPayload,
} from './security.js';
import {
  isValidEmail,
  sanitizeText,
  isValidPositiveInteger,
} from './validation.js';
import {
  verifyStripeWebhookEvent,
  hasProcessedWebhookEvent,
  markWebhookEventProcessed,
  createOrganizerConnectLink,
  isStripeConfigured,
  isStripeWebhookConfigured,
} from './stripeService.js';
import { testSupabaseConnection, isSupabaseConfigured, supabase } from './db.js';
import {
  isEmailServiceConfigured,
  sendPasswordResetEmail,
  sendPaymentInstructionsEmail,
  sendPaymentStatusEmail,
  sendVipRequestUpdateEmail,
} from './emailService.js';
import { fetchBtcFiatRate, verifyBitcoinTransactionOnChain } from './bitcoinVerifier.js';
import {
  BitcoinSubmissionRecord,
  PaymentMethodId,
  PaymentRequestRecord,
  Profile,
  UserRole,
  VipRequestRecord,
  VipRequestStatus,
} from '../types';

export const apiRouter = Router();

// Apply session authentication to all API requests
apiRouter.use(authenticateRequest);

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

function resolveOrganizerIdForUser(user: SessionPayload, requestedOrgId?: string): string {
  if (user.role === 'admin' && requestedOrgId) {
    return requestedOrgId;
  }
  if (user.userId === 'usr-organizer-preview') {
    return 'org-1';
  }
  const matched = Array.from(dataStore.organizers.values()).find((o) => o.profileId === user.userId);
  return matched ? matched.id : 'org-1';
}

function isSafeImageUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// ==========================================
// 1. PUBLIC CATALOG, VIP & DISCOVERY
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

// VIP Approval Certificate Catalog & Public Requests
apiRouter.get('/vip-experiences', (_req: Request, res: Response) => {
  const experiences = Array.from(dataStore.vipExperiences.values());
  res.json({ experiences });
});

apiRouter.post('/vip-requests', rateLimiter(10, 60000), (req: Request, res: Response) => {
  const {
    vipExperienceId,
    applicantName,
    applicantEmail,
    preferredCity,
    preferredDates,
    packageNotes,
    paymentMethod,
    paymentReference,
  } = req.body || {};

  if (!vipExperienceId || typeof vipExperienceId !== 'string') {
    return res.status(400).json({ error: 'Select a VIP Approval Certificate listing.' });
  }
  const experience = dataStore.vipExperiences.get(vipExperienceId);
  if (!experience) {
    return res.status(404).json({ error: 'VIP Approval Certificate listing not found.' });
  }
  if (experience.status === 'unavailable') {
    return res.status(409).json({ error: 'This VIP Approval Certificate is currently unavailable for requests.' });
  }
  if (!applicantName || typeof applicantName !== 'string' || applicantName.trim().length < 2) {
    return res.status(400).json({ error: 'Full name is required.' });
  }
  if (!isValidEmail(applicantEmail)) {
    return res.status(400).json({ error: 'A valid email address is required.' });
  }

  const user = (req as any).user as SessionPayload | null;
  const now = new Date().toISOString();
  const id = `vipreq-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  const record: VipRequestRecord = {
    id,
    vipExperienceId: experience.id,
    celebrityName: experience.celebrityName,
    title: experience.title,
    userId: user?.userId || 'usr-customer-1',
    applicantName: sanitizeText(applicantName, 100),
    applicantEmail: applicantEmail.toLowerCase().trim(),
    preferredCity: preferredCity ? sanitizeText(preferredCity, 100) : undefined,
    preferredDates: preferredDates ? sanitizeText(preferredDates, 120) : undefined,
    packageNotes: packageNotes ? sanitizeText(packageNotes, 600) : undefined,
    quotedPriceCents: experience.basePriceCents,
    currency: experience.currency,
    paymentMethod: paymentMethod && typeof paymentMethod === 'string' ? (paymentMethod as PaymentMethodId) : undefined,
    paymentReference: paymentReference ? sanitizeText(paymentReference, 180) : undefined,
    status: 'pending_approval',
    createdAt: now,
    updatedAt: now,
  };

  dataStore.vipRequests.set(id, record);
  dataStore.recordAuditLog(
    record.userId,
    'VIP_REQUEST_SUBMITTED',
    'VipRequest',
    id,
    `VIP Approval Certificate request submitted for ${experience.celebrityName} by ${record.applicantEmail}. Status: pending_approval.`
  );
  dataStore.saveToDisk();

  return res.status(201).json({
    request: record,
    message: 'VIP Approval Certificate request submitted for concierge review. No certificate or guarantee is issued until administrative approval and verified settlement.',
  });
});

apiRouter.get('/vip-requests/lookup', rateLimiter(30, 60000), (req: Request, res: Response) => {
  const email = String(req.query.email || '').toLowerCase().trim();
  const id = String(req.query.id || '').trim();
  const user = (req as any).user as SessionPayload | null;

  if (user && !email && !id) {
    const own = Array.from(dataStore.vipRequests.values())
      .filter((r) => r.userId === user.userId || r.applicantEmail === user.email.toLowerCase())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return res.json({ requests: own });
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Valid applicant email is required.' });
  }

  const matched = Array.from(dataStore.vipRequests.values())
    .filter((r) => r.applicantEmail.toLowerCase() === email && (!id || r.id === id))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return res.json({ requests: matched });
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

// Public Payment Method Availability & Safe Instructions
apiRouter.get('/payment-methods/public', (_req: Request, res: Response) => {
  const stripeReady = isStripeConfigured();
  const methods = Array.from(dataStore.paymentMethodConfigs.values()).map((cfg) => {
    const isApplePay = cfg.method === 'apple_pay';
    const isBitcoin = cfg.method === 'bitcoin';
    const effectiveConfigured = isBitcoin ? true : isApplePay ? stripeReady && cfg.configured : cfg.configured;
    const effectiveEnabled = isApplePay ? stripeReady && cfg.enabled : cfg.enabled;
    return {
      method: cfg.method,
      label: cfg.label,
      group: cfg.group,
      enabled: effectiveEnabled,
      configured: effectiveConfigured,
      instructions: effectiveConfigured && effectiveEnabled ? cfg.instructions : '',
      handle: effectiveConfigured && effectiveEnabled ? cfg.handle : '',
      unavailableReason: isApplePay && !stripeReady
        ? 'Apple Pay merchant processing is temporarily unavailable until Stripe Apple Pay credentials are configured.'
        : !effectiveEnabled
          ? `${cfg.label} is temporarily disabled by platform administration.`
          : !effectiveConfigured
            ? `Receiving instructions not yet configured — submit a payment request to receive verified details.`
            : undefined,
    };
  });
  res.json({ methods });
});

// ==========================================
// 2. AUTHENTICATION, PASSWORD RESET & ADMIN CLAIM FLOWS
// ==========================================

apiRouter.post('/auth/register', rateLimiter(10, 60000), async (req: Request, res: Response) => {
  const { email, password, fullName, role, country, preferredCurrency } = req.body || {};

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

  // Self-registration grants customer or organizer role, never admin or staff
  const assignedRole: UserRole = role === 'organizer' ? 'organizer' : 'customer';
  const passwordHash = await hashPassword(password);
  const userId = `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  const profile: Profile = {
    id: userId,
    email: email.toLowerCase().trim(),
    fullName: sanitizeText(fullName, 100),
    role: assignedRole,
    country: sanitizeText(country || 'US', 60),
    preferredCurrency: ['USD', 'EUR', 'GBP'].includes(preferredCurrency) ? preferredCurrency : 'USD',
    createdAt: new Date().toISOString(),
  };

  dataStore.registerUser(profile, passwordHash);

  if (assignedRole === 'organizer') {
    const orgId = `org-${Date.now()}`;
    dataStore.organizers.set(orgId, {
      id: orgId,
      profileId: profile.id,
      businessName: `${profile.fullName} Events`,
      businessEmail: profile.email,
      organizationType: 'company',
      country: profile.country,
      businessAddress: 'Pending KYC verification',
      verificationStatus: 'pending',
      commissionRatePercentage: dataStore.platformFeePercentage,
      createdAt: new Date().toISOString(),
    });
    dataStore.saveToDisk();
  }

  const token = createSessionToken({
    id: profile.id,
    email: profile.email,
    role: profile.role,
    fullName: profile.fullName,
  });

  res.status(201).json({ profile, token });
});

apiRouter.post('/auth/login', rateLimiter(15, 60000), async (req: Request, res: Response) => {
  const { email, password } = req.body || {};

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

apiRouter.post('/auth/forgot-password', rateLimiter(5, 60000), async (req: Request, res: Response) => {
  const { email } = req.body || {};
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Valid email address is required.' });
  }

  const user = dataStore.getUserByEmail(email);
  if (user && dataStore.getPasswordHash(email)) {
    const reset = createPasswordResetToken(user.email);
    await sendPasswordResetEmail({
      toEmail: user.email,
      toName: user.fullName,
      resetToken: reset.token,
    });
    dataStore.recordAuditLog(user.id, 'PASSWORD_RESET_REQUESTED', 'Profile', user.id, 'Password reset token generated.');
  }

  // Neutral response to prevent account enumeration
  return res.json({
    success: true,
    emailConfigured: isEmailServiceConfigured(),
    message: isEmailServiceConfigured()
      ? 'If an account matches that email, a password reset code has been sent.'
      : 'Email delivery is not configured in this environment. Contact AllTickets support or configure RESEND_API_KEY to dispatch reset emails.',
  });
});

apiRouter.post('/auth/reset-password', rateLimiter(8, 60000), async (req: Request, res: Response) => {
  const { token, newPassword } = req.body || {};
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'Reset token is required.' });
  }
  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
  }

  const verified = verifyPasswordResetToken(token.trim());
  if (!verified || dataStore.usedResetNonces.has(verified.jti)) {
    return res.status(400).json({ error: 'Invalid or expired password reset token.' });
  }

  const passwordHash = await hashPassword(newPassword);
  const updated = dataStore.updateUserPasswordHash(verified.email, passwordHash);
  if (!updated) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  dataStore.usedResetNonces.add(verified.jti);
  dataStore.recordAuditLog(undefined, 'PASSWORD_RESET_COMPLETED', 'Profile', verified.email, 'Customer password reset completed via signed token.');
  dataStore.saveToDisk();

  return res.json({ success: true, message: 'Password updated. You can now sign in with your new password.' });
});

apiRouter.get('/auth/me', (req: Request, res: Response) => {
  const session = (req as any).user as SessionPayload | null;
  if (!session) {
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

apiRouter.get('/auth/admin-status', (_req: Request, res: Response) => {
  res.json({
    isConfigured: isMasterAdminConfigured(),
    isEnvSet: getAdminPasscodeConfigured(),
  });
});

apiRouter.post('/auth/claim-admin', rateLimiter(5, 60000), async (req: Request, res: Response) => {
  const { passcode, newPassword } = req.body || {};

  if (process.env.NODE_ENV === 'production' && !getAdminPasscodeConfigured()) {
    return res.status(503).json({ error: 'Administrator access is not configured. Set ADMIN_PASSCODE in the production environment before claiming an administrator session.' });
  }

  if (getAdminPasscodeConfigured()) {
    const matches = await verifyAdminPasscode(passcode || '');
    if (!matches) {
      return res.status(401).json({ error: 'Incorrect administrator passcode.' });
    }
  } else if (!isMasterAdminConfigured()) {
    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({ error: 'Admin master password must be at least 8 characters long.' });
    }
    await claimFirstRunAdmin(newPassword);
  } else {
    const matches = await verifyAdminPasscode(passcode || '');
    if (!matches) {
      return res.status(401).json({ error: 'Incorrect administrator passcode.' });
    }
  }

  const adminProfile: Profile = {
    id: 'usr-admin-master',
    email: 'admin@alltickets.store',
    fullName: 'Platform Administrator',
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

  dataStore.recordAuditLog(adminProfile.id, 'ADMIN_SESSION_CLAIMED', 'AdminSession', adminProfile.id, 'Administrator session authenticated.');
  dataStore.saveToDisk();

  res.json({ success: true, profile: adminProfile, token });
});

apiRouter.post('/auth/switch-role', (req: Request, res: Response) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).json({ error: 'Not found' });
  }
  const { role } = req.body || {};
  if (!['customer', 'organizer', 'staff'].includes(role)) {
    return res.status(400).json({ error: 'Invalid preview role' });
  }
  const profile: Profile = {
    id: role === 'customer' ? 'usr-customer-1' : `usr-${role}-preview`,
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
// 3. CONCURRENCY-SAFE RESERVATIONS & MANUAL PAYMENTS
// ==========================================

apiRouter.post('/reservations', rateLimiter(30, 60000), async (req: Request, res: Response) => {
  const { userId, eventId, items } = req.body || {};
  const user = (req as any).user as SessionPayload | null;

  if (!eventId || !items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Invalid reservation request payload' });
  }

  for (const item of items) {
    if (!item.ticketTypeId || !isValidPositiveInteger(item.quantity, 1, 10)) {
      return res.status(400).json({ error: 'Invalid ticket quantity requested (1-10 per tier).' });
    }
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

apiRouter.post('/reservations/:id/promo', rateLimiter(15, 60000), (req: Request, res: Response) => {
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  if (!code.trim()) {
    return res.status(400).json({ error: 'Enter a promo code.' });
  }
  const result = dataStore.applyPromoToReservation(req.params.id, code);
  if (!result.success || !result.reservation) {
    return res.status(400).json({ error: result.error || 'Promo code could not be applied.' });
  }
  res.json({ reservation: result.reservation });
});

apiRouter.delete('/reservations/:id', (req: Request, res: Response) => {
  dataStore.releaseReservation(req.params.id, 'User dismissed reservation hold');
  res.json({ success: true });
});

const ALLOWED_MANUAL_PAYMENT_METHODS = ['cash_app', 'paypal', 'zelle', 'venmo', 'chime', 'apple_pay'] as const;

apiRouter.post('/payment-requests', rateLimiter(12, 60000), async (req: Request, res: Response) => {
  const { reservationId, billingName, billingEmail, paymentMethod } = req.body || {};
  if (
    !reservationId || typeof reservationId !== 'string' ||
    typeof billingName !== 'string' || billingName.trim().length < 2 ||
    !isValidEmail(billingEmail) ||
    !ALLOWED_MANUAL_PAYMENT_METHODS.includes(paymentMethod)
  ) {
    return res.status(400).json({ error: 'Enter your name, a valid email, and select a payment method.' });
  }

  if (paymentMethod === 'apple_pay' && !isStripeConfigured()) {
    return res.status(503).json({
      error: 'Apple Pay merchant integration is not configured yet. Select Bitcoin or a manual transfer method.',
    });
  }

  const methodConfig = dataStore.paymentMethodConfigs.get(paymentMethod);
  if (methodConfig && !methodConfig.enabled) {
    return res.status(409).json({ error: `${methodConfig.label} is currently disabled by platform administration.` });
  }

  const user = (req as any).user as SessionPayload | null;
  const reservation = dataStore.reservations.get(reservationId);
  if (!reservation || (user && reservation.userId !== user.userId && reservation.userId !== 'usr-customer-1')) {
    return res.status(404).json({ error: 'Reservation not found. Please select your tickets again.' });
  }
  if (new Date(reservation.expiresAt).getTime() <= Date.now()) {
    dataStore.releaseReservation(reservationId, 'Expired before payment request');
    return res.status(409).json({ error: 'Your reservation expired. Please select tickets again.' });
  }

  const dupLocal = Array.from(dataStore.paymentRequests.values()).find((r) => r.reservation_id === reservationId);
  if (dupLocal) {
    return res.status(409).json({ error: 'A payment request already exists for this reservation.' });
  }

  const hasPreconfiguredInstructions = Boolean(methodConfig?.configured && methodConfig?.instructions && methodConfig.instructions.trim().length >= 8);
  const initialStatus = hasPreconfiguredInstructions ? 'awaiting_payment' : 'pending_instructions';
  const adminNote = hasPreconfiguredInstructions ? methodConfig!.instructions : null;
  const now = new Date().toISOString();

  try {
    let record: PaymentRequestRecord = {
      id: crypto.randomUUID(),
      reservation_id: reservation.id,
      user_id: reservation.userId,
      billing_name: sanitizeText(billingName, 100),
      billing_email: billingEmail.toLowerCase().trim(),
      payment_method: paymentMethod,
      amount_cents: reservation.totalCents,
      currency: reservation.currency,
      status: initialStatus,
      admin_note: adminNote,
      customer_note: null,
      order_id: null,
      submitted_at: now,
      reviewed_at: null,
      reviewed_by: null,
    };

    if (supabase) {
      const { data, error } = await supabase.from('payment_requests').insert({
        id: record.id,
        reservation_id: record.reservation_id,
        user_id: record.user_id,
        billing_name: record.billing_name,
        billing_email: record.billing_email,
        payment_method: record.payment_method,
        amount_cents: record.amount_cents,
        currency: record.currency,
        status: record.status,
        admin_note: record.admin_note,
      }).select('*').single();

      if (error) {
        if (error.code === '23505') return res.status(409).json({ error: 'A payment request already exists for this reservation.' });
        console.error('Supabase payment_requests insert warning (falling back to marketplace store):', error.message);
      } else if (data) {
        record = data as PaymentRequestRecord;
      }
    }

    dataStore.paymentRequests.set(record.id, record);
    reservation.expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    dataStore.recordAuditLog(
      reservation.userId,
      'PAYMENT_REQUEST_CREATED',
      'PaymentRequest',
      record.id,
      `Customer requested ${paymentMethod} payment (${initialStatus}). Funds not yet received.`
    );
    dataStore.saveToDisk();

    return res.status(201).json({
      request: record,
      message: hasPreconfiguredInstructions
        ? 'Official receiving instructions are ready below. Submit your transfer reference once sent. Tickets are issued only after payment verification.'
        : 'Your payment method request is recorded. Payment instructions are not configured yet. Do not send funds until official AllTickets instructions are provided. Tickets are issued only after payment verification.',
    });
  } catch (error: any) {
    console.error('Payment request creation failed:', error?.message || error);
    return res.status(503).json({ error: 'Could not save your payment request. Please try again.' });
  }
});

apiRouter.get('/payment-requests/:id', rateLimiter(30, 60000), async (req: Request, res: Response) => {
  const email = String(req.query.email || '').toLowerCase().trim();
  const user = (req as any).user as SessionPayload | null;
  if (!user && !isValidEmail(email)) {
    return res.status(400).json({ error: 'A valid checkout email is required.' });
  }

  let payment: PaymentRequestRecord | null = dataStore.paymentRequests.get(req.params.id) || null;
  if (supabase) {
    const query = supabase.from('payment_requests')
      .select('id, reservation_id, user_id, billing_name, billing_email, payment_method, amount_cents, currency, status, admin_note, customer_note, order_id, submitted_at, reviewed_at')
      .eq('id', req.params.id);
    const { data } = await query.maybeSingle();
    if (data) payment = data as PaymentRequestRecord;
  }

  if (!payment) return res.status(404).json({ error: 'Payment request not found.' });
  const authorizedByEmail = isValidEmail(email) && payment.billing_email.toLowerCase() === email;
  const authorizedBySession = user && (user.role === 'admin' || payment.user_id === user.userId || payment.billing_email.toLowerCase() === user.email.toLowerCase());
  if (!authorizedByEmail && !authorizedBySession) {
    return res.status(404).json({ error: 'Payment request not found.' });
  }

  const order = payment.order_id ? dataStore.orders.get(payment.order_id) || null : null;
  const tickets = order ? Array.from(dataStore.tickets.values()).filter(ticket => ticket.orderId === order.id) : [];
  return res.json({ request: payment, order, tickets });
});

apiRouter.post('/payment-requests/:id/proof', rateLimiter(8, 60000), async (req: Request, res: Response) => {
  const { billingEmail, reference } = req.body || {};
  if (!isValidEmail(billingEmail) || typeof reference !== 'string' || reference.trim().length < 4) {
    return res.status(400).json({ error: 'Enter the checkout email and a valid transfer reference.' });
  }
  const cleanEmail = billingEmail.toLowerCase().trim();
  const cleanRef = sanitizeText(reference, 180);

  let payment: PaymentRequestRecord | null = dataStore.paymentRequests.get(req.params.id) || null;
  if (supabase) {
    const { data } = await supabase.from('payment_requests').select('*').eq('id', req.params.id).maybeSingle();
    if (data) payment = data as PaymentRequestRecord;
  }

  if (!payment || payment.billing_email.toLowerCase() !== cleanEmail) {
    return res.status(404).json({ error: 'Payment request not found.' });
  }
  if (payment.status !== 'awaiting_payment') {
    return res.status(409).json({ error: 'Payment instructions have not been issued for this request yet.' });
  }

  payment.status = 'payment_submitted';
  payment.customer_note = cleanRef;
  dataStore.paymentRequests.set(payment.id, payment);

  if (supabase) {
    await supabase.from('payment_requests').update({
      status: 'payment_submitted',
      customer_note: cleanRef,
    }).eq('id', payment.id).eq('status', 'awaiting_payment');
  }

  dataStore.recordAuditLog(payment.user_id, 'PAYMENT_PROOF_SUBMITTED', 'PaymentRequest', payment.id, `Customer submitted reference ${cleanRef}`);
  dataStore.saveToDisk();

  return res.json({
    request: { id: payment.id, status: payment.status, customer_note: payment.customer_note, submitted_at: payment.submitted_at },
    message: 'Payment reference submitted for verification. Tickets are not issued until approval.',
  });
});

// Admin manual payment & config endpoints
apiRouter.get('/admin/payment-methods', requireRole(['admin']), (_req: Request, res: Response) => {
  const methods = Array.from(dataStore.paymentMethodConfigs.values());
  res.json({ methods, stripeConfigured: isStripeConfigured() });
});

apiRouter.put('/admin/payment-methods/:method', requireRole(['admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const method = req.params.method as PaymentMethodId;
  if (!dataStore.paymentMethodConfigs.has(method)) {
    return res.status(404).json({ error: 'Unknown payment method.' });
  }
  const { enabled, configured, handle, instructions } = req.body || {};
  const updated = dataStore.updatePaymentMethodConfig(
    method,
    {
      enabled: typeof enabled === 'boolean' ? enabled : undefined,
      configured: typeof configured === 'boolean' ? configured : undefined,
      handle: typeof handle === 'string' ? sanitizeText(handle, 200) : undefined,
      instructions: typeof instructions === 'string' ? sanitizeText(instructions, 1000) : undefined,
    },
    user.userId
  );
  res.json({ method: updated });
});

apiRouter.get('/admin/payment-requests', requireRole(['admin']), async (_req: Request, res: Response) => {
  let requests: PaymentRequestRecord[] = Array.from(dataStore.paymentRequests.values());
  if (supabase) {
    const { data } = await supabase.from('payment_requests').select('*').order('submitted_at', { ascending: false }).limit(100);
    if (data && data.length > 0) {
      const merged = new Map<string, PaymentRequestRecord>();
      for (const item of requests) merged.set(item.id, item);
      for (const item of data as PaymentRequestRecord[]) merged.set(item.id, item);
      requests = Array.from(merged.values());
    }
  }
  requests.sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime());
  return res.json({ requests });
});

apiRouter.post('/admin/payment-requests/:id/instructions', requireRole(['admin']), async (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const instructions = typeof req.body?.instructions === 'string' ? sanitizeText(req.body.instructions, 1000) : '';
  if (instructions.length < 10) return res.status(400).json({ error: 'Provide complete payment instructions (at least 10 characters).' });

  let payment: PaymentRequestRecord | null = dataStore.paymentRequests.get(req.params.id) || null;
  if (supabase) {
    const { data } = await supabase.from('payment_requests').select('*').eq('id', req.params.id).maybeSingle();
    if (data) payment = data as PaymentRequestRecord;
  }
  if (!payment || payment.status !== 'pending_instructions') {
    return res.status(409).json({ error: 'Payment request is not awaiting instructions.' });
  }

  payment.status = 'awaiting_payment';
  payment.admin_note = instructions;
  dataStore.paymentRequests.set(payment.id, payment);

  if (supabase) {
    await supabase.from('payment_requests').update({
      status: 'awaiting_payment',
      admin_note: instructions,
    }).eq('id', payment.id).eq('status', 'pending_instructions');
  }

  dataStore.recordAuditLog(user.userId, 'PAYMENT_INSTRUCTIONS_ISSUED', 'PaymentRequest', payment.id, `Admin issued ${payment.payment_method} instructions.`);
  dataStore.saveToDisk();

  sendPaymentInstructionsEmail({
    toEmail: payment.billing_email,
    toName: payment.billing_name,
    requestId: payment.id,
    methodLabel: payment.payment_method.replaceAll('_', ' '),
    instructions,
    amountFormatted: `${payment.currency} ${(payment.amount_cents / 100).toFixed(2)}`,
  }).catch(console.error);

  return res.json({ request: payment });
});

apiRouter.post('/admin/payment-requests/:id/review', requireRole(['admin']), async (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const decision = req.body?.decision;
  if (!['approve', 'reject'].includes(decision)) return res.status(400).json({ error: 'Choose approve or reject.' });

  let payment: PaymentRequestRecord | null = dataStore.paymentRequests.get(req.params.id) || null;
  if (supabase) {
    const { data } = await supabase.from('payment_requests').select('*').eq('id', req.params.id).maybeSingle();
    if (data) payment = data as PaymentRequestRecord;
  }
  if (!payment) return res.status(404).json({ error: 'Payment request not found.' });
  if (payment.status !== 'payment_submitted') return res.status(409).json({ error: 'Only submitted payment references can be reviewed.' });

  const now = new Date().toISOString();
  if (decision === 'reject') {
    const note = sanitizeText(req.body?.note || 'Payment could not be verified.', 500);
    payment.status = 'rejected';
    payment.admin_note = note;
    payment.reviewed_at = now;
    payment.reviewed_by = user.userId;
    dataStore.paymentRequests.set(payment.id, payment);

    if (supabase) {
      await supabase.from('payment_requests').update({
        status: 'rejected',
        admin_note: note,
        reviewed_at: now,
      }).eq('id', payment.id).eq('status', 'payment_submitted');
    }

    dataStore.releaseReservation(payment.reservation_id, 'Manual payment rejected by administrator');
    dataStore.recordAuditLog(user.userId, 'PAYMENT_REQUEST_REJECTED', 'PaymentRequest', payment.id, `Rejected: ${note}`);
    dataStore.saveToDisk();

    sendPaymentStatusEmail({
      toEmail: payment.billing_email,
      toName: payment.billing_name,
      subject: `AllTickets Payment Update · Ref ${payment.id}`,
      body: `Your payment submission could not be verified: ${note}`,
    }).catch(console.error);

    return res.json({ request: payment });
  }

  const reservation = dataStore.reservations.get(payment.reservation_id);
  if (!reservation || new Date(reservation.expiresAt).getTime() <= Date.now()) {
    return res.status(409).json({ error: 'The ticket reservation has expired. Do not approve this payment until inventory is re-reserved.' });
  }

  const result = await dataStore.confirmOrder({
    reservationId: payment.reservation_id,
    billingName: payment.billing_name,
    billingEmail: payment.billing_email,
  });
  if (!result.success || !result.order) {
    return res.status(409).json({ error: result.error || 'Order could not be finalized.' });
  }
  result.order.paymentMethod = payment.payment_method;

  payment.status = 'approved';
  payment.order_id = result.order.id;
  payment.reviewed_at = now;
  payment.reviewed_by = user.userId;
  dataStore.paymentRequests.set(payment.id, payment);

  if (supabase) {
    await supabase.from('payment_requests').update({
      status: 'approved',
      order_id: result.order.id,
      reviewed_at: now,
    }).eq('id', payment.id).eq('status', 'payment_submitted');
  }

  dataStore.recordAuditLog(user.userId, 'PAYMENT_REQUEST_APPROVED', 'PaymentRequest', payment.id, `Approved ${payment.payment_method} payment -> Order ${result.order.orderNumber}`);
  dataStore.saveToDisk();

  return res.json({ request: payment, order: result.order, tickets: result.tickets });
});

// Stripe card/wallet charging remains disabled unless Stripe merchant key is configured.
apiRouter.post('/checkout/create-intent', (_req: Request, res: Response) => {
  if (!isStripeConfigured()) {
    return res.status(503).json({
      error: 'Card and Apple Pay processing is not configured yet. Select Bitcoin or a manual payment request method instead.',
    });
  }
  return res.status(501).json({ error: 'Card checkout requires merchant account webhook verification before activation.' });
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
// 5. DIGITAL TICKETS, ORDER LOOKUP & GATE VERIFICATION
// ==========================================

apiRouter.get('/orders/lookup', rateLimiter(25, 60000), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload | null;
  const emailParam = String(req.query.email || '').toLowerCase().trim();
  const refParam = String(req.query.reference || '').trim();

  if (user && !emailParam && !refParam) {
    const orders = Array.from(dataStore.orders.values()).filter(
      (o) => o.userId === user.userId || o.billingEmail.toLowerCase() === user.email.toLowerCase()
    );
    const tickets = Array.from(dataStore.tickets.values()).filter(
      (t) => t.userId === user.userId || t.holderEmail.toLowerCase() === user.email.toLowerCase()
    );
    const paymentRequests = Array.from(dataStore.paymentRequests.values()).filter(
      (r) => r.user_id === user.userId || r.billing_email.toLowerCase() === user.email.toLowerCase()
    );
    const bitcoinSubmissions = Array.from(dataStore.bitcoinSubmissions.values()).filter(
      (b) => b.user_id === user.userId || b.billing_email.toLowerCase() === user.email.toLowerCase()
    );
    const vipRequests = Array.from(dataStore.vipRequests.values()).filter(
      (v) => v.userId === user.userId || v.applicantEmail.toLowerCase() === user.email.toLowerCase()
    );
    return res.json({ orders, tickets, paymentRequests, bitcoinSubmissions, vipRequests });
  }

  if (!isValidEmail(emailParam) || refParam.length < 4) {
    return res.status(400).json({ error: 'Enter your checkout email and order/request/transaction reference.' });
  }

  const refLower = refParam.toLowerCase();
  const orders = Array.from(dataStore.orders.values()).filter(
    (o) =>
      o.billingEmail.toLowerCase() === emailParam &&
      (o.orderNumber.toLowerCase() === refLower || o.id.toLowerCase() === refLower)
  );
  const orderIds = new Set(orders.map((o) => o.id));
  const tickets = Array.from(dataStore.tickets.values()).filter(
    (t) =>
      t.holderEmail.toLowerCase() === emailParam &&
      (orderIds.has(t.orderId) || t.ticketNumber.toLowerCase() === refLower || t.orderNumber.toLowerCase() === refLower)
  );
  const paymentRequests = Array.from(dataStore.paymentRequests.values()).filter(
    (r) => r.billing_email.toLowerCase() === emailParam && (r.id.toLowerCase() === refLower || r.reservation_id.toLowerCase() === refLower)
  );
  const bitcoinSubmissions = Array.from(dataStore.bitcoinSubmissions.values()).filter(
    (b) => b.billing_email.toLowerCase() === emailParam && (b.id.toLowerCase() === refLower || b.transaction_id.toLowerCase() === refLower)
  );
  const vipRequests = Array.from(dataStore.vipRequests.values()).filter(
    (v) => v.applicantEmail.toLowerCase() === emailParam && v.id.toLowerCase() === refLower
  );

  return res.json({ orders, tickets, paymentRequests, bitcoinSubmissions, vipRequests });
});

apiRouter.get('/tickets', requireAuth, (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload | null;
  const targetUserId = (req.query.userId as string) || user!.userId;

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

apiRouter.post('/tickets/verify', rateLimiter(60, 60000), requireRole(['staff', 'admin']), async (req: Request, res: Response) => {
  const { qrToken, eventId, staffId, staffName } = req.body || {};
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
  const { toEmail, toName } = req.body || {};
  const user = (req as any).user as SessionPayload | null;

  if (!toEmail || !isValidEmail(toEmail)) {
    return res.status(400).json({ error: 'Valid recipient email required' });
  }
  if (!toName || typeof toName !== 'string' || toName.trim().length < 2) {
    return res.status(400).json({ error: 'Recipient name required' });
  }

  const result = await dataStore.transferTicket({
    ticketId: req.params.id,
    fromUserId: user!.userId,
    toEmail: toEmail.toLowerCase().trim(),
    toName: sanitizeText(toName, 80),
  });

  if (!result.success) {
    return res.status(400).json({ error: result.error });
  }

  res.json(result);
});

apiRouter.post('/tickets/:id/refund', rateLimiter(10, 60000), requireAuth, async (req: Request, res: Response) => {
  const { reason } = req.body || {};
  const user = (req as any).user as SessionPayload | null;

  const result = await dataStore.requestRefund({
    ticketId: req.params.id,
    userId: user!.userId,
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
  const user = (req as any).user as SessionPayload;
  const orgId = resolveOrganizerIdForUser(user, req.query.orgId as string | undefined);
  const stats = dataStore.getOrganizerStats(orgId);
  res.json({ stats });
});

apiRouter.get('/organizer/events', requireRole(['organizer', 'admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const orgId = resolveOrganizerIdForUser(user, req.query.orgId as string | undefined);
  const list = Array.from(dataStore.events.values()).filter(e => e.organizerId === orgId);
  res.json({ events: list });
});

apiRouter.post('/organizer/events', requireRole(['organizer', 'admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const orgId = resolveOrganizerIdForUser(user);
  const organizer = dataStore.organizers.get(orgId);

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
    imageUrl,
  } = req.body || {};

  if (!title || !categoryId || !venueId || !startTime || !ticketTypes || !Array.isArray(ticketTypes) || ticketTypes.length === 0) {
    return res.status(400).json({ error: 'Missing required event fields' });
  }

  const category = dataStore.categories.get(categoryId);
  const venue = dataStore.venues.get(venueId);

  if (!category || !venue) {
    return res.status(400).json({ error: 'Invalid category or venue ID' });
  }

  const resolvedImageUrl = isSafeImageUrl(imageUrl) ? imageUrl.trim() : '/src/assets/images/hero_stadium_concert_1796004031787.jpg';
  const eventId = `evt-${Date.now()}`;
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const startingPriceCents = Math.min(...ticketTypes.map((t: any) => Math.max(0, parseInt(t.priceCents, 10) || 5000)));

  const newEvent: any = {
    id: eventId,
    organizerId: orgId,
    organizerName: organizer?.businessName || user.fullName,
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
    imageUrl: resolvedImageUrl,
    status: 'pending_approval',
    startTime,
    endTime: endTime || startTime,
    doorsOpenTime: startTime,
    ageRestriction: sanitizeText(ageRestriction || 'All Ages', 50),
    currency: ['USD', 'EUR', 'GBP'].includes(currency) ? currency : 'USD',
    isSeated: false,
    featured: false,
    policies: sanitizeText(policies || 'Standard admission policies apply.', 1000),
    startingPriceCents,
    tags: ['New Listing', 'Pending Review'],
    ticketTypes: ticketTypes.map((t: any, idx: number) => {
      const priceCents = Math.max(0, parseInt(t.priceCents, 10) || 5000);
      return {
        id: `tkt-custom-${eventId}-${idx}`,
        eventId,
        name: sanitizeText(t.name, 60),
        description: sanitizeText(t.description || 'Standard admission tier', 150),
        priceCents,
        feeCents: Math.round(priceCents * (dataStore.platformFeePercentage / 100) + dataStore.platformFixedFeeCents),
        totalInventory: Math.max(1, parseInt(t.totalInventory, 10) || 500),
        reservedInventory: 0,
        soldInventory: 0,
        maxPerOrder: 6,
      };
    }),
  };

  dataStore.events.set(newEvent.id, newEvent);
  dataStore.recordAuditLog(
    user.userId,
    'EVENT_SUBMITTED',
    'Event',
    newEvent.id,
    `New event "${newEvent.title}" submitted by organizer for administrative moderation.`
  );
  dataStore.saveToDisk();

  res.status(201).json({ event: newEvent });
});

apiRouter.put('/organizer/events/:id', requireRole(['organizer', 'admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const orgId = resolveOrganizerIdForUser(user);
  const event = dataStore.events.get(req.params.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });
  if (user.role !== 'admin' && event.organizerId !== orgId) {
    return res.status(403).json({ error: 'Forbidden: cannot modify another organizer\'s event.' });
  }

  const { title, shortDescription, description, startTime, imageUrl, ticketTypes } = req.body || {};
  if (typeof title === 'string' && title.trim().length >= 3) event.title = sanitizeText(title, 150);
  if (typeof shortDescription === 'string') event.shortDescription = sanitizeText(shortDescription, 200);
  if (typeof description === 'string') event.description = sanitizeText(description, 2000);
  if (typeof startTime === 'string' && startTime) event.startTime = startTime;
  if (typeof imageUrl === 'string' && isSafeImageUrl(imageUrl)) event.imageUrl = imageUrl.trim();

  if (Array.isArray(ticketTypes) && ticketTypes.length > 0) {
    for (const patch of ticketTypes) {
      const existingTier = event.ticketTypes.find((t) => t.id === patch.id);
      if (existingTier) {
        if (typeof patch.name === 'string' && patch.name.trim()) existingTier.name = sanitizeText(patch.name, 60);
        if (Number.isInteger(patch.priceCents) && patch.priceCents >= 0) {
          existingTier.priceCents = patch.priceCents;
          existingTier.feeCents = Math.round(patch.priceCents * (dataStore.platformFeePercentage / 100) + dataStore.platformFixedFeeCents);
        }
        if (Number.isInteger(patch.totalInventory) && patch.totalInventory >= existingTier.soldInventory + existingTier.reservedInventory) {
          existingTier.totalInventory = patch.totalInventory;
        }
      }
    }
    event.startingPriceCents = Math.min(...event.ticketTypes.map((t) => t.priceCents));
  }

  dataStore.recordAuditLog(user.userId, 'EVENT_UPDATED', 'Event', event.id, `Organizer updated event "${event.title}".`);
  dataStore.saveToDisk();
  res.json({ event });
});

apiRouter.get('/organizer/attendees', requireRole(['organizer', 'admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const orgId = resolveOrganizerIdForUser(user, req.query.orgId as string | undefined);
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

apiRouter.get('/organizer/orders', requireRole(['organizer', 'admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const orgId = resolveOrganizerIdForUser(user, req.query.orgId as string | undefined);
  const eventIds = new Set(Array.from(dataStore.events.values()).filter((e) => e.organizerId === orgId).map((e) => e.id));
  const orders = Array.from(dataStore.orders.values()).filter((o) => eventIds.has(o.eventId));
  res.json({ orders });
});

apiRouter.post('/organizer/stripe-connect', requireRole(['organizer', 'admin']), async (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const orgId = resolveOrganizerIdForUser(user, req.body?.organizerId);
  const org = dataStore.organizers.get(orgId);

  const result = await createOrganizerConnectLink({
    organizerId: orgId,
    businessEmail: req.body?.businessEmail || org?.businessEmail || user.email,
    businessName: req.body?.businessName || org?.businessName || 'AllTickets Organizer',
    country: req.body?.country || org?.country || 'United States',
  });

  if (!result) {
    return res.status(503).json({
      error: 'Stripe Connect requires STRIPE_SECRET_KEY in the server environment before live onboarding links can be generated.',
      configured: false,
    });
  }

  res.json(result);
});

// ==========================================
// 7. SUPERADMIN GOVERNANCE, ORDERS, VIP & AUDIT LOGS
// ==========================================

apiRouter.get('/admin/stats', requireRole(['admin']), (_req: Request, res: Response) => {
  res.json({ stats: dataStore.getAdminStats() });
});

apiRouter.get('/admin/audit-logs', requireRole(['admin']), (_req: Request, res: Response) => {
  res.json({ logs: dataStore.auditLogs });
});

apiRouter.get('/admin/orders', requireRole(['admin']), (_req: Request, res: Response) => {
  const orders = Array.from(dataStore.orders.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  res.json({ orders });
});

apiRouter.get('/admin/organizers', requireRole(['admin']), (_req: Request, res: Response) => {
  res.json({ organizers: Array.from(dataStore.organizers.values()) });
});

apiRouter.get('/admin/customers', requireRole(['admin']), (_req: Request, res: Response) => {
  const customers = Array.from(dataStore.profiles.values()).map((p) => ({
    id: p.id,
    email: p.email,
    fullName: p.fullName,
    role: p.role,
    country: p.country,
    preferredCurrency: p.preferredCurrency,
    createdAt: p.createdAt,
  }));
  res.json({ customers });
});

apiRouter.get('/admin/refunds', requireRole(['admin']), (_req: Request, res: Response) => {
  const refunds = Array.from(dataStore.refunds.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  res.json({ refunds });
});

apiRouter.post('/admin/refunds/:ticketId', requireRole(['admin']), async (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const ticket = dataStore.tickets.get(req.params.ticketId);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found.' });
  const reason = sanitizeText(req.body?.reason || 'Administrator refund override', 200);
  const result = await dataStore.requestRefund({
    ticketId: ticket.id,
    userId: ticket.userId,
    reason: `${reason} (by admin ${user.userId})`,
  });
  if (!result.success) return res.status(400).json({ error: result.error });
  return res.json(result);
});

apiRouter.post('/admin/events/:id/status', requireRole(['admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const { status, reason } = req.body || {};
  const event = dataStore.events.get(req.params.id);

  if (!event) return res.status(404).json({ error: 'Event not found' });
  if (!['draft', 'pending_approval', 'published', 'suspended', 'cancelled', 'completed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid event status.' });
  }

  const prevStatus = event.status;
  event.status = status;
  dataStore.recordAuditLog(
    user.userId,
    'ADMIN_EVENT_STATUS_CHANGED',
    'Event',
    event.id,
    `Event "${event.title}" status changed from "${prevStatus}" to "${status}". Reason: ${sanitizeText(reason || 'Administrative review', 200)}`
  );
  dataStore.saveToDisk();

  res.json({ event });
});

apiRouter.post('/admin/organizers/:id/verify', requireRole(['admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const { status, reason } = req.body || {};
  const org = dataStore.organizers.get(req.params.id);

  if (!org) return res.status(404).json({ error: 'Organizer not found' });
  if (!['unverified', 'pending', 'verified', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid verification status.' });
  }

  org.verificationStatus = status;
  dataStore.recordAuditLog(
    user.userId,
    'ADMIN_ORGANIZER_VERIFIED',
    'Organizer',
    org.id,
    `Organizer "${org.businessName}" verification updated to "${status}". Reason: ${sanitizeText(reason || 'KYC review complete', 200)}`
  );
  dataStore.saveToDisk();

  res.json({ organizer: org });
});

apiRouter.post('/admin/platform-fees', requireRole(['admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const { percentage, fixedCents } = req.body || {};
  if (typeof percentage === 'number' && percentage >= 0 && percentage <= 50) {
    dataStore.platformFeePercentage = percentage;
  }
  if (typeof fixedCents === 'number' && fixedCents >= 0 && fixedCents <= 5000) {
    dataStore.platformFixedFeeCents = fixedCents;
  }

  dataStore.recordAuditLog(
    user.userId,
    'ADMIN_FEE_UPDATED',
    'PlatformConfig',
    'fee-settings',
    `Platform fee settings updated to ${dataStore.platformFeePercentage}% + ${dataStore.platformFixedFeeCents} cents`
  );
  dataStore.saveToDisk();

  res.json({
    platformFeePercentage: dataStore.platformFeePercentage,
    platformFixedFeeCents: dataStore.platformFixedFeeCents,
  });
});

// Admin VIP Experience Catalog & Request Governance
apiRouter.post('/admin/vip-experiences/:id', requireRole(['admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const vip = dataStore.vipExperiences.get(req.params.id);
  if (!vip) return res.status(404).json({ error: 'VIP experience listing not found.' });

  const { basePriceCents, status, description, termsNote } = req.body || {};
  if (typeof basePriceCents === 'number' && Number.isInteger(basePriceCents) && basePriceCents >= 0) {
    vip.basePriceCents = basePriceCents;
  }
  if (status && ['available_for_request', 'pending_approval', 'unavailable'].includes(status)) {
    vip.status = status;
  }
  if (typeof description === 'string' && description.trim().length > 10) {
    vip.description = sanitizeText(description, 1500);
  }
  if (typeof termsNote === 'string') {
    vip.termsNote = sanitizeText(termsNote, 600);
  }
  vip.updatedAt = new Date().toISOString();

  dataStore.recordAuditLog(
    user.userId,
    'ADMIN_VIP_EXPERIENCE_UPDATED',
    'VipExperience',
    vip.id,
    `Updated ${vip.celebrityName} VIP Approval Certificate (price=${vip.basePriceCents} cents, status=${vip.status}).`
  );
  dataStore.saveToDisk();
  res.json({ experience: vip });
});

apiRouter.get('/admin/vip-requests', requireRole(['admin']), (_req: Request, res: Response) => {
  const requests = Array.from(dataStore.vipRequests.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  res.json({ requests });
});

const ALLOWED_VIP_DECISIONS: VipRequestStatus[] = [
  'pending_approval',
  'approved',
  'rejected',
  'fulfillment_in_progress',
  'completed',
  'refunded',
];

apiRouter.post('/admin/vip-requests/:id/review', requireRole(['admin']), (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const vipReq = dataStore.vipRequests.get(req.params.id);
  if (!vipReq) return res.status(404).json({ error: 'VIP request not found.' });

  const { status, adminNote } = req.body || {};
  if (!ALLOWED_VIP_DECISIONS.includes(status)) {
    return res.status(400).json({ error: 'Invalid VIP request status.' });
  }

  vipReq.status = status;
  vipReq.adminNote = typeof adminNote === 'string' ? sanitizeText(adminNote, 600) : vipReq.adminNote;
  vipReq.reviewedBy = user.userId;
  vipReq.updatedAt = new Date().toISOString();

  dataStore.recordAuditLog(
    user.userId,
    'ADMIN_VIP_REQUEST_REVIEWED',
    'VipRequest',
    vipReq.id,
    `VIP request for ${vipReq.celebrityName} (${vipReq.applicantEmail}) updated to "${status}".`
  );
  dataStore.saveToDisk();

  sendVipRequestUpdateEmail({ vipRequest: vipReq }).catch(console.error);
  res.json({ request: vipReq });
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

apiRouter.get('/discovery', async (_req: Request, res: Response) => {
  if (!supabase) {
    return res.json({ events: [], configured: false });
  }
  const { data, error } = await supabase
    .from('discovered_events')
    .select('*')
    .eq('publication_status', 'published')
    .order('starts_at', { ascending: true, nullsFirst: false })
    .limit(150);
  if (error) return res.status(500).json({ error: 'Unable to load discovery listings.' });
  res.json({ events: data || [], configured: true });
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
    const prompt = `You are the AllTickets event-catalogue research service. Build a broad, useful upcoming-event discovery feed for the United States, United Kingdom and continental Europe. Search current public web sources and return real events that customers could reasonably discover and attend. This is an independent catalogue: do not copy VIPTickets wording, photos, branding, private inventory, or imply affiliation with any other marketplace.

COVERAGE — search across every group, not just a few headline announcements:
1) Concerts and tours: major international artists, arena tours, residencies, festivals, music venues and recently announced tour dates.
2) Sports: NBA, NFL, MLB, NHL, WNBA, NCAA where relevant; soccer/football including Premier League, EFL, FA Cup, UEFA Champions League and Europa League, La Liga, Bundesliga, Serie A, Ligue 1, MLS; plus tennis, Formula 1, rugby, boxing, motorsport and other major ticketed fixtures.
3) Theatre and performing arts: Broadway, West End, touring theatre, musicals, opera, ballet and major productions.
4) Comedy and live entertainment: stand-up tours, comedy festivals, family shows and arena entertainment.
5) Festivals and special events: music, cultural, food, film and seasonal festivals.
6) Cinema and screenings: public ticketed premieres, repertory screenings, film festivals and special cinema events where an official event page exists.
7) Premium experiences: VIP hospitality, premium seating and officially published packages. Do not infer celebrity access, backstage access, meet-and-greet access or endorsement. Flag every VIP or celebrity-related item for human approval.

REGIONS — cover major US markets (New York, Los Angeles, Chicago, Miami, Las Vegas, San Francisco, Boston, Dallas, Houston, Atlanta, Seattle, Washington DC and other cities), UK markets (London, Manchester, Birmingham, Liverpool, Glasgow, Edinburgh) and major European cities (Paris, Berlin, Madrid, Barcelona, Milan, Rome, Amsterdam, Dublin, Lisbon, Munich, Vienna, Zurich, Copenhagen, Stockholm and others). Include events across the full region, not only the largest cities.

SOURCE RULES — prioritise official artist, team, league, club, venue, theatre, festival, promoter, organizer and authorised ticket-provider pages. Each candidate must have a directly relevant HTTPS source URL. Do not use VIPTickets pages as copied content or treat its inventory as AllTickets inventory. Do not invent dates, venues, prices, ticket availability, attendance, performers or packages. If a date or ticket status is unclear, use null or "not_verified". Do not claim tickets are available unless the official/authorised source explicitly confirms it.

For each candidate return: eventName, category (one of Concerts, Sports, Theatre, Comedy, Festivals, Cinema, VIP Experiences, Other), city, country, venue, startDateTime (ISO 8601 or null), timezone, ticketStatus (verified status or "not_verified"), officialUrl, sourceName, dateChecked (today YYYY-MM-DD), relevance (one short factual sentence), changeType (new_listing, date_change, venue_change, cancellation, postponement, on_sale, sold_out, other), verificationStatus ("official_source" or "unverified_report"), approvalRequired (true for every VIP/premium/celebrity package, ambiguous listing, cancellation, postponement or material change; otherwise false only when official source clearly verifies the event), and sourceTier ("official" or "unverified").

Deduplicate by event, city, venue and date. Prefer upcoming events with confirmed dates, and include a balanced mix of categories and regions. Return up to 100 high-quality candidates, not filler. Return ONLY JSON: { "events": [...] }.`;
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
        ['date_change', 'venue_change', 'cancellation', 'postponement', 'on_sale', 'sold_out'].includes(event.changeType);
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
  if (!supabase) return res.json({ events: [], configured: false });
  const { data, error } = await supabase.from('discovered_events').select('*').eq('publication_status', 'pending_approval').order('date_checked', { ascending: false }).limit(200);
  if (error) return res.status(500).json({ error: 'Unable to load approval queue.' });
  res.json({ events: data || [], configured: true });
});

apiRouter.post('/admin/discovery/:id/review', requireRole(['admin']), async (req: Request, res: Response) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase is not configured.' });
  const { decision } = req.body || {};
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
// 8B. BITCOIN PAYMENT SUBMISSIONS & CHAIN VERIFICATION
// ==========================================

apiRouter.get('/bitcoin/config', (_req: Request, res: Response) => {
  res.json({
    enabled: true,
    address: ALLTICKETS_BTC_ADDRESS,
    reviewWindowMinutes: 60,
    method: 'bitcoin',
    targetDeliveryNote: 'Target ticket delivery is within 1 hour after payment verification and confirmed ticket availability. This is a target, not a guarantee.',
  });
});

apiRouter.get('/bitcoin/quote', async (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload | null;
  const reservationId = String(req.query.reservationId || '');
  const reservation = dataStore.reservations.get(reservationId);
  if (
    !reservation ||
    (user && reservation.userId !== user.userId && reservation.userId !== 'usr-customer-1') ||
    new Date(reservation.expiresAt).getTime() <= Date.now()
  ) {
    return res.status(404).json({ error: 'Reservation not found or expired.' });
  }

  try {
    const { rate, source } = await fetchBtcFiatRate(reservation.currency);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      currency: reservation.currency,
      fiatAmount: reservation.totalCents / 100,
      btcAmount: Number(((reservation.totalCents / 100) / rate).toFixed(8)),
      fiatPerBtc: rate,
      source,
      walletAddress: ALLTICKETS_BTC_ADDRESS,
      quotedAt: new Date().toISOString(),
      validForMinutes: 5,
    });
  } catch {
    return res.status(503).json({ error: 'Live Bitcoin exchange rate is unavailable. Please retry shortly.' });
  }
});

apiRouter.post('/bitcoin/submit', rateLimiter(6, 60000), async (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload | null;
  const { reservationId, billingName, billingEmail, transactionId, quotedBtcAmount, quotedAt } = req.body || {};

  if (
    !reservationId || typeof reservationId !== 'string' ||
    !billingName || typeof billingName !== 'string' || billingName.trim().length < 2 ||
    !isValidEmail(billingEmail) ||
    !transactionId || typeof transactionId !== 'string' || !/^[a-fA-F0-9]{64}$/.test(transactionId.trim())
  ) {
    return res.status(400).json({ error: 'Enter your name, a valid email, and the 64-character Bitcoin transaction ID.' });
  }

  const normalizedTxId = transactionId.trim().toLowerCase();

  // Duplicate transaction ID defense
  const duplicateLocal = Array.from(dataStore.bitcoinSubmissions.values()).find(
    (s) => s.transaction_id.toLowerCase() === normalizedTxId
  );
  if (duplicateLocal) {
    return res.status(409).json({ error: 'This transaction ID has already been submitted.' });
  }

  const reservation = dataStore.reservations.get(reservationId);
  if (!reservation || (user && reservation.userId !== user.userId && reservation.userId !== 'usr-customer-1')) {
    return res.status(404).json({ error: 'Reservation not found or expired. Please select tickets again.' });
  }
  if (new Date(reservation.expiresAt).getTime() <= Date.now()) {
    dataStore.releaseReservation(reservationId, 'Expired before Bitcoin transaction submission');
    return res.status(409).json({ error: 'Your reservation expired. Please select tickets again.' });
  }

  if (
    !Number.isFinite(Number(quotedBtcAmount)) || Number(quotedBtcAmount) <= 0 ||
    !quotedAt || (Date.now() - new Date(quotedAt).getTime()) > 5 * 60 * 1000 || new Date(quotedAt).getTime() > Date.now() + 60000
  ) {
    return res.status(400).json({ error: 'Refresh the Bitcoin quote and submit the exact quoted BTC amount.' });
  }

  try {
    const { rate: fiatPerBtc } = await fetchBtcFiatRate(reservation.currency);
    const fiatAmount = reservation.totalCents / 100;
    const btcAmount = Number((fiatAmount / fiatPerBtc).toFixed(8));
    if (!Number.isFinite(btcAmount) || btcAmount <= 0 || Math.abs(Number(quotedBtcAmount) - btcAmount) / btcAmount > 0.015) {
      return res.status(409).json({ error: 'Bitcoin exchange rate moved by more than 1.5%. Refresh the quote before submitting.' });
    }

    // Perform real public blockchain explorer check
    const chainCheck = await verifyBitcoinTransactionOnChain(normalizedTxId, ALLTICKETS_BTC_ADDRESS, btcAmount);

    let submission: BitcoinSubmissionRecord = {
      id: crypto.randomUUID(),
      reservation_id: reservationId,
      user_id: user?.userId || reservation.userId,
      billing_name: sanitizeText(billingName, 100),
      billing_email: billingEmail.toLowerCase().trim(),
      transaction_id: normalizedTxId,
      amount_cents: reservation.totalCents,
      currency: reservation.currency,
      btc_amount: btcAmount,
      exchange_rate: fiatPerBtc,
      wallet_address: ALLTICKETS_BTC_ADDRESS,
      blockchain_verified: chainCheck.matchesAddress && chainCheck.matchesAmount && chainCheck.confirmed,
      confirmations: chainCheck.confirmations,
      detected_sats: chainCheck.detectedSats,
      verification_note: chainCheck.note,
      status: 'pending',
      submitted_at: new Date().toISOString(),
    };

    if (supabase) {
      const { data, error } = await supabase.from('bitcoin_payment_submissions').insert({
        id: submission.id,
        reservation_id: submission.reservation_id,
        user_id: submission.user_id,
        billing_name: submission.billing_name,
        billing_email: submission.billing_email,
        transaction_id: submission.transaction_id,
        amount_cents: submission.amount_cents,
        currency: submission.currency,
        btc_amount: submission.btc_amount,
        exchange_rate: submission.exchange_rate,
        wallet_address: submission.wallet_address,
        blockchain_verified: submission.blockchain_verified,
        confirmations: submission.confirmations,
        detected_sats: submission.detected_sats,
        status: 'pending',
      }).select('*').single();

      if (error) {
        if (error.code === '23505') return res.status(409).json({ error: 'This transaction ID has already been submitted.' });
        console.error('Supabase bitcoin_payment_submissions insert warning (kept in dataStore):', error.message);
      } else if (data) {
        submission = { ...submission, ...(data as Partial<BitcoinSubmissionRecord>) };
      }
    }

    reservation.expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    dataStore.bitcoinSubmissions.set(submission.id, submission);
    dataStore.recordAuditLog(
      submission.user_id,
      'BITCOIN_PAYMENT_SUBMITTED',
      'BitcoinPayment',
      submission.id,
      `Bitcoin transaction ${normalizedTxId.slice(0, 12)}... submitted (${chainCheck.note}).`
    );
    dataStore.saveToDisk();

    return res.status(201).json({
      payment: submission,
      walletAddress: ALLTICKETS_BTC_ADDRESS,
      chainCheck,
      message: 'Bitcoin transaction submitted. An administrator will verify funds before issuing tickets. Target delivery is within one hour after verification (not guaranteed).',
    });
  } catch (error: any) {
    console.error('Bitcoin payment submission failed:', error?.message || error);
    return res.status(503).json({ error: 'Could not verify Bitcoin exchange rate or record submission. Please retry.' });
  }
});

apiRouter.get('/admin/bitcoin-payments', requireRole(['admin']), async (_req: Request, res: Response) => {
  let payments: BitcoinSubmissionRecord[] = Array.from(dataStore.bitcoinSubmissions.values());
  if (supabase) {
    const { data } = await supabase.from('bitcoin_payment_submissions').select('*').order('submitted_at', { ascending: false }).limit(200);
    if (data && data.length > 0) {
      const merged = new Map<string, BitcoinSubmissionRecord>();
      for (const p of payments) merged.set(p.id, p);
      for (const p of data as BitcoinSubmissionRecord[]) {
        const existing = merged.get(p.id);
        merged.set(p.id, { ...(existing || {}), ...p } as BitcoinSubmissionRecord);
      }
      payments = Array.from(merged.values());
    }
  }
  payments.sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime());
  res.json({ payments });
});

apiRouter.post('/admin/bitcoin-payments/:id/verify-chain', requireRole(['admin']), async (req: Request, res: Response) => {
  const payment = dataStore.bitcoinSubmissions.get(req.params.id);
  if (!payment) return res.status(404).json({ error: 'Bitcoin payment submission not found.' });

  const chainCheck = await verifyBitcoinTransactionOnChain(payment.transaction_id, payment.wallet_address || ALLTICKETS_BTC_ADDRESS, payment.btc_amount);
  payment.blockchain_verified = chainCheck.matchesAddress && chainCheck.matchesAmount && chainCheck.confirmed;
  payment.confirmations = chainCheck.confirmations;
  payment.detected_sats = chainCheck.detectedSats;
  payment.verification_note = chainCheck.note;
  dataStore.bitcoinSubmissions.set(payment.id, payment);

  if (supabase) {
    await supabase.from('bitcoin_payment_submissions').update({
      blockchain_verified: payment.blockchain_verified,
      confirmations: payment.confirmations,
      detected_sats: payment.detected_sats,
    }).eq('id', payment.id);
  }
  dataStore.saveToDisk();

  res.json({ payment, chainCheck });
});

apiRouter.post('/admin/bitcoin-payments/:id/review', requireRole(['admin']), async (req: Request, res: Response) => {
  const user = (req as any).user as SessionPayload;
  const { decision, reason } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ error: 'Choose approve or reject.' });

  let payment: BitcoinSubmissionRecord | null = dataStore.bitcoinSubmissions.get(req.params.id) || null;
  if (supabase) {
    const { data } = await supabase.from('bitcoin_payment_submissions').select('*').eq('id', req.params.id).maybeSingle();
    if (data) payment = { ...(payment || {}), ...(data as BitcoinSubmissionRecord) };
  }
  if (!payment) return res.status(404).json({ error: 'Bitcoin payment submission not found.' });
  if (payment.status !== 'pending') return res.status(409).json({ error: 'This payment has already been reviewed.' });

  const now = new Date().toISOString();
  if (decision === 'approved') {
    const reservation = dataStore.reservations.get(payment.reservation_id);
    if (!reservation) {
      return res.status(409).json({ error: 'The reserved tickets are no longer available. Do not approve this payment; contact the customer.' });
    }
    const result = await dataStore.confirmOrder({
      reservationId: payment.reservation_id,
      billingName: payment.billing_name,
      billingEmail: payment.billing_email,
    });
    if (!result.success || !result.order) return res.status(409).json({ error: result.error || 'Could not complete order.' });
    result.order.paymentMethod = 'bitcoin';

    payment.status = 'approved';
    payment.reviewed_at = now;
    payment.reviewed_by = user.userId;
    payment.order_id = result.order.id;
    dataStore.bitcoinSubmissions.set(payment.id, payment);

    if (supabase) {
      await supabase.from('bitcoin_payment_submissions').update({
        status: 'approved',
        reviewed_at: now,
        reviewed_by: user.userId,
        order_id: result.order.id,
      }).eq('id', payment.id).eq('status', 'pending');
    }

    dataStore.recordAuditLog(user.userId, 'BITCOIN_PAYMENT_APPROVED', 'BitcoinPayment', payment.id, `Bitcoin payment verified; order ${result.order.orderNumber} created.`);
    dataStore.saveToDisk();
    return res.json({ success: true, payment, order: result.order, message: 'Payment approved and tickets issued.' });
  }

  const cleanReason = sanitizeText(typeof reason === 'string' ? reason : 'Transaction could not be verified.', 300);
  payment.status = 'rejected';
  payment.reviewed_at = now;
  payment.reviewed_by = user.userId;
  payment.rejection_reason = cleanReason;
  dataStore.bitcoinSubmissions.set(payment.id, payment);

  if (supabase) {
    await supabase.from('bitcoin_payment_submissions').update({
      status: 'rejected',
      reviewed_at: now,
      reviewed_by: user.userId,
      rejection_reason: cleanReason,
    }).eq('id', payment.id).eq('status', 'pending');
  }

  dataStore.releaseReservation(payment.reservation_id, 'Bitcoin payment rejected by administrator');
  dataStore.recordAuditLog(user.userId, 'BITCOIN_PAYMENT_REJECTED', 'BitcoinPayment', payment.id, `Rejected: ${cleanReason}`);
  dataStore.saveToDisk();

  sendPaymentStatusEmail({
    toEmail: payment.billing_email,
    toName: payment.billing_name,
    subject: `AllTickets Bitcoin Payment Rejected · ${payment.transaction_id.slice(0, 12)}`,
    body: `Your Bitcoin transaction submission could not be verified: ${cleanReason}`,
  }).catch(console.error);

  return res.json({ success: true, payment, message: 'Payment rejected and reservation released.' });
});

// ==========================================
// 9. SYSTEM INTEGRATION PROBER & HEALTH
// ==========================================

apiRouter.get('/system/status', async (_req: Request, res: Response) => {
  const supabaseStatus = await testSupabaseConnection();

  res.json({
    platform: 'AllTickets.store',
    version: '1.3.0-hardened',
    timestamp: new Date().toISOString(),
    database: {
      supabaseConfigured: isSupabaseConfigured(),
      connectionTest: supabaseStatus,
      localStoreActive: true,
      records: {
        events: dataStore.events.size,
        orders: dataStore.orders.size,
        tickets: dataStore.tickets.size,
        vipExperiences: dataStore.vipExperiences.size,
        vipRequests: dataStore.vipRequests.size,
        paymentRequests: dataStore.paymentRequests.size,
        bitcoinSubmissions: dataStore.bitcoinSubmissions.size,
      },
    },
    payments: {
      stripeConfigured: isStripeConfigured(),
      stripeWebhookConfigured: isStripeWebhookConfigured(),
      applePayConfigured: isStripeConfigured(),
      bitcoinAddress: ALLTICKETS_BTC_ADDRESS,
      mode: isStripeConfigured() ? 'live' : 'manual_and_bitcoin',
    },
    email: {
      resendConfigured: isEmailServiceConfigured(),
    },
    security: {
      masterAdminConfigured: isMasterAdminConfigured(),
      envPasscodeSet: getAdminPasscodeConfigured(),
      sessionSecretConfigured: isSessionSecretConfigured(),
      ticketSigningSecretConfigured: isTicketSigningSecretConfigured(),
      hmacTicketSignatures: true,
      rateLimitingActive: true,
    },
  });
});
