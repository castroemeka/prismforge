require('dotenv').config();
const { PrismaClient } = require('@prisma/client'); const bcrypt = require('bcryptjs'); const crypto = require('crypto');
const p = new PrismaClient();
(async () => {
  const pw = process.env.SEED_PASSWORD || crypto.randomBytes(9).toString('base64url');
  const hash = await bcrypt.hash(pw, 12);
  const org = await p.user.upsert({ where: { email: 'organizer@prismforge.local' }, update: {}, create: { name: 'Demo Organizer', email: 'organizer@prismforge.local', passwordHash: hash, role: 'ORGANIZER' } });
  await p.user.upsert({ where: { email: 'admin@prismforge.local' }, update: {}, create: { name: 'Admin', email: 'admin@prismforge.local', passwordHash: hash, role: 'ADMIN' } });
  await p.event.upsert({ where: { slug: 'afrobeats-night-2026' }, update: {}, create: { slug: 'afrobeats-night-2026', title: 'Afrobeats Night 2026', venue: 'Port Harcourt', startsAt: new Date('2026-12-20T18:00:00Z'), termsVersion: '2026-12', termsAcceptedAt: new Date(), organizerId: org.id, ticketTypes: { create: [{ name: 'General', price: 5000, quantity: 500 }] } } });
  if (!(await p.contest.findUnique({ where: { slug: 'miss-rivers-2026' } }))) {
    const c = await p.contest.create({ data: { slug: 'miss-rivers-2026', title: 'Miss Rivers 2026', eventType: 'Pageant', description: 'Crown the face of Rivers State.', about: 'Miss Rivers celebrates beauty, intelligence and culture across Rivers State. Vote for your favourite contestant in each category.', rules: 'One vote costs the listed price. Votes are counted only after payment is verified. Fake or automated voting leads to removal of votes.', pricePerVote: 100, startsAt: new Date('2026-12-01'), endsAt: new Date('2027-01-31'), organizerId: org.id } });
    const cats = [['Face of Rivers', 'The overall crown: judged on poise, talent and community impact.', ['Amaka Johnson|Model and law student from Port Harcourt', 'Tonye Briggs|Dancer and youth mentor', 'Ibinabo Peterside|Fashion designer']], ['Miss Congeniality', 'Awarded to the most friendly and supportive contestant.', ['Dumebi Okoro|Volunteer and radio host', 'Preye Spiff|Nursing student']]];
    for (const [name, description, people] of cats) { const k = await p.category.create({ data: { name, description, contestId: c.id } }); await p.contestant.createMany({ data: people.map(x => { const [n, bio] = x.split('|'); return { name: n, bio, contestId: c.id, categoryId: k.id }; }) }); }
  }
  console.log('Seeded. Demo password (change it):', pw);
})().finally(() => p.$disconnect());
