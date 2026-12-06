const r = require('express').Router(); const QR = require('qrcode');
const { prisma, auth, role } = require('../lib');
r.get('/my/tickets', auth, async (req, res) => res.json({ tickets: await prisma.ticket.findMany({ where: { order: { userId: req.user.id, status: 'PAID' } }, include: { ticketType: true, order: { include: { event: true } } }, orderBy: { id: 'desc' } }) }));
r.get('/tickets/:code/qr', auth, async (req, res) => {
  const t = await prisma.ticket.findUnique({ where: { code: req.params.code }, include: { order: true } });
  if (!t || t.order.userId !== req.user.id) return res.status(404).json({ error: 'Ticket not found' });
  res.json({ qr: await QR.toDataURL(t.code, { width: 320, margin: 2 }) });
});
r.post('/tickets/scan', auth, role('ORGANIZER', 'ADMIN'), async (req, res) => { // atomic: a ticket can be admitted only once
  const code = String(req.body.code || '').slice(0, 40);
  const t = await prisma.ticket.findUnique({ where: { code }, include: { order: { include: { event: true } } } });
  if (!t || (req.user.role !== 'ADMIN' && t.order.event.organizerId !== req.user.id)) return res.status(404).json({ valid: false, error: 'Ticket not found for your events' });
  const n = await prisma.ticket.updateMany({ where: { code, status: 'VALID' }, data: { status: 'USED', scannedAt: new Date() } });
  res.json(n.count ? { valid: true, message: 'Admit one' } : { valid: false, error: 'Already used' });
});
module.exports = r;
