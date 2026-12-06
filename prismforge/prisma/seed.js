require('dotenv').config();
const { PrismaClient } = require('@prisma/client'); const bcrypt = require('bcryptjs'); const crypto = require('crypto');
const p = new PrismaClient();
(async () => {
  const pw = process.env.SEED_PASSWORD || crypto.randomBytes(9).toString('base64url');
  const hash = await bcrypt.hash(pw, 12);
  const org = await p.user.upsert({ where: { email: 'organizer@prismforge.local' }, update: {}, create: { name: 'Demo Organizer', email: 'organizer@prismforge.local', passwordHash: hash, role: 'ORGANIZER' } });
  await p.user.upsert({ where: { email: 'admin@prismforge.local' }, update: {}, create: { name: 'Admin', email: 'admin@prismforge.local', passwordHash: hash, role: 'ADMIN' } });
  await p.event.upsert({ where: { slug: 'afrobeats-night-2026' }, update: {}, create: { slug: 'afrobeats-night-2026', title: 'Afrobeats Night 2026', venue: 'Port Harcourt', startsAt: new Date('2026-12-20T18:00:00Z'), termsVersion: '2026-12', termsAcceptedAt: new Date(), organizerId: org.id, ticketTypes: { create: [{ name: 'General', price: 5000, quantity: 500 }] } } });
  await p.contest.upsert({ where: { slug: 'miss-rivers-2026' }, update: {}, create: { slug: 'miss-rivers-2026', title: 'Miss Rivers 2026', description: 'Vote for your favourite.', pricePerVote: 100, startsAt: new Date('2026-12-01'), endsAt: new Date('2027-01-31'), organizerId: org.id, contestants: { create: [{ name: 'Amaka Johnson' }, { name: 'Tonye Briggs' }, { name: 'Ibinabo Peterside' }] } } });
  console.log('Seeded. Demo password (change it):', pw);
})().finally(() => p.$disconnect());
