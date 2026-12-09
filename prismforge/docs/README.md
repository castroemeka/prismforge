# Prismforge — Stage 2 Full-stack foundation

This version extends the Stage 1 responsive frontend with a Node/Express + PostgreSQL/Prisma backend foundation.

## Included (see docs/API.md for endpoints)
- Authentication with hashed passwords and JWT
- PostgreSQL Prisma schema for users, organizers, events, ticket types, orders, tickets, scans, voting contests, contestants, votes and payments
- Public event/voting APIs
- Organizer creation APIs
- Paystack initialization, callback, verification and signed webhook handling
- Transactional ticket issuance and vote counting
- QR ticket generation
- QR check-in endpoint
- Customer dashboard for tickets
- Seed data

## Setup
1. Install Node.js 20+ and PostgreSQL.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, `JWT_SECRET`, and your Paystack secret key.
3. Run `npm install`.
4. Run `npx prisma generate`.
5. Run `npx prisma migrate dev --name init`.
6. Run `npx prisma migrate dev --name add_categories` locally (or `npx prisma migrate deploy` on your host) because the schema changed.
7. Run `npm start` and open `http://localhost:3000`.

Demo credentials after seeding:
- Organizer: organizer@prismforge.local
- Admin: admin@prismforge.local
- Password: ChangeMe123!

Change the demo password before any real deployment.

## Paystack webhook
Point your Paystack webhook to:
`https://YOUR-DOMAIN/api/payments/webhook`

Do not put the Paystack secret key in browser code. Use HTTPS in production, a strong JWT secret, database backups, rate limiting, email verification, organizer approval, refund workflows, audit logs and additional fraud controls before launch.


### Voting competition pages
- `contest.html?slug=...` shows competition details, contestants, live votes, leaderboard and rules.
- `contestant.html?contest=...&id=...` shows an individual contestant profile.
- `vote-payment.html?contestantId=...` handles vote quantity selection, Paystack checkout and server-side payment validation.

## Security checklist implemented
Helmet headers + CSP, rate limits (global, login, payments, support), zod validation, bcrypt(12) + 2h JWT, server-side prices, Paystack amount/currency/status verification, one-time settlement of payments, HMAC-SHA512 webhook check, atomic single-use tickets, honeypot fields on vote and support forms. Run behind HTTPS. Setup: `npm install`, `npx prisma migrate dev --name init`, `npm run seed`, `npm start`.

## Admin access
Admin page: `/admin.html`. Sign up normally, then run `npm run make-admin -- your@email.com` on the server, log out and in again: you land on the admin page. (`npm run seed` also creates admin@prismforge.local with the printed demo password; change or delete it in production.)

## Organizer workspace (v4)
`public/organizer.html` + `assets/js/organizer.js` + `assets/css/dashboard.css`. Real data: contests, revenue, transactions, profile, password, support form. Local/sample data: withdrawals, bank details, collections, certificates, referrals. Fill `SUPPORT.whatsapp` and `SUPPORT.phone` at the top of organizer.js. Schema changed again: run `npx prisma migrate dev --name contest_banner_ranking` (or `npx prisma db push`).
