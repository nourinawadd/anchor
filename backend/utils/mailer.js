// Transactional email via Brevo's REST API (free tier: 300/day).
// No SDK — one endpoint, plain fetch. Without BREVO_API_KEY (local dev, tests)
// sends are skipped and logged so auth flows still work end-to-end.
import logger from './logger.js';
import { verificationEmailHtml, passwordResetEmailHtml, contactAckEmailHtml } from './emailTemplates.js';

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

const sender = () => ({
  name:  'Anchor',
  email: process.env.BREVO_SENDER || 'anchorr26@gmail.com',
});

/**
 * Send the 6-digit verification code. Returns true if Brevo accepted the send.
 * Never throws — a mail outage must not fail the register/resend request; the
 * user can always tap "resend code".
 */
export async function sendVerificationEmail(to, code) {
  if (!process.env.BREVO_API_KEY) {
    logger.warn({ to }, 'BREVO_API_KEY not set — verification email skipped');
    return false;
  }
  try {
    const res = await fetch(BREVO_URL, {
      method:  'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender:  sender(),
        to:      [{ email: to }],
        subject: `${code} is your Anchor verification code`,
        htmlContent: verificationEmailHtml(code),
      }),
    });
    if (!res.ok) {
      logger.error({ to, status: res.status, body: await res.text() }, 'Brevo send failed');
      return false;
    }
    return true;
  } catch (err) {
    logger.error({ to, err: err.message }, 'Brevo send threw');
    return false;
  }
}

/**
 * Send the 6-digit password-reset code. Same contract as
 * sendVerificationEmail: returns true on accepted send, never throws, and is a
 * no-op (logged) when BREVO_API_KEY is unset so the reset flow still works
 * end-to-end in local dev and tests.
 */
export async function sendPasswordResetEmail(to, code) {
  if (!process.env.BREVO_API_KEY) {
    logger.warn({ to }, 'BREVO_API_KEY not set — password reset email skipped');
    return false;
  }
  try {
    const res = await fetch(BREVO_URL, {
      method:  'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender:  sender(),
        to:      [{ email: to }],
        subject: `${code} is your Anchor password reset code`,
        htmlContent: passwordResetEmailHtml(code),
      }),
    });
    if (!res.ok) {
      logger.error({ to, status: res.status, body: await res.text() }, 'Brevo reset send failed');
      return false;
    }
    return true;
  } catch (err) {
    logger.error({ to, err: err.message }, 'Brevo reset send threw');
    return false;
  }
}

const APP_STORE_URL = process.env.APP_STORE_URL || 'https://apps.apple.com/app/id6772034776';
const CONTACT_TO     = process.env.CONTACT_TO || process.env.BREVO_SENDER || 'anchorr26@gmail.com';

/**
 * Landing-page contact form: emails the team the visitor's message, with
 * replyTo set to the visitor so a plain "reply" reaches them. Best-effort.
 */
export async function sendContactEmail({ topic, name, email, message }) {
  if (!process.env.BREVO_API_KEY) {
    logger.warn({ email }, 'BREVO_API_KEY not set — contact email skipped');
    return false;
  }
  const esc = (s) => String(s || '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
  try {
    const res = await fetch(BREVO_URL, {
      method:  'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender:  sender(),
        to:      [{ email: CONTACT_TO }],
        replyTo: { email, name: name || email },
        subject: `New Anchor message: ${esc(topic)}`,
        htmlContent: `
          <div style="font-family:-apple-system,'Segoe UI',Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f1e27;">
            <h2 style="margin:0 0 16px;font-size:18px;">New message from the Anchor site</h2>
            <p style="margin:0 0 6px;font-size:14px;"><strong>Topic:</strong> ${esc(topic)}</p>
            <p style="margin:0 0 6px;font-size:14px;"><strong>Name:</strong> ${esc(name) || 'Not provided'}</p>
            <p style="margin:0 0 16px;font-size:14px;"><strong>Email:</strong> ${esc(email)}</p>
            <div style="background:#f2f5f7;border:1px solid #d4e0e8;border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.7;white-space:pre-wrap;">${esc(message)}</div>
            <p style="margin:16px 0 0;font-size:12px;color:#7a909c;">Reply directly to this email to respond to ${esc(email)}.</p>
          </div>`,
      }),
    });
    if (!res.ok) {
      logger.error({ email, status: res.status, body: await res.text() }, 'Brevo contact send failed');
      return false;
    }
    return true;
  } catch (err) {
    logger.error({ email, err: err.message }, 'Brevo contact send threw');
    return false;
  }
}

/**
 * Confirmation auto-reply to whoever submitted the contact form, so they get an
 * acknowledgement instead of silence. Best-effort; never throws.
 */
export async function sendContactAckEmail(to, name) {
  if (!process.env.BREVO_API_KEY) {
    logger.warn({ to }, 'BREVO_API_KEY not set — contact ack email skipped');
    return false;
  }
  const greeting = name ? `Hi ${String(name).replace(/[<>&]/g, '')},` : 'Hi there,';
  try {
    const res = await fetch(BREVO_URL, {
      method:  'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender:  sender(),
        to:      [{ email: to }],
        replyTo: { email: CONTACT_TO, name: 'Anchor' },
        subject: 'Thanks for reaching out to Anchor',
        htmlContent: contactAckEmailHtml({ greeting, appStoreUrl: APP_STORE_URL, contactTo: CONTACT_TO }),
      }),
    });
    if (!res.ok) {
      logger.error({ to, status: res.status, body: await res.text() }, 'Brevo contact ack failed');
      return false;
    }
    return true;
  } catch (err) {
    logger.error({ to, err: err.message }, 'Brevo contact ack threw');
    return false;
  }
}
