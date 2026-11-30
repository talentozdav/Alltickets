import Stripe from 'stripe';

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';

// Initialize Stripe SDK if secret key is configured
export const stripeClient: Stripe | null = STRIPE_SECRET_KEY
  ? new Stripe(STRIPE_SECRET_KEY, {
      apiVersion: '2025-02-24.acacia' as any,
      typescript: true,
    })
  : null;

// Track processed webhook event IDs for idempotency
const processedWebhookEventIds = new Set<string>();

export function isStripeConfigured(): boolean {
  return Boolean(stripeClient);
}

export function isStripeWebhookConfigured(): boolean {
  return Boolean(STRIPE_WEBHOOK_SECRET);
}

export async function createStripePaymentIntent(params: {
  amountCents: number;
  currency: string;
  reservationId: string;
  customerEmail: string;
  description: string;
  metadata?: Record<string, string>;
  idempotencyKey?: string;
}): Promise<{ clientSecret: string; paymentIntentId: string; isLive: boolean } | null> {
  if (!stripeClient) {
    // Return null if live Stripe key is not configured, triggering fallback
    return null;
  }

  const paymentIntent = await stripeClient.paymentIntents.create(
    {
      amount: params.amountCents,
      currency: params.currency.toLowerCase(),
      description: params.description,
      receipt_email: params.customerEmail,
      automatic_payment_methods: { enabled: true },
      metadata: {
        reservationId: params.reservationId,
        customerEmail: params.customerEmail,
        platform: 'AllTickets.store',
        ...(params.metadata || {}),
      },
    },
    params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : undefined
  );

  return {
    clientSecret: paymentIntent.client_secret || '',
    paymentIntentId: paymentIntent.id,
    isLive: true,
  };
}

export function verifyStripeWebhookEvent(rawBody: Buffer, signature: string): Stripe.Event | null {
  if (!stripeClient || !STRIPE_WEBHOOK_SECRET) {
    return null;
  }
  return stripeClient.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET);
}

export function hasProcessedWebhookEvent(eventId: string): boolean {
  return processedWebhookEventIds.has(eventId);
}

export function markWebhookEventProcessed(eventId: string): void {
  processedWebhookEventIds.add(eventId);
  // Keep set bounded
  if (processedWebhookEventIds.size > 10000) {
    const firstKey = processedWebhookEventIds.values().next().value;
    if (firstKey) processedWebhookEventIds.delete(firstKey);
  }
}

export async function createOrganizerConnectLink(params: {
  organizerId: string;
  businessEmail: string;
  businessName: string;
  country: string;
}): Promise<{ url: string } | null> {
  if (!stripeClient) return null;

  try {
    const account = await stripeClient.accounts.create({
      type: 'express',
      country: params.country === 'United Kingdom' ? 'GB' : params.country === 'Germany' ? 'DE' : params.country === 'France' ? 'FR' : 'US',
      email: params.businessEmail,
      business_type: 'company',
      company: { name: params.businessName },
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
    });

    const accountLink = await stripeClient.accountLinks.create({
      account: account.id,
      refresh_url: `${process.env.APP_URL || 'https://alltickets.store'}/organizer?connect=refresh`,
      return_url: `${process.env.APP_URL || 'https://alltickets.store'}/organizer?connect=success&acct=${account.id}`,
      type: 'account_onboarding',
    });

    return { url: accountLink.url };
  } catch (err) {
    console.error('Failed to create Stripe Connect link:', err);
    return null;
  }
}

export async function processStripeRefund(params: {
  paymentIntentId: string;
  amountCents?: number;
  reason?: 'duplicate' | 'fraudulent' | 'requested_by_customer';
}): Promise<{ refundId: string; status: string } | null> {
  if (!stripeClient) return null;

  try {
    const refund = await stripeClient.refunds.create({
      payment_intent: params.paymentIntentId,
      amount: params.amountCents,
      reason: params.reason || 'requested_by_customer',
    });
    return { refundId: refund.id, status: refund.status || 'succeeded' };
  } catch (err) {
    console.error('Stripe refund failed:', err);
    return null;
  }
}
