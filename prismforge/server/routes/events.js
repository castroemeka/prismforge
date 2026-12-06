const r = require('express').Router(); const { z } = require('zod');
const { prisma, auth, role, slugify, FEE } = require('../lib');
r.get('/events', async (_q, res) => {
  const ev = await prisma.event.findMany({ where: { status: 'PUBLISHED' }, include: { ticketTypes: true }, orderBy: { startsAt: 'asc' }, take: 60 });
  res.json({ events: ev.map(e => ({ id: e.id, slug: e.slug, title: e.title, venue: e.venue, startsAt: e.startsAt, ticketTypeId: e.ticketTypes[0]?.id, minPrice: Math.min(...e.ticketTypes.map(t => t.price), Infinity) === Infinity ? 0 : Math.min(...e.ticketTypes.map(t => t.price)) })) });
});
r.get('/events/:slug', async (q, res) => {
  const e = await prisma.event.findUnique({ where: { slug: q.params.slug }, include: { ticketTypes: { select: { id: true, name: true, price: true, quantity: true, sold: true } } } });
  e && e.status === 'PUBLISHED' ? res.json({ event: e }) : res.status(404).json({ error: 'Event not found' });
});
r.post('/events', auth, role('ORGANIZER', 'ADMIN'), async (req, res) => {
  const b = z.object({ title: z.string().min(3).max(120), venue: z.string().min(2).max(120), startsAt: z.coerce.date(), price: z.coerce.number().int().min(0).max(10000000), quantity: z.coerce.number().int().min(1).max(100000).default(500), acceptedTerms: z.literal(true), termsVersion: z.string() }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'You must accept the Terms and the 10% service charge, and fill all fields correctly.' });
  const d = b.data; if (d.startsAt < new Date()) return res.status(400).json({ error: 'Event date must be in the future' });
  const e = await prisma.event.create({ data: { slug: slugify(d.title), title: d.title, venue: d.venue, startsAt: d.startsAt, termsVersion: d.termsVersion, termsAcceptedAt: new Date(), organizerId: req.user.id, ticketTypes: { create: [{ name: 'General', price: d.price, quantity: d.quantity }] } } });
  res.status(201).json({ event: e, serviceChargePercent: FEE() });
});
r.get('/organizer/events', auth, role('ORGANIZER', 'ADMIN'), async (req, res) => {
  const ev = await prisma.event.findMany({ where: { organizerId: req.user.id }, include: { ticketTypes: true }, orderBy: { startsAt: 'desc' } });
  res.json({ events: ev.map(e => ({ id: e.id, title: e.title, startsAt: e.startsAt, status: e.status, sold: e.ticketTypes.reduce((s, t) => s + t.sold, 0) })) });
});
r.get('/organizer/overview', auth, role('ORGANIZER', 'ADMIN'), async (req, res) => {
  const where = { status: 'PAID', event: { organizerId: req.user.id } };
  const o = await prisma.order.aggregate({ where, _sum: { amount: true, serviceFee: true, quantity: true } });
  const gross = o._sum.amount || 0, fee = o._sum.serviceFee || 0;
  res.json({ grossRevenue: gross, serviceCharge: fee, netRevenue: gross - fee, ticketsSold: o._sum.quantity || 0, events: await prisma.event.count({ where: { organizerId: req.user.id } }) });
});
module.exports = r;
