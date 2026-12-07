const r = require('express').Router();
const crypto = require('crypto');
const { z } = require('zod');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rl = require('express-rate-limit');
const { prisma, auth } = require('../lib');

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.JWT_SECRET) {
  console.warn('Warning: JWT_SECRET is not set. Using an ephemeral secret; set JWT_SECRET in Render Environment for persistent tokens.');
}

const limit = rl.rateLimit({
  windowMs: 15 * 60000,
  limit: 10,
  message: { error: 'Too many attempts. Try again in 15 minutes.' }
});

const sign = u => jwt.sign({ id: u.id, role: u.role }, JWT_SECRET, { expiresIn: '2h' });
const pub = u => ({ id: u.id, name: u.name, email: u.email, role: u.role });

r.post('/auth/register', limit, async (req, res, next) => {
  try {
    const b = z.object({
      name: z.string().min(2).max(80),
      email: z.string().email(),
      password: z.string().min(10).max(100),
      phone: z.string().max(20).optional(),
      role: z.enum(['VOTER', 'ORGANIZER']).default('VOTER')
    }).safeParse(req.body);

    if (!b.success) {
      return res.status(400).json({ error: 'Check your details. Password needs at least 10 characters.' });
    }

    const email = b.data.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { email } })) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const u = await prisma.user.create({
      data: {
        name: b.data.name,
        email,
        phone: b.data.phone,
        role: b.data.role,
        passwordHash: await bcrypt.hash(b.data.password, 12)
      }
    });

    res.status(201).json({ token: sign(u), user: pub(u) });
  } catch (err) {
    next(err);
  }
});

r.post('/auth/login', limit, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const u = await prisma.user.findUnique({ where: { email } });
    const ok = u && await bcrypt.compare(password, u.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'Incorrect email or password' });
    }

    res.json({ token: sign(u), user: pub(u) });
  } catch (err) {
    next(err);
  }
});

r.get('/me', auth, async (req, res, next) => {
  try {
    const u = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!u) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ user: pub(u) });
  } catch (err) {
    next(err);
  }
});

module.exports = r;
