import { DigitalTicket, Order, VipRequestRecord } from '../types';
import { formatPrice, formatDateTime } from '../lib/formatters.js';

const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const FROM_EMAIL = 'AllTickets <tickets@alltickets.store>';

export function isEmailServiceConfigured(): boolean {
  return Boolean(RESEND_API_KEY);
}

async function dispatchEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ success: boolean; providerId?: string; simulated: boolean }> {
  if (RESEND_API_KEY) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: FROM_EMAIL,
          to: [params.to],
          subject: params.subject,
          html: params.html,
        }),
      });
      const data: any = await res.json();
      if (res.ok) {
        return { success: true, providerId: data.id, simulated: false };
      }
      console.error('[EmailService] Resend rejected send:', data);
    } catch (err) {
      console.error('[EmailService] Failed to send Resend email:', err);
    }
  }
  console.log(`[EmailService] Unconfigured fallback (not delivered externally) -> ${params.to} | ${params.subject}`);
  return { success: false, simulated: true };
}

export async function sendOrderConfirmationEmail(params: {
  order: Order;
  tickets: DigitalTicket[];
  toEmail: string;
  toName: string;
}): Promise<{ success: boolean; providerId?: string; simulated: boolean }> {
  const { order, tickets, toEmail, toName } = params;

  const html = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"></head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111111; line-height: 1.5; padding: 24px; max-width: 600px; margin: 0 auto;">
      <div style="border-bottom: 2px solid #315EFB; padding-bottom: 16px; margin-bottom: 24px;">
        <h1 style="font-size: 24px; margin: 0; font-weight: 800; color: #111111;">AllTickets<span style="color: #315EFB;">.store</span></h1>
        <p style="font-size: 13px; color: #717171; margin: 4px 0 0 0;">Official Digital Pass Confirmation · Booking Ref: ${order.orderNumber}</p>
      </div>

      <p style="font-size: 15px;">Dear ${toName},</p>
      <p style="font-size: 14px; color: #4B5563;">Your payment has been verified and confirmed. Below are your event access passes:</p>

      <div style="background-color: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 12px; padding: 18px; margin: 20px 0;">
        <h2 style="font-size: 18px; margin: 0 0 8px 0; font-weight: 700;">${order.eventTitle}</h2>
        <p style="font-size: 13px; margin: 0 0 4px 0; color: #374151;"><strong>Date & Time:</strong> ${formatDateTime(order.eventDate)}</p>
        <p style="font-size: 13px; margin: 0; color: #374151;"><strong>Venue:</strong> ${order.venueName} · ${order.city}, ${order.country}</p>
      </div>

      <h3 style="font-size: 15px; margin: 24px 0 12px 0;">Your Digital Passes (${tickets.length})</h3>
      ${tickets
        .map(
          t => `
        <div style="border: 1px solid #E5E7EB; border-radius: 8px; padding: 12px; margin-bottom: 12px; background: #ffffff;">
          <div style="display: flex; justify-content: space-between; font-size: 13px;">
            <span><strong>Ticket:</strong> ${t.ticketNumber}</span>
            <span style="color: #315EFB; font-weight: 600;">${t.ticketTypeName}</span>
          </div>
          <p style="font-size: 12px; color: #6B7280; margin: 4px 0 0 0;">Access: ${t.seatInfo || 'General Admission'}</p>
        </div>
      `
        )
        .join('')}

      <div style="margin-top: 24px; border-top: 1px solid #E5E7EB; padding-top: 16px; font-size: 13px; color: #6B7280;">
        <p style="margin: 0;">Total Paid: <strong>${formatPrice(order.totalCents, order.currency)}</strong> (including service fees)</p>
        <p style="margin: 8px 0 0 0;">You can access your scannable passes anytime in your <a href="https://alltickets.store" style="color: #315EFB;">AllTickets Wallet</a>.</p>
      </div>
    </body>
    </html>
  `;

  return dispatchEmail({
    to: toEmail,
    subject: `Tickets Confirmed: ${order.eventTitle} (#${order.orderNumber})`,
    html,
  });
}

export async function sendTransferNotificationEmail(params: {
  ticket: DigitalTicket;
  fromName: string;
  toEmail: string;
  toName: string;
}) {
  return dispatchEmail({
    to: params.toEmail,
    subject: `Ticket Transfer: ${params.ticket.eventTitle} from ${params.fromName}`,
    html: `<p>Hello ${params.toName},</p><p>${params.fromName} has transferred digital ticket #${params.ticket.ticketNumber} to you for ${params.ticket.eventTitle}.</p>`,
  });
}

export async function sendPaymentInstructionsEmail(params: {
  toEmail: string;
  toName: string;
  requestId: string;
  methodLabel: string;
  instructions: string;
  amountFormatted: string;
}) {
  return dispatchEmail({
    to: params.toEmail,
    subject: `AllTickets Payment Instructions (${params.methodLabel}) · Ref ${params.requestId}`,
    html: `<p>Hello ${params.toName},</p><p>Official payment instructions for your order (${params.amountFormatted}) via <strong>${params.methodLabel}</strong>:</p><pre style="background:#f8fafc;padding:12px;border-radius:8px;">${params.instructions}</pre><p>Target ticket delivery is within one hour after payment verification and confirmed ticket availability. This is a target, not a guarantee.</p>`,
  });
}

export async function sendPaymentStatusEmail(params: {
  toEmail: string;
  toName: string;
  subject: string;
  body: string;
}) {
  return dispatchEmail({
    to: params.toEmail,
    subject: params.subject,
    html: `<p>Hello ${params.toName},</p><p>${params.body}</p>`,
  });
}

export async function sendVipRequestUpdateEmail(params: {
  vipRequest: VipRequestRecord;
}) {
  const { vipRequest } = params;
  return dispatchEmail({
    to: vipRequest.applicantEmail,
    subject: `VIP Approval Certificate Update: ${vipRequest.celebrityName} (${vipRequest.status.replaceAll('_', ' ')})`,
    html: `<p>Hello ${vipRequest.applicantName},</p><p>Your request for a <strong>${vipRequest.celebrityName} — VIP Approval Certificate</strong> is now: <strong>${vipRequest.status.replaceAll('_', ' ')}</strong>.</p>${vipRequest.adminNote ? `<p>Concierge note: ${vipRequest.adminNote}</p>` : ''}`,
  });
}

export async function sendPasswordResetEmail(params: {
  toEmail: string;
  toName: string;
  resetToken: string;
}) {
  const appUrl = process.env.APP_URL || 'https://alltickets.store';
  return dispatchEmail({
    to: params.toEmail,
    subject: 'AllTickets.store Password Reset Request',
    html: `<p>Hello ${params.toName},</p><p>Use this single-use reset code within 30 minutes to reset your AllTickets password:</p><p style="font-family:monospace;background:#f8fafc;padding:12px;border-radius:8px;word-break:break-all;">${params.resetToken}</p><p>If you did not request this reset on ${appUrl}, ignore this email.</p>`,
  });
}
