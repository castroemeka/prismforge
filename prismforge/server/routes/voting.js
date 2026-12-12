const r = require('express').Router(); const { z } = require('zod');
const { prisma, auth, role, slugify } = require('../lib');
const inc = { contestants: true, categories: true }, omit = { banner: true };
const STYLES = ['Prestige', 'Crest', 'Spotlight', 'Champion', 'Headline'];
const rank = a => [...a].sort((x, y) => y.votes - x.votes || x.name.localeCompare(y.name));
const hidden = c => !c.liveRanking && Date.now() < +new Date(c.endsAt);
const pic = x => x.photoUrl?.startsWith('data:') ? `/api/voting/photo/${x.id}` : x.photoUrl; // uploaded photos are served separately
const light = (c, reveal) => { const h = hidden(c) && !reveal; return { id: c.id, slug: c.slug, title: c.title, description: c.description, eventType: c.eventType, pricePerVote: c.pricePerVote, startsAt: c.startsAt, endsAt: c.endsAt, hasBanner: c.hasBanner, rankingStyle: c.rankingStyle, liveRanking: c.liveRanking, draft: c.draft, hidden: h, votes: h ? 0 : c.contestants.reduce((s, x) => s + x.votes, 0), contestantCount: c.contestants.length, categoryCount: c.categories.length }; };
const full = c => { const h = hidden(c); const list = h ? [...c.contestants].sort((a, b) => a.name.localeCompare(b.name)) : rank(c.contestants); return { ...light(c), about: c.about, rules: c.rules, categories: c.categories.map(k => ({ id: k.id, name: k.name, description: k.description })), contestants: list.map(x => ({ id: x.id, name: x.name, bio: x.bio, photoUrl: pic(x), categoryId: x.categoryId, votes: h ? 0 : x.votes })) }; };
const mask = e => { const [a, d] = String(e).split('@'); return (a[0] || '*') + '***@' + (d || ''); };

r.get('/voting', async (_q, res) => res.json({ contests: (await prisma.contest.findMany({ where: { draft: false, suspended: false }, omit, include: inc, orderBy: { endsAt: 'desc' }, take: 60 })).map(c => light(c)) }));
r.get('/organizer/contests', auth, role('ORGANIZER', 'ADMIN'), async (q, res) => {
  const list = await prisma.contest.findMany({ where: { organizerId: q.user.id }, omit, include: inc, orderBy: { startsAt: 'desc' } });
  const rows = await prisma.voteTransaction.findMany({ where: { status: 'PAID', contestant: { contest: { organizerId: q.user.id } } }, select: { amount: true, contestant: { select: { contestId: true } } } });
  const rev = {}; rows.forEach(x => { rev[x.contestant.contestId] = (rev[x.contestant.contestId] || 0) + x.amount; });
  res.json({ contests: list.map(c => ({ ...light(c, true), revenue: rev[c.id] || 0 })) });
});
r.get('/organizer/transactions', auth, role('ORGANIZER', 'ADMIN'), async (q, res) => {
  const rows = await prisma.voteTransaction.findMany({ where: { contestant: { contest: { organizerId: q.user.id } } }, select: { reference: true, email: true, quantity: true, amount: true, status: true, createdAt: true, contestant: { select: { contest: { select: { id: true, title: true } } } } }, orderBy: { createdAt: 'desc' }, take: 500 });
  res.json({ transactions: rows.map(x => ({ reference: x.reference, voter: mask(x.email), quantity: x.quantity, amount: x.amount, status: x.status, createdAt: x.createdAt, contestId: x.contestant.contest.id, contest: x.contestant.contest.title })) });
});
r.get('/voting/contestant/:id', async (q, res) => {
  const c = await prisma.contestant.findUnique({ where: { id: q.params.id }, include: { contest: { omit }, category: true } });
  if (!c || c.contest.draft || c.contest.suspended) return res.status(404).json({ error: 'Contestant not found' });
  res.json({ contestant: { id: c.id, name: c.name, bio: c.bio, photoUrl: pic(c), votes: hidden(c.contest) ? 0 : c.votes, category: c.category?.name || null }, contest: { title: c.contest.title, slug: c.contest.slug, pricePerVote: c.contest.pricePerVote, endsAt: c.contest.endsAt } });
});
r.get('/voting/photo/:id', async (q, res) => {
  const c = await prisma.contestant.findUnique({ where: { id: q.params.id }, select: { photoUrl: true } });
  const m = c?.photoUrl?.match(/^data:image\/jpeg;base64,(.+)$/); if (!m) return res.sendStatus(404);
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300' }).send(Buffer.from(m[1], 'base64'));
});
r.get('/voting/:id/banner', async (q, res) => {
  const c = await prisma.contest.findUnique({ where: { id: q.params.id }, select: { banner: true } });
  const m = c?.banner?.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/); if (!m) return res.sendStatus(404);
  res.set({ 'Content-Type': m[1], 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' }).send(Buffer.from(m[2], 'base64'));
});
r.get('/voting/:slug', async (q, res) => { const c = await prisma.contest.findUnique({ where: { slug: q.params.slug }, omit, include: inc }); c && !c.draft && !c.suspended ? res.json({ contest: full(c) }) : res.status(404).json({ error: 'Event not found' }); });

const url = z.string().max(150000).regex(/^(https?:\/\/\S{1,490}|data:image\/jpeg;base64,[A-Za-z0-9+/=]+)$/).optional().or(z.literal(''));
const banner = z.string().regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/).max(400000);
const Base = { title: z.string().min(3).max(120), eventType: z.enum(['Pageant', 'Awards', 'Campus', 'Talent', 'Poll', 'Other']), description: z.string().max(1000), about: z.string().max(5000), rules: z.string().max(3000), pricePerVote: z.coerce.number().int().min(10).max(100000), startsAt: z.coerce.date(), endsAt: z.coerce.date(), rankingStyle: z.enum(STYLES), liveRanking: z.boolean(), draft: z.boolean(), banner };
const Create = z.object({ ...Base, eventType: Base.eventType.default('Pageant'), description: Base.description.default(''), about: Base.about.default(''), rules: Base.rules.default(''), rankingStyle: Base.rankingStyle.default('Prestige'), liveRanking: Base.liveRanking.default(true), draft: Base.draft.default(false), banner: banner.optional(), acceptedTerms: z.literal(true),
  categories: z.array(z.object({ name: z.string().min(2).max(80), description: z.string().max(1000).default(''), contestants: z.array(z.object({ name: z.string().min(2).max(80), bio: z.string().max(1000).default(''), photoUrl: url })).min(2).max(100) })).max(30).default([]) });
r.post('/voting', auth, role('ORGANIZER', 'ADMIN'), async (req, res) => {
  const b = Create.safeParse(req.body);
  if (!b.success || b.data.endsAt <= b.data.startsAt) return res.status(400).json({ error: 'Check the contest details and dates, accept the Terms, and give each category at least 2 contestants.' });
  const d = b.data;
  const c = await prisma.$transaction(async tx => {
    const c = await tx.contest.create({ data: { slug: slugify(d.title), title: d.title, eventType: d.eventType, description: d.description, about: d.about, rules: d.rules, pricePerVote: d.pricePerVote, startsAt: d.startsAt, endsAt: d.endsAt, rankingStyle: d.rankingStyle, liveRanking: d.liveRanking, draft: d.draft, banner: d.banner || null, hasBanner: !!d.banner, organizerId: req.user.id } });
    for (const k of d.categories) { const cat = await tx.category.create({ data: { name: k.name, description: k.description, contestId: c.id } }); await tx.contestant.createMany({ data: k.contestants.map(x => ({ name: x.name, bio: x.bio, photoUrl: x.photoUrl || null, contestId: c.id, categoryId: cat.id })) }); }
    return c;
  }, { timeout: 20000 });
  res.status(201).json({ contest: { id: c.id, slug: c.slug } });
});
r.patch('/voting/:id', auth, role('ORGANIZER', 'ADMIN'), async (q, res) => {
  const c = await prisma.contest.findUnique({ where: { id: q.params.id }, omit });
  if (!c || (q.user.role !== 'ADMIN' && c.organizerId !== q.user.id)) return res.status(404).json({ error: 'Contest not found' });
  const b = z.object(Base).partial().safeParse(q.body);
  if (!b.success) return res.status(400).json({ error: 'Check the values you changed' });
  const d = { ...b.data }; if ((d.endsAt || c.endsAt) <= (d.startsAt || c.startsAt)) return res.status(400).json({ error: 'End date must be after the start date' });
  if (d.banner) d.hasBanner = true;
  await prisma.contest.update({ where: { id: c.id }, data: d }); res.json({ ok: true });
});
module.exports = r;
