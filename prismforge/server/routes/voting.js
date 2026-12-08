const r = require('express').Router(); const { z } = require('zod');
const { prisma, auth, role, slugify } = require('../lib');
const inc = { contestants: true, categories: true };
const rank = a => [...a].sort((x, y) => y.votes - x.votes || x.name.localeCompare(y.name));
const light = c => ({ id: c.id, slug: c.slug, title: c.title, description: c.description, eventType: c.eventType, pricePerVote: c.pricePerVote, startsAt: c.startsAt, endsAt: c.endsAt, votes: c.contestants.reduce((s, x) => s + x.votes, 0), contestantCount: c.contestants.length, categoryCount: c.categories.length });
const full = c => ({ ...light(c), about: c.about, rules: c.rules, categories: c.categories.map(k => ({ id: k.id, name: k.name, description: k.description })), contestants: rank(c.contestants).map(x => ({ id: x.id, name: x.name, bio: x.bio, photoUrl: x.photoUrl, categoryId: x.categoryId, votes: x.votes })) });
r.get('/voting', async (_q, res) => res.json({ contests: (await prisma.contest.findMany({ include: inc, orderBy: { endsAt: 'desc' }, take: 60 })).map(light) }));
r.get('/organizer/contests', auth, role('ORGANIZER', 'ADMIN'), async (q, res) => res.json({ contests: (await prisma.contest.findMany({ where: { organizerId: q.user.id }, include: inc, orderBy: { endsAt: 'desc' } })).map(light) }));
r.get('/voting/contestant/:id', async (q, res) => {
  const c = await prisma.contestant.findUnique({ where: { id: q.params.id }, include: { contest: true, category: true } });
  c ? res.json({ contestant: { id: c.id, name: c.name, bio: c.bio, photoUrl: c.photoUrl, votes: c.votes, category: c.category?.name || null }, contest: { title: c.contest.title, slug: c.contest.slug, pricePerVote: c.contest.pricePerVote, endsAt: c.contest.endsAt } }) : res.status(404).json({ error: 'Contestant not found' });
});
r.get('/voting/:slug', async (q, res) => { const c = await prisma.contest.findUnique({ where: { slug: q.params.slug }, include: inc }); c ? res.json({ contest: full(c) }) : res.status(404).json({ error: 'Event not found' }); });
const url = z.string().regex(/^https?:\/\/\S+$/).max(500).optional().or(z.literal(''));
const Body = z.object({ title: z.string().min(3).max(120), eventType: z.enum(['Pageant', 'Awards', 'Campus', 'Talent', 'Poll', 'Other']).default('Pageant'), description: z.string().max(1000).default(''), about: z.string().max(5000).default(''), rules: z.string().max(3000).default(''), pricePerVote: z.coerce.number().int().min(10).max(100000), startsAt: z.coerce.date(), endsAt: z.coerce.date(), acceptedTerms: z.literal(true),
  categories: z.array(z.object({ name: z.string().min(2).max(80), description: z.string().max(1000).default(''), contestants: z.array(z.object({ name: z.string().min(2).max(80), bio: z.string().max(1000).default(''), photoUrl: url })).min(2).max(100) })).min(1).max(30) });
r.post('/voting', auth, role('ORGANIZER', 'ADMIN'), async (req, res) => {
  const b = Body.safeParse(req.body);
  if (!b.success || b.data.endsAt <= b.data.startsAt) return res.status(400).json({ error: 'Check the event details, dates and that every category has at least 2 contestants. Accept the Terms.' });
  const d = b.data;
  const c = await prisma.$transaction(async tx => {
    const c = await tx.contest.create({ data: { slug: slugify(d.title), title: d.title, eventType: d.eventType, description: d.description, about: d.about, rules: d.rules, pricePerVote: d.pricePerVote, startsAt: d.startsAt, endsAt: d.endsAt, organizerId: req.user.id } });
    for (const k of d.categories) {
      const cat = await tx.category.create({ data: { name: k.name, description: k.description, contestId: c.id } });
      await tx.contestant.createMany({ data: k.contestants.map(x => ({ name: x.name, bio: x.bio, photoUrl: x.photoUrl || null, contestId: c.id, categoryId: cat.id })) });
    } return c;
  }, { timeout: 20000 });
  res.status(201).json({ contest: { id: c.id, slug: c.slug } });
});
module.exports = r;
