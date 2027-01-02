import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { sendVerificationEmail, sendPasswordResetEmail, sendContactAckEmail } from '../utils/mailer.js';

const PICTURES = ['bottle-day', 'bottle-night', 'logo-day', 'logo-night'];

describe('email pictures', () => {
  it('can be loaded by mail apps', async () => {
    const app = createApp();
    for (const name of PICTURES) {
      const res = await request(app).get(`/email/${name}.png`).expect(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    }
  });

  it('serves nothing else', async () => {
    const app = createApp();
    await request(app).get('/email/').expect(404);
    await request(app).get('/email/../../.env.example').expect(404);
  });
});

describe('the three emails', () => {
  let sent;
  beforeEach(() => {
    sent = [];
    process.env.BREVO_API_KEY = 'test';
    vi.stubGlobal('fetch', async (url, options) => { sent.push(JSON.parse(options.body)); return { ok: true }; });
  });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.BREVO_API_KEY; });

  it('put the code in, one number a box', async () => {
    expect(await sendVerificationEmail('a@example.test', '418206')).toBe(true);
    expect(await sendPasswordResetEmail('a@example.test', '730945')).toBe(true);
    for (const [i, code] of ['418206', '730945'].entries()) {
      const text = sent[i].htmlContent.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, '');
      expect(text).toContain(code);
      expect(sent[i].htmlContent).not.toMatch(/undefined|\[object|NaN/);
    }
  });

  it('answer the contact form without letting a name add HTML', async () => {
    expect(await sendContactAckEmail('a@example.test', 'Alex <b>')).toBe(true);
    expect(await sendContactAckEmail('a@example.test', '')).toBe(true);
    for (const mail of sent) expect(mail.htmlContent).not.toMatch(/undefined|\[object|NaN|Alex <b>/);
  });
});
