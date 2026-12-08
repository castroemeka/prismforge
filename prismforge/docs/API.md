# Prismforge API

Base URL: `/api`

## Auth
- `POST /auth/register` — `{name,email,password,phone?,role?}`
- `POST /auth/login` — `{email,password}`
- `GET /me` — Bearer token

## Public
- `GET /events`
- `GET /events/:slug`
- `GET /voting`
- `GET /voting/:slug`
- `GET /health`

## Organizer
- `POST /events`
- `POST /voting`
- `GET /organizer/overview`

## Payments
- `POST /payments/ticket/initialize`
- `POST /payments/vote/initialize`
- `POST /payments/verify`
- `GET /payments/callback`
- `POST /payments/webhook`

## Tickets
- `GET /my/tickets`
- `GET /tickets/:code/qr`
- `POST /tickets/scan`

Payment security: keep `PAYSTACK_SECRET_KEY` server-side, verify webhook signatures, verify the transaction amount against the stored order/vote transaction, then issue tickets or count votes. Never trust a client-side payment-success flag.

## Prismforge additions
- `GET /api/config` — `{serviceChargePercent, termsVersion}`
- `POST /api/translate` — `{texts:[...] | text, target:"es"|"fr"}`; external callers send header `x-api-key: TRANSLATE_API_KEY`
- `POST /api/assistant` — `{question, lang}` returns `{answer}`
- `GET /api/admin/overview`, `GET /api/admin/users`, `PATCH /api/admin/events/:id/status` — ADMIN role only
- `POST /api/events` must reject requests without `acceptedTerms:true` and apply the 10% service charge when computing payouts.

## Voting events v3
- `GET /api/voting` light list (eventType, counts). `GET /api/voting/:slug` full event with categories and contestants.
- `POST /api/voting` (organizer) `{title,eventType,description,about,rules,pricePerVote,startsAt,endsAt,acceptedTerms:true,categories:[{name,description,contestants:[{name,bio,photoUrl}]}]}`
- `GET /api/organizer/contests` the organizer's voting events.
