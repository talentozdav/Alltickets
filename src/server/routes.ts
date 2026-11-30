import { Router, Request, Response } from 'express';
import { dataStore } from './dataStore';

export const apiRouter = Router();

// 1. Categories
apiRouter.get('/categories', (_req: Request, res: Response) => {
  res.json({ categories: Array.from(dataStore.categories.values()) });
});

// 2. Venues
apiRouter.get('/venues', (_req: Request, res: Response) => {
  res.json({ venues: Array.from(dataStore.venues.values()) });
});

// 3. Events List & Discovery
apiRouter.get('/events', (req: Request, res: Response) => {
  const { category, city, country, search, featured, isSeated, sort } = req.query;

  let list = Array.from(dataStore.events.values());

  // Filter only published events for public directory
  list = list.filter(e => e.status === 'published');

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
    const q = search.toLowerCase().trim();
    list = list.filter(
      e =>
        e.title.toLowerCase().includes(q) ||
        (e.performer && e.performer.toLowerCase().includes(q)) ||
        e.venue.name.toLowerCase().includes(q) ||
        e.venue.city.toLowerCase().includes(q) ||
        e.categoryName.toLowerCase().includes(q)
    );
  }

  // Sorting
  if (sort === 'date_asc') {
    list.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  } else if (sort === 'price_low') {
    list.sort((a, b) => a.startingPriceCents - b.startingPriceCents);
  } else if (sort === 'price_high') {
    list.sort((a, b) => b.startingPriceCents - a.startingPriceCents);
  } else {
    // Default popularity / featured
    list.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
  }

  res.json({ events: list, total: list.length });
});

// 4. Single Event Details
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

// 5. Create Concurrency-Safe Reservation Hold
apiRouter.post('/reservations', (req: Request, res: Response) => {
  const { userId, eventId, items } = req.body;

  if (!eventId || !items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Invalid reservation request payload' });
  }

  const result = dataStore.createReservation({
    userId: userId || 'usr-customer-1',
    eventId,
    items,
  });

  if (!result.success) {
    return res.status(409).json({ error: result.error });
  }

  res.json({ reservation: result.reservation });
});

// 6. Release Reservation Hold
apiRouter.delete('/reservations/:id', (req: Request, res: Response) => {
  dataStore.releaseReservation(req.params.id, 'User dismissed cart hold');
  res.json({ success: true });
});

// 7. Complete Checkout & Payment
apiRouter.post('/checkout', async (req: Request, res: Response) => {
  const { reservationId, billingName, billingEmail, promoCode, paymentIntentId } = req.body;

  if (!reservationId || !billingName || !billingEmail) {
    return res.status(400).json({ error: 'Missing required checkout information' });
  }

  const result = await dataStore.confirmOrder({
    reservationId,
    billingName,
    billingEmail,
    promoCode,
    paymentIntentId,
  });

  if (!result.success) {
    return res.status(400).json({ error: result.error });
  }

  res.json({
    success: true,
    order: result.order,
    tickets: result.tickets,
  });
});

// 8. List Customer Digital Tickets
apiRouter.get('/tickets', (req: Request, res: Response) => {
  const userId = (req.query.userId as string) || 'usr-customer-1';
  const list = Array.from(dataStore.tickets.values()).filter(t => t.userId === userId);
  // Sort latest first
  list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ tickets: list });
});

// 9. Single Digital Ticket View
apiRouter.get('/tickets/:id', (req: Request, res: Response) => {
  const ticket = dataStore.tickets.get(req.params.id);
  if (!ticket) {
    return res.status(404).json({ error: 'Ticket not found' });
  }
  res.json({ ticket });
});

// 10. Staff QR Ticket Scanner Verification & Atomic Check-In
apiRouter.post('/tickets/verify', (req: Request, res: Response) => {
  const { qrToken, eventId, staffId, staffName } = req.body;

  if (!qrToken) {
    return res.status(400).json({ error: 'Missing QR code token' });
  }

  const result = dataStore.verifyAndCheckInTicket({
    qrToken,
    eventId,
    staffId: staffId || 'usr-staff-1',
    staffName: staffName || 'Gate Agent',
  });

  res.json(result);
});

// 11. Ticket Transfer to Friend's Email
apiRouter.post('/tickets/:id/transfer', (req: Request, res: Response) => {
  const { fromUserId, toEmail, toName } = req.body;

  if (!toEmail || !toName) {
    return res.status(400).json({ error: 'Recipient name and email required' });
  }

  const result = dataStore.transferTicket({
    ticketId: req.params.id,
    fromUserId: fromUserId || 'usr-customer-1',
    toEmail,
    toName,
  });

  if (!result.success) {
    return res.status(400).json({ error: result.error });
  }

  res.json(result);
});

// 12. Request Refund
apiRouter.post('/tickets/:id/refund', (req: Request, res: Response) => {
  const { userId, reason } = req.body;

  const result = dataStore.requestRefund({
    ticketId: req.params.id,
    userId: userId || 'usr-customer-1',
    reason: reason || 'Customer requested refund via self-service wallet',
  });

  if (!result.success) {
    return res.status(400).json({ error: result.error });
  }

  res.json(result);
});

// 13. Promo Code Verification
apiRouter.get('/promo/verify', (req: Request, res: Response) => {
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

// 14. Organizer Dashboard Endpoints
apiRouter.get('/organizer/stats', (req: Request, res: Response) => {
  const orgId = (req.query.orgId as string) || 'org-1';
  const stats = dataStore.getOrganizerStats(orgId);
  res.json({ stats });
});

apiRouter.get('/organizer/events', (req: Request, res: Response) => {
  const orgId = (req.query.orgId as string) || 'org-1';
  const list = Array.from(dataStore.events.values()).filter(e => e.organizerId === orgId);
  res.json({ events: list });
});

apiRouter.post('/organizer/events', (req: Request, res: Response) => {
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
    title,
    slug: `${slug}-${Math.random().toString(36).substring(2, 5)}`,
    shortDescription: shortDescription || 'Newly created live entertainment experience on AllTickets.',
    description: description || 'Experience this newly scheduled performance.',
    performer: performer || 'Featured Artist',
    imageUrl: '/src/assets/images/hero_stadium_concert_1796004031787.jpg',
    status: 'pending_approval',
    startTime,
    endTime: endTime || startTime,
    doorsOpenTime: startTime,
    ageRestriction: ageRestriction || 'All Ages',
    currency: currency || 'USD',
    isSeated: false,
    featured: false,
    policies: policies || 'Standard admission policies apply.',
    startingPriceCents,
    tags: ['New Listing', 'Pending Review'],
    ticketTypes: ticketTypes.map((t: any, idx: number) => ({
      id: `tkt-custom-${eventId}-${idx}`,
      eventId,
      name: t.name,
      description: t.description || 'Standard admission tier',
      priceCents: t.priceCents,
      feeCents: Math.round(t.priceCents * 0.05 + 150),
      totalInventory: t.totalInventory || 500,
      reservedInventory: 0,
      soldInventory: 0,
      maxPerOrder: 6,
    })),
  };

  dataStore.events.set(newEvent.id, newEvent);

  dataStore.recordAuditLog(
    'usr-org-1',
    'EVENT_SUBMITTED',
    'Event',
    newEvent.id,
    `New event "${newEvent.title}" submitted by organizer for administrative moderation.`
  );

  res.status(201).json({ event: newEvent });
});

apiRouter.get('/organizer/attendees', (req: Request, res: Response) => {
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

// 15. Admin Endpoints
apiRouter.get('/admin/stats', (_req: Request, res: Response) => {
  res.json({ stats: dataStore.getAdminStats() });
});

apiRouter.get('/admin/audit-logs', (_req: Request, res: Response) => {
  res.json({ logs: dataStore.auditLogs });
});

apiRouter.post('/admin/events/:id/status', (req: Request, res: Response) => {
  const { status, reason } = req.body;
  const event = dataStore.events.get(req.params.id);

  if (!event) return res.status(404).json({ error: 'Event not found' });

  const prevStatus = event.status;
  event.status = status;

  dataStore.recordAuditLog(
    'usr-admin-1',
    'ADMIN_EVENT_STATUS_CHANGED',
    'Event',
    event.id,
    `Event "${event.title}" status changed from "${prevStatus}" to "${status}". Reason: ${reason || 'Administrative review'}`
  );

  res.json({ event });
});

apiRouter.post('/admin/organizers/:id/verify', (req: Request, res: Response) => {
  const { status, reason } = req.body;
  const org = dataStore.organizers.get(req.params.id);

  if (!org) return res.status(404).json({ error: 'Organizer not found' });

  org.verificationStatus = status;

  dataStore.recordAuditLog(
    'usr-admin-1',
    'ADMIN_ORGANIZER_VERIFIED',
    'Organizer',
    org.id,
    `Organizer "${org.businessName}" verification updated to "${status}". Reason: ${reason || 'KYC review complete'}`
  );

  res.json({ organizer: org });
});

apiRouter.post('/admin/platform-fees', (req: Request, res: Response) => {
  const { percentage, fixedCents } = req.body;
  if (typeof percentage === 'number') dataStore.platformFeePercentage = percentage;
  if (typeof fixedCents === 'number') dataStore.platformFixedFeeCents = fixedCents;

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
