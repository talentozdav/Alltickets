import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { supabase } from './db.js';

const ALERT_EVENT_TYPES = new Set([
  'email.delivery_delayed',
  'email.bounced',
  'email.complained',
  'email.failed',
]);

function verifyResendSignature(req: Request): boolean {
  const secret = process.env.RESEND_WEBHOOK_SECRET || '';
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  const webhookId = req.header('svix-id') || '';
  const timestamp = req.header('svix-timestamp') || '';
  const signatures = req.header('svix-signature') || '';

  if (!secret || !rawBody || !webhookId || !timestamp || !signatures) return false;

  const timestampNumber = Number(timestamp);
  if (!Number.isFinite(timestampNumber) || Math.abs(Date.now() / 1000 - timestampNumber) > 300) {
    return false;
  }

  const encodedSecret = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  let secretBytes: Buffer;
  try {
    secretBytes = Buffer.from(encodedSecret, 'base64');
  } catch {
    return false;
  }
  if (!secretBytes.length) return false;

  const signedContent = Buffer.concat([
    Buffer.from(`${webhookId}.${timestamp}.`),
    rawBody,
  ]);
  const expected = crypto.createHmac('sha256', secretBytes).update(signedContent).digest();

  return signatures.split(' ').some((entry) => {
    const [version, encoded] = entry.split(',');
    if (version !== 'v1' || !encoded) return false;
    try {
      const actual = Buffer.from(encoded, 'base64');
      return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}

async function notifyAdministrator(event: {
  eventType: string;
  emailId: string | null;
  recipient: string | null;
  subject: string | null;
  eventId: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY || '';
  const adminEmail = process.env.ADMIN_ALERT_EMAIL || '';
  if (!apiKey || !adminEmail) {
    throw new Error('RESEND_API_KEY or ADMIN_ALERT_EMAIL is not configured.');
  }

  const details = [
    ['Event', event.eventType],
    ['Recipient', event.recipient || 'Not provided'],
    ['Subject', event.subject || 'Not provided'],
    ['Resend email ID', event.emailId || 'Not provided'],
    ['Webhook event ID', event.eventId],
  ];

  const html = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#111">
    <h2>AllTickets email delivery alert</h2>
    <p>A Resend email event needs administrator attention.</p>
    <table style="border-collapse:collapse;width:100%">
      ${details.map(([label, value]) => `<tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">${escapeHtml(label)}</td><td style="padding:8px;border:1px solid #ddd">${escapeHtml(value)}</td></tr>`).join('')}
    </table>
    <p style="color:#666;font-size:12px">This alert contains delivery metadata only; it does not include message contents.</p>
  </div>`;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'AllTickets Alerts <tickets@alltickets.store>',
      to: [adminEmail],
      subject: `[AllTickets] Email ${event.eventType.replace('email.', '')}`,
      html,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Resend alert request failed (${response.status}): ${detail.slice(0, 300)}`);
  }
}

export async function handleResendWebhook(req: Request, res: Response): Promise<void> {
  if (!process.env.RESEND_WEBHOOK_SECRET) {
    res.status(503).json({ error: 'Resend webhook signing secret is not configured.' });
    return;
  }
  if (!supabase) {
    res.status(503).json({ error: 'AllTickets database connection is not configured.' });
    return;
  }
  if (!verifyResendSignature(req)) {
    res.status( svixHeadersPresent(req) ? 401 : 400 ).json({ error: 'Invalid or missing Resend webhook signature.' });
    return;
  }

  const body = req.body || {};
  const eventId = req.header('svix-id') || '';
  const eventType = typeof body.type === 'string' ? body.type : '';
  const data = body.data && typeof body.data === 'object' ? body.data : {};
  if (!eventId || !eventType) {
    res.status(400).json({ error: 'Webhook event ID and type are required.' });
    return;
  }

  const recipients = Array.isArray(data.to)
    ? data.to.filter((value: unknown): value is string => typeof value === 'string').join(', ')
    : typeof data.to === 'string' ? data.to : null;
  const emailId = typeof data.email_id === 'string' ? data.email_id : null;
  const subject = typeof data.subject === 'string' ? data.subject : null;
  const safePayload = {
    type: eventType,
    created_at: body.created_at || null,
    data: {
      email_id: emailId,
      from: typeof data.from === 'string' ? data.from : null,
      to: recipients,
      subject,
      tags: Array.isArray(data.tags) ? data.tags : [],
      bounce: data.bounce || null,
      click: data.click || null,
    },
  };

  const { data: inserted, error } = await supabase
    .from('resend_webhook_events')
    .insert({
      event_id: eventId,
      event_type: eventType,
      email_id: emailId,
      recipient: recipients,
      subject,
      payload: safePayload,
    })
    .select('event_id')
    .maybeSingle();

  if (error) {
    if (error.code === '23505') {
      res.status(200).json({ received: true, duplicate: true });
      return;
    }
    console.error('[ResendWebhook] Could not persist event:', error.message);
    res.status(503).json({ error: 'Could not persist webhook event.' });
    return;
  }

  if (inserted && ALERT_EVENT_TYPES.has(eventType)) {
    try {
      await notifyAdministrator({ eventType, emailId, recipient: recipients, subject, eventId });
      await supabase.from('resend_webhook_events')
        .update({ alert_sent_at: new Date().toISOString(), alert_error: null })
        .eq('event_id', eventId);
    } catch (notificationError) {
      const message = notificationError instanceof Error ? notificationError.message : 'Unknown alert error';
      console.error('[ResendWebhook] Administrator alert failed:', message);
      await supabase.from('resend_webhook_events')
        .update({ alert_error: message.slice(0, 500) })
        .eq('event_id', eventId);
    }
  }

  res.status(200).json({ received: true, eventType });
}

function svixHeadersPresent(req: Request): boolean {
  return Boolean(req.header('svix-id') || req.header('svix-timestamp') || req.header('svix-signature'));
}
