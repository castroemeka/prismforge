const r = require('express').Router(); const { z } = require('zod');
const { prisma, auth, role, slugify } = require('../lib');
const shape = c => ({ id: c.id, slug: c.slug, title: c.title, description: c.description, pricePerVote: c.pricePerVote, startsAt: c.startsAt, endsAt: c.endsAt, votes: c.contestants.reduce((s, x) => s + x.votes, 0), contestants: c.contestants.sort((a, b) => b.votes - a.votes).map(x => ({ id: x.id, name: x.name, bio: x.bio, votes: x.votes })) });
r.get('/voting', async (_q, res) => res.json({ contests: (await prisma.contest.findMany({ include: { contestants: true }, orderBy: { endsAt: 'desc' }, take: 50 })).map(shape) }));
r.get('/voting/contestant/:id', async (q, res) => {
  const c = await prisma.contestant.findUnique({ where: { id: q.params.id }, include: { contest: true } });
  c ? res.json({ contestant: { id: c.id, name: c.name, bio: c.bio, votes: c.votes }, contest: { title: c.contest.title, slug: c.contest.slug, pricePerVote: c.contest.pricePerVote, endsAt: c.contest.endsAt } }) : res.status(404).json({ error: 'Contestant not found' });
});
r.get('/voting/:slug', async (q, res) => { const c = await prisma.contest.findUnique({ where: { slug: q.params.slug }, include: { contestants: true } }); c ? res.json({ contest: shape(c) }) : res.status(404).json({ error: 'Competition not found' }); });
r.post('/voting', auth, role('ORGANIZER', 'ADMIN'), async (req, res) => {
  const b = z.object({ title: z.string().min(3).max(120), description: z.string().max(1000).default(''), pricePerVote: z.coerce.number().int().min(10).max(100000), startsAt: z.coerce.date(), endsAt: z.coerce.date(), acceptedTerms: z.literal(true), contestants: z.array(z.string().min(2).max(80)).min(2).max(100) }).safeParse(req.body);
  if (!b.success || b.data.endsAt <= b.data.startsAt) return res.status(400).json({ error: 'Check the competition details and accept the Terms' });
  const d = b.data; res.status(201).json({ contest: await prisma.contest.create({ data: { slug: slugify(d.title), title: d.title, description: d.description, pricePerVote: d.pricePerVote, startsAt: d.startsAt, endsAt: d.endsAt, organizerId: req.user.id, contestants: { create: d.contestants.map(name => ({ name })) } } }) });
});
module.exports = r;
