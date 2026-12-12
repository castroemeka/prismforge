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
router.patch('/contests/:id/suspend', async (req, res) => {
  if (typeof req.body.suspended !== 'boolean') return res.status(400).json({ error: 'Invalid request' });
  res.json({ ok: !!(await prisma.contest.update({ where: { id: req.params.id }, data: { suspended: req.body.suspended } })) });
});
module.exports = router;
