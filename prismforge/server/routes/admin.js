// Admin API (ADMIN role only). Matches prisma/schema.prisma.
const router = require('express').Router();
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

function auth(req, res, next) {
  const t = (req.get('authorization') || '').replace('Bearer ', '');
  try { req.user = jwt.verify(t, process.env.JWT_SECRET); next(); } catch { res.status(401).json({ error: 'Login required' }); }
}
const adminOnly = (req, res, next) => req.user?.role === 'ADMIN' ? next() : res.status(403).json({ error: 'Admins only' });
router.use(auth, adminOnly);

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
module.exports = router;
