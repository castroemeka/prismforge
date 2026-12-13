// Admin API (ADMIN role only). Matches prisma/schema.prisma.
const router = require('express').Router();
const { prisma, auth, role } = require('../lib');
router.use(auth, role('ADMIN'));

router.get('/overview', async (_q, r) => {
  const [users, events, orders, votes] = await Promise.all([prisma.user.count(), prisma.event.count(), prisma.order.count(), prisma.voteTransaction.count({ where: { status: 'PAID' } })]);
  r.json({ users, events, orders, votes, serviceChargePercent: Number(process.env.SERVICE_CHARGE_PERCENT || 10) });
});
router.get('/users', async (_q, r) => r.json({ users: await prisma.user.findMany({ select: { id: true, name: true, email: true, role: true, createdAt: true }, take: 200, orderBy: { createdAt: 'desc' } }) }));
router.get('/events', async (_q, r) => r.json({ events: await prisma.event.findMany({ select: { id: true, title: true, status: true, startsAt: true, organizer: { select: { email: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }) }));
router.patch('/events/:id/status', async (req, res) => {
  const status = String(req.body.status || '');
  if (!['DRAFT', 'PUBLISHED', 'SUSPENDED'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  res.json({ event: await prisma.event.update({ where: { id: req.params.id }, data: { status } }) });
});
router.get('/contests', async (_q, r) => {
  const list = await prisma.contest.findMany({ select: { id: true, slug: true, title: true, draft: true, suspended: true, startsAt: true, endsAt: true, organizerId: true }, orderBy: { startsAt: 'desc' }, take: 200 });
  const users = await prisma.user.findMany({ where: { id: { in: list.map(c => c.organizerId) } }, select: { id: true, email: true } });
  r.json({ contests: list.map(c => ({ ...c, organizer: users.find(u => u.id === c.organizerId)?.email || '' })) });
});
// Votes only change through payments: Paystack-confirmed ones add votes, reversed fraudulent ones remove them. There is no free-form editing.
router.get('/contests/:id/votes', async (req, res) => {
  const people = await prisma.contestant.findMany({ where: { contestId: req.params.id }, select: { id: true, name: true, votes: true } });
  const ids = people.map(p => p.id), name = id => people.find(p => p.id === id)?.name;
  const tx = (status, take) => prisma.voteTransaction.findMany({ where: { contestantId: { in: ids }, status: { in: status } }, orderBy: { createdAt: 'desc' }, take });
  const [paid, open, log] = await Promise.all([tx(['PAID'], 200), tx(['PENDING', 'FAILED'], 100),
    prisma.voteAdjustment.findMany({ where: { contestantId: { in: ids } }, orderBy: { createdAt: 'desc' }, take: 50 })]);
  const row = t => ({ id: t.id, reference: t.reference, email: t.email, quantity: t.quantity, amount: t.amount, status: t.status, at: t.createdAt, contestant: name(t.contestantId) });
  res.json({ contestants: people.sort((a, b) => b.votes - a.votes), paid: paid.map(row), unconfirmed: open.map(row),
    log: log.map(l => ({ kind: l.kind, contestant: name(l.contestantId), quantity: l.quantity, reference: l.reference, reason: l.reason, at: l.createdAt })) });
});
const z = require('zod').z;
const mail = (to, subject, text) => require('nodemailer').createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 465), secure: Number(process.env.SMTP_PORT || 465) === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
  .sendMail({ from: `"Prismforge" <${process.env.SMTP_USER}>`, to, subject, text });
// Reverse one fraudulent paid transaction: its votes are removed and it can never be counted again.
router.post('/transactions/:id/reverse', async (req, res) => {
  const p = z.object({ reason: z.string().trim().min(5).max(300) }).safeParse(req.body); if (!p.success) return res.status(400).json({ error: 'Enter a reason of at least 5 characters' });
  const t = await prisma.voteTransaction.findUnique({ where: { id: req.params.id }, include: { contestant: { include: { contest: { select: { title: true, organizerId: true } } } } } });
  if (!t) return res.status(404).json({ error: 'Transaction not found' });
  await prisma.$transaction(async x => {
    if (!(await x.voteTransaction.updateMany({ where: { id: t.id, status: 'PAID' }, data: { status: 'REVERSED' } })).count) throw Object.assign(new Error('Only paid transactions can be reversed'), { status: 400 });
    if (!(await x.contestant.updateMany({ where: { id: t.contestantId, votes: { gte: t.quantity } }, data: { votes: { decrement: t.quantity } } })).count) throw Object.assign(new Error('The contestant has fewer votes than this transaction'), { status: 400 });
    await x.voteAdjustment.create({ data: { contestantId: t.contestantId, adminId: req.user.id, kind: 'REMOVED', reference: t.reference, quantity: t.quantity, reason: p.data.reason } });
  });
  try { const o = await prisma.user.findUnique({ where: { id: t.contestant.contest.organizerId }, select: { email: true } });
    await mail(o.email, `Votes removed from ${t.contestant.contest.title}`, `${t.quantity} vote(s) were removed from ${t.contestant.name} in "${t.contestant.contest.title}" because the payment (${t.reference}) was found to be fraudulent.\nReason: ${p.data.reason}\n\nIf you disagree, reply to this email.`);
  } catch (e) { console.error('Organizer notice failed', e.message); }
  res.json({ ok: true });
});
// Manual credit by the platform owner when a real payment could not be verified automatically. Always logged with who, why and the payment reference.
router.post('/contestants/:id/credit-votes', async (req, res) => {
  const p = z.object({ quantity: z.number().int().min(1).max(5000), reference: z.string().trim().regex(/^[\w.=-]{3,60}$/), reason: z.string().trim().min(5).max(300), paymentReceived: z.boolean() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'Enter 1–5000 votes, the payment reference (letters and numbers) and a reason of at least 5 characters' });
  const c = await prisma.contestant.findUnique({ where: { id: req.params.id }, include: { contest: { select: { pricePerVote: true } } } });
  if (!c) return res.status(404).json({ error: 'Contestant not found' });
  if (await prisma.voteTransaction.findUnique({ where: { reference: p.data.reference } })) return res.status(409).json({ error: 'That reference is already a payment on the site. Use "Recover a missed payment" instead.' });
  const reference = 'MANUAL-' + p.data.reference.toUpperCase();
  try { await prisma.$transaction(async x => {
    await x.voteTransaction.create({ data: { reference, email: 'manual-credit@prismforge', quantity: p.data.quantity, amount: p.data.paymentReceived ? p.data.quantity * c.contest.pricePerVote : 0, status: 'PAID', contestantId: c.id } }); // the unique reference stops the same payment being credited twice
    await x.contestant.update({ where: { id: c.id }, data: { votes: { increment: p.data.quantity } } });
    await x.voteAdjustment.create({ data: { contestantId: c.id, adminId: req.user.id, kind: 'MANUAL_ADD', reference, quantity: p.data.quantity, reason: p.data.reason } });
  }); } catch (e) { if (e.code === 'P2002') return res.status(409).json({ error: 'That reference has already been credited' }); throw e; }
  res.json({ ok: true });
});
// Credit a payment Paystack confirmed but we were never told about. Paystack is asked directly, so only real, matching payments count.
router.post('/payments/recover', async (req, res) => {
  const reference = String(req.body.reference || '').trim().slice(0, 80), before = await prisma.voteTransaction.findUnique({ where: { reference } });
  if (!before) return res.status(404).json({ error: 'No vote payment with that reference' });
  const r = await require('./payments').finalize(reference);
  if (r.status === 'paid' && before.status !== 'PAID') await prisma.voteAdjustment.create({ data: { contestantId: before.contestantId, adminId: req.user.id, kind: 'RECOVERED', reference, quantity: before.quantity, reason: 'Paystack confirmed the payment' } });
  res.json({ status: r.status, message: { paid: 'Payment confirmed. Votes are counted.', failed: 'Paystack does not show a successful payment for this reference.', mismatch: 'The amount paid does not match. Votes were not added.', reversed: 'This payment was reversed as fraud and cannot be counted.' }[r.status] || 'Unknown reference' });
});
router.patch('/contests/:id/suspend', async (req, res) => {
  if (typeof req.body.suspended !== 'boolean') return res.status(400).json({ error: 'Invalid request' });
  res.json({ ok: !!(await prisma.contest.update({ where: { id: req.params.id }, data: { suspended: req.body.suspended } })) });
});
module.exports = router;
