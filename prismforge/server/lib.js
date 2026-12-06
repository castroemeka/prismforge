const { PrismaClient } = require('@prisma/client'); const jwt = require('jsonwebtoken'); const crypto = require('crypto');
const prisma = new PrismaClient();
const auth = (req, res, next) => { try { req.user = jwt.verify((req.get('authorization') || '').replace('Bearer ', ''), process.env.JWT_SECRET); next(); } catch { res.status(401).json({ error: 'Please log in' }); } };
const role = (...r) => (req, res, next) => r.includes(req.user?.role) ? next() : res.status(403).json({ error: 'Not allowed' });
const paystack = async (path, body) => {
  const r = await fetch('https://api.paystack.co' + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const d = await r.json(); if (!r.ok || !d.status) throw Object.assign(new Error(d.message || 'Payment provider error'), { status: 502 }); return d.data;
};
const ref = p => p + '_' + crypto.randomBytes(14).toString('hex');
const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + crypto.randomBytes(2).toString('hex');
const FEE = () => Number(process.env.SERVICE_CHARGE_PERCENT || 10);
module.exports = { prisma, auth, role, paystack, ref, slugify, FEE };
