// Usage: npm run make-admin -- you@example.com   (account must already exist: sign up on the site first)
require('dotenv').config(); const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient();
const email = (process.argv[2] || '').toLowerCase();
(async () => { if (!email) return console.log('Usage: npm run make-admin -- you@example.com');
  const r = await p.user.updateMany({ where: { email }, data: { role: 'ADMIN' } });
  console.log(r.count ? `${email} is now an ADMIN. Log out and in again.` : 'No account with that email. Sign up on the site first.'); })().finally(() => p.$disconnect());
