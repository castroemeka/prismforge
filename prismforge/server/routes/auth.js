const r = require('express').Router(); const { z } = require('zod'); const bcrypt = require('bcryptjs'); const jwt = require('jsonwebtoken'); const rl = require('express-rate-limit');
const { prisma, auth, pv } = require('../lib');
const limit = rl.rateLimit({ windowMs: 15 * 60000, limit: 10, message: { error: 'Too many attempts. Try again in 15 minutes.' } });
const sign = u => jwt.sign({ id: u.id, role: u.role, pv: pv(u) }, process.env.JWT_SECRET, { expiresIn: '2h' });
const pub = u => ({ id: u.id, name: u.name, email: u.email, phone: u.phone || '', role: u.role });
r.post('/auth/register', limit, async (req, res) => {
  const b = z.object({ name: z.string().min(2).max(80), email: z.email(), password: z.string().min(10).max(72), phone: z.string().max(20).optional(), role: z.enum(['VOTER', 'ORGANIZER']).default('VOTER') }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'Check your details. Password needs at least 10 characters.' });
  const email = b.data.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) return res.status(409).json({ error: 'Email already registered' });
  const u = await prisma.user.create({ data: { name: b.data.name, email, phone: b.data.phone, role: b.data.role, passwordHash: await bcrypt.hash(b.data.password, 12) } });
  res.status(201).json({ token: sign(u), user: pub(u) });
});
r.post('/auth/login', limit, async (req, res) => {
  const u = await prisma.user.findUnique({ where: { email: String(req.body.email || '').toLowerCase() } });
  const ok = u && await bcrypt.compare(String(req.body.password || ''), u.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Incorrect email or password' });
  res.json({ token: sign(u), user: pub(u) });
});
r.get('/me', auth, async (req, res) => res.json({ user: pub(await prisma.user.findUnique({ where: { id: req.user.id } })) }));
r.patch('/me', auth, async (req, res) => {
  const b = z.object({ name: z.string().min(2).max(80).optional(), phone: z.string().max(20).optional() }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'Check your name and phone number' });
  res.json({ user: pub(await prisma.user.update({ where: { id: req.user.id }, data: b.data })) });
});
r.post('/auth/change-password', limit, auth, async (req, res) => {
  const b = z.object({ current: z.string().max(100), next: z.string().min(10).max(72) }).safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'New password needs at least 10 characters' });
  const u = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!(await bcrypt.compare(b.data.current, u.passwordHash))) return res.status(400).json({ error: 'Current password is incorrect' });
  const nu = await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(b.data.next, 12) } });
  res.json({ ok: true, token: sign(nu) }); // other devices are signed out
});
module.exports = r;
