// Organizer withdrawals: requested by the organizer, approved by an admin, paid with Paystack Transfers.
const r = require('express').Router(); const { z } = require('zod'); const bcrypt = require('bcryptjs'); const rl = require('express-rate-limit');
const { prisma, auth, role, paystack, ref, FEE } = require('../lib');
const MIN = 5000, HELD = ['PENDING', 'PROCESSING', 'PAID'];
const org = [auth, role('ORGANIZER', 'ADMIN')], admin = [auth, role('ADMIN')];
const limit = rl.rateLimit({ windowMs: 10 * 60000, limit: 10, message: { error: 'Too many attempts. Please wait a few minutes.' } });
const fail = (res, error, s = 400) => res.status(s).json({ error });

async function balance(db, userId) {
  const [v, t, w] = await Promise.all([
    db.voteTransaction.aggregate({ where: { status: 'PAID', contestant: { contest: { organizerId: userId } } }, _sum: { amount: true } }),
    db.order.aggregate({ where: { status: 'PAID', event: { organizerId: userId } }, _sum: { amount: true, serviceFee: true } }),
    db.withdrawal.aggregate({ where: { userId, status: { in: HELD } }, _sum: { amount: true } })]);
  const earned = Math.floor((v._sum.amount || 0) * (100 - FEE()) / 100) + (t._sum.amount || 0) - (t._sum.serviceFee || 0);
  return { earned, available: earned - (w._sum.amount || 0), minimum: MIN };
}

r.get('/banks', org, async (_q, res) => res.json({ banks: (await paystack('/bank?currency=NGN')).map(b => ({ code: b.code, name: b.name })) }));
r.get('/organizer/payouts', org, async (q, res) => res.json({
  balance: await balance(prisma, q.user.id),
  bank: await prisma.bankAccount.findUnique({ where: { userId: q.user.id } }),
  withdrawals: await prisma.withdrawal.findMany({ where: { userId: q.user.id }, orderBy: { createdAt: 'desc' } })
}));

r.put('/organizer/bank', limit, org, async (q, res) => {
  const b = z.object({ bankCode: z.string().regex(/^\w{3,10}$/), bankName: z.string().min(2).max(80), accountNumber: z.string().regex(/^\d{10}$/), password: z.string().min(1).max(100) }).safeParse(q.body);
  if (!b.success) return fail(res, 'Choose a bank, enter a 10-digit account number and your password');
  const u = await prisma.user.findUnique({ where: { id: q.user.id } });
  if (!u || !(await bcrypt.compare(b.data.password, u.passwordHash))) return fail(res, 'Password is incorrect');
  const { password, ...data } = b.data; // the account name comes from the bank, not the browser
  data.accountName = (await paystack(`/bank/resolve?account_number=${data.accountNumber}&bank_code=${data.bankCode}`)).account_name;
  res.json({ bank: await prisma.bankAccount.upsert({ where: { userId: u.id }, update: data, create: { ...data, userId: u.id } }) });
});

r.post('/organizer/withdrawals', limit, org, async (q, res) => {
  const amount = Number(q.body.amount), userId = q.user.id;
  if (!Number.isInteger(amount) || amount < MIN) return fail(res, 'Minimum withdrawal is ₦' + MIN.toLocaleString());
  try {
    await prisma.$transaction(async tx => { // serializable: two quick requests cannot spend the same money
      const bank = await tx.bankAccount.findUnique({ where: { userId } });
      if (!bank) throw Object.assign(Error('Add your bank account in Settings first'), { status: 400 });
      if (amount > (await balance(tx, userId)).available) throw Object.assign(Error('That is more than your available balance'), { status: 400 });
      const { bankCode, bankName, accountNumber, accountName } = bank;
      await tx.withdrawal.create({ data: { reference: ref('wd').toLowerCase(), userId, amount, bankCode, bankName, accountNumber, accountName } });
    }, { isolationLevel: 'Serializable' });
  } catch (e) { if (e.code === 'P2034') return fail(res, 'Please try again', 409); throw e; }
  res.status(201).json({ ok: true });
});

const set = (id, from, data) => prisma.withdrawal.updateMany({ where: { id, status: from }, data });

// Asks Paystack what really happened; used by the webhook and the admin "Check status" button.
async function sync(reference) {
  const w = await prisma.withdrawal.findUnique({ where: { reference } });
  if (!w || !['PROCESSING', 'PAID'].includes(w.status)) return;
  let d;
  try { d = await paystack('/transfer/verify/' + encodeURIComponent(reference)); }
  catch (e) { if (w.status === 'PROCESSING' && /not found/i.test(e.message)) return set(w.id, 'PROCESSING', { status: 'PENDING', note: 'Transfer did not reach Paystack' }); throw e; }
  if (d.status === 'success' && d.amount === w.amount * 100) await set(w.id, 'PROCESSING', { status: 'PAID', note: '' });
  else if (d.status === 'reversed' || (w.status === 'PROCESSING' && ['failed', 'rejected', 'blocked', 'abandoned'].includes(d.status))) await set(w.id, w.status, { status: 'FAILED', note: 'Transfer ' + d.status });
}

r.get('/admin/withdrawals', admin, async (_q, res) => {
  const list = await prisma.withdrawal.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
  const users = await prisma.user.findMany({ where: { id: { in: list.map(w => w.userId) } }, select: { id: true, name: true, email: true } });
  res.json({ withdrawals: list.map(w => ({ ...w, user: users.find(u => u.id === w.userId) })) });
});

r.post('/admin/withdrawals/:id/:action', admin, async (q, res) => {
  const { id, action } = q.params, w = await prisma.withdrawal.findUnique({ where: { id } });
  if (!w) return fail(res, 'Request not found', 404);
  const done = n => n.count ? res.json({ ok: true }) : fail(res, 'This request has already been handled', 409);
  if (action === 'reject') return done(await set(id, 'PENDING', { status: 'REJECTED', note: String(q.body.note || '').slice(0, 200) }));
  if (action === 'manual') return done(await set(id, 'PENDING', { status: 'PAID', note: 'Paid manually' }));
  if (action === 'check') { await sync(w.reference); return res.json({ ok: true }); }
  if (action === 'otp') {
    if (w.status !== 'PROCESSING' || !w.transferCode) return fail(res, 'No transfer is waiting for a code');
    await paystack('/transfer/finalize_transfer', { transfer_code: w.transferCode, otp: String(q.body.otp || '').trim() });
    await sync(w.reference); return res.json({ ok: true });
  }
  if (action !== 'approve') return fail(res, 'Unknown action', 404);
  if (!(await set(id, 'PENDING', { status: 'PROCESSING', note: '' })).count) return done({ count: 0 }); // only one approval can win
  let recipient;
  try {
    if ((await balance(prisma, w.userId)).available < 0) throw Object.assign(Error('Organizer balance no longer covers this request'), { status: 400 });
    recipient = (await paystack('/transferrecipient', { type: 'nuban', name: w.accountName, account_number: w.accountNumber, bank_code: w.bankCode, currency: 'NGN' })).recipient_code;
  } catch (e) { await set(id, 'PROCESSING', { status: 'PENDING', note: e.message }); throw e; }
  try {
    const d = await paystack('/transfer', { source: 'balance', amount: w.amount * 100, recipient, reference: w.reference, reason: 'Prismforge payout' });
    await set(id, 'PROCESSING', { transferCode: d.transfer_code, note: d.status === 'otp' ? 'Waiting for OTP' : '' });
  } catch (e) { await set(id, 'PROCESSING', { note: e.message }); throw e; } // stays held until "Check status" confirms
  res.json({ ok: true });
});

r.sync = sync;
module.exports = r;
