const r = require('express').Router(); const crypto = require('crypto'); const { z } = require('zod'); const rl = require('express-rate-limit');
const { prisma, auth, paystack, ref, FEE } = require('../lib');
const CHANNELS = ['card', 'bank', 'bank_transfer', 'ussd', 'qr', 'mobile_money']; // all processed on Paystack's hosted page: card data never touches our server
const initLimit = rl.rateLimit({ windowMs: 10 * 60000, limit: 12, message: { error: 'Too many payment attempts. Please wait a few minutes.' } });
// A leftover localhost callback URL would send paying customers to a page that cannot open, so on a live site it is ignored.
const cb = () => { const u = process.env.PAYSTACK_CALLBACK_URL; return u && !(process.env.NODE_ENV === 'production' && /localhost|127\.0\.0\.1/.test(u)) ? u : (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '') + '/api/payments/callback'; };
const init = (email, amount, reference, metadata) => paystack('/transaction/initialize', { email, amount: amount * 100, currency: 'NGN', reference, callback_url: cb(), channels: CHANNELS, metadata });

const checkLimit = rl.rateLimit({ windowMs: 10 * 60000, limit: 30 });
r.post('/payments/vote/initialize', initLimit, async (req, res) => {
  const b = z.object({ contestantId: z.string().min(5).max(40), quantity: z.coerce.number().int().min(1).max(1000), email: z.email(), pf_hp: z.string().max(0).optional() }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'Check the number of votes and your email' }); // "pf_hp" is a honeypot: bots fill it
  const c = await prisma.contestant.findUnique({ where: { id: b.data.contestantId }, include: { contest: true } });
  const now = new Date(); if (!c || c.contest.draft || c.contest.suspended || now < c.contest.startsAt || now > c.contest.endsAt) return res.status(400).json({ error: 'Voting is not open for this contestant' });
  const amount = c.contest.pricePerVote * b.data.quantity, reference = ref('VOTE'); // price comes from the database, never the browser
  await prisma.voteTransaction.create({ data: { reference, email: b.data.email.toLowerCase(), quantity: b.data.quantity, amount, contestantId: c.id, ip: req.ip } });
  const p = await init(b.data.email, amount, reference, { kind: 'vote', contestantId: c.id });
  res.json({ authorizationUrl: p.authorization_url, reference, amount });
});

r.post('/payments/ticket/initialize', initLimit, auth, async (req, res) => {
  const b = z.object({ ticketTypeId: z.string().min(5).max(40), quantity: z.coerce.number().int().min(1).max(10) }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'Choose a ticket and quantity (max 10)' });
  const t = await prisma.ticketType.findUnique({ where: { id: b.data.ticketTypeId }, include: { event: true } }); const u = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!t || t.event.status !== 'PUBLISHED' || t.event.startsAt < new Date()) return res.status(400).json({ error: 'Tickets are not on sale' });
  // hold stock for checkouts started in the last 30 minutes
  const held = await prisma.order.aggregate({ where: { ticketTypeId: t.id, status: 'PENDING', createdAt: { gt: new Date(Date.now() - 30 * 60000) } }, _sum: { quantity: true } });
  if (t.quantity - t.sold - (held._sum.quantity || 0) < b.data.quantity) return res.status(409).json({ error: 'Not enough tickets left' });
  const amount = t.price * b.data.quantity, reference = ref('TIX');
  await prisma.order.create({ data: { reference, email: u.email, quantity: b.data.quantity, amount, serviceFee: Math.round(amount * FEE() / 100), userId: u.id, eventId: t.eventId, ticketTypeId: t.id } });
  const p = await init(u.email, amount, reference, { kind: 'ticket' });
  res.json({ authorizationUrl: p.authorization_url, reference, amount });
});

// Confirms with Paystack, checks status + currency + exact amount, then settles ONCE (the PENDING->PAID update only succeeds for one caller).
async function finalize(reference) {
  const v = await prisma.voteTransaction.findUnique({ where: { reference } }); const o = v ? null : await prisma.order.findUnique({ where: { reference } });
  const rec = v || o; if (!rec) return { status: 'unknown' }; if (rec.status === 'PAID') return { status: 'paid', kind: v ? 'vote' : 'ticket' };
  const d = await paystack('/transaction/verify/' + encodeURIComponent(reference));
  if (d.status !== 'success' || d.currency !== 'NGN' || d.amount !== rec.amount * 100) { if (d.status === 'failed') await (v ? prisma.voteTransaction : prisma.order).updateMany({ where: { reference, status: 'PENDING' }, data: { status: 'FAILED' } }); return { status: d.status === 'success' ? 'mismatch' : 'failed' }; }
  await prisma.$transaction(async tx => {
    if (v) { const n = await tx.voteTransaction.updateMany({ where: { reference, status: { not: 'PAID' } }, data: { status: 'PAID' } }); if (n.count) await tx.contestant.update({ where: { id: v.contestantId }, data: { votes: { increment: v.quantity } } }); }
    else { const n = await tx.order.updateMany({ where: { reference, status: { not: 'PAID' } }, data: { status: 'PAID' } }); if (n.count) { await tx.ticketType.update({ where: { id: o.ticketTypeId }, data: { sold: { increment: o.quantity } } }); await tx.ticket.createMany({ data: Array.from({ length: o.quantity }, () => ({ code: 'PF-' + crypto.randomBytes(8).toString('hex').toUpperCase(), orderId: o.id, ticketTypeId: o.ticketTypeId })) }); } }
  });
  return { status: 'paid', kind: v ? 'vote' : 'ticket' };
}
r.post('/payments/verify', checkLimit, async (req, res) => { const reference = String(req.body.reference || '').slice(0, 80); res.json(await finalize(reference)); });
r.get('/payments/callback', async (req, res) => { const reference = String(req.query.reference || req.query.trxref || '').slice(0, 80); let s = { status: 'failed' }; try { s = await finalize(reference); } catch {} res.redirect(s.kind === 'ticket' ? '/dashboard.html' : `/vote-payment.html?reference=${encodeURIComponent(reference)}&status=${s.status}`); });
r.post('/payments/webhook', async (req, res) => {
  const sig = Buffer.from(req.get('x-paystack-signature') || '', 'hex'), exp = crypto.createHmac('sha512', process.env.PAYSTACK_SECRET_KEY).update(req.rawBody || '').digest();
  if (sig.length !== exp.length || !crypto.timingSafeEqual(sig, exp)) return res.sendStatus(401);
  if (req.body.event === 'charge.success') { try { await finalize(req.body.data.reference); } catch (e) { return res.sendStatus(500); } }
  if (String(req.body.event).startsWith('transfer.')) { try { await require('./payouts').sync(req.body.data.reference); } catch (e) { return res.sendStatus(500); } }
  res.sendStatus(200);
});
module.exports = r;
