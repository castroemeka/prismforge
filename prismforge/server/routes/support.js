const r = require('express').Router(); const { z } = require('zod'); const nodemailer = require('nodemailer'); const rl = require('express-rate-limit');
const TO = process.env.SUPPORT_EMAIL || 'prismforge977@gmail.com';
const limit = rl.rateLimit({ windowMs: 60 * 60000, limit: 5, message: { error: 'Too many messages. Please try again later.' } });
const mailer = () => nodemailer.createTransport({ host: process.env.SMTP_HOST || 'smtp.gmail.com', port: Number(process.env.SMTP_PORT || 465), secure: true, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
const clean = s => s.replace(/[\r\n]+/g, ' ').trim();
r.post('/support', limit, async (req, res) => {
  const b = z.object({ name: z.string().min(2).max(80), email: z.email(), subject: z.string().min(3).max(120), message: z.string().min(10).max(3000), website: z.string().max(0).optional() }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'Please fill every field (message at least 10 characters).' });
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return res.status(503).json({ error: 'Support email is not configured yet.' });
  const d = b.data;
  await mailer().sendMail({ from: `"Prismforge Support Form" <${process.env.SMTP_USER}>`, to: TO, replyTo: `"${clean(d.name)}" <${d.email}>`, subject: '[Prismforge] ' + clean(d.subject), text: `From: ${clean(d.name)} <${d.email}>\n\n${d.message}` });
  res.json({ ok: true });
});
module.exports = r;
