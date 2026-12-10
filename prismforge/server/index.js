require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rl = require('express-rate-limit');
const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'", "'unsafe-inline'"], scriptSrcAttr: ["'unsafe-inline'"], styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'], fontSrc: ['https://fonts.gstatic.com'], imgSrc: ["'self'", 'data:', 'blob:', 'https:'], connectSrc: ["'self'"], frameAncestors: ["'none'"] } } }));
app.use(cors({ origin: process.env.APP_URL || true }));
app.use('/api/voting', express.json({ limit: '8mb' })); // contest banner and contestant photos
app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf; } })); // rawBody needed for Paystack webhook signatures

app.get('/api/health', (_q, r) => r.json({ ok: true, app: 'Prismforge' }));
app.get('/api/config', (_q, r) => r.json({ serviceChargePercent: Number(process.env.SERVICE_CHARGE_PERCENT || 10), termsVersion: '2026-12' }));

app.use('/api', rl.rateLimit({ windowMs: 60000, limit: 300 })); // global flood guard
['auth','events','voting','payments','payouts','tickets','support'].forEach(n => app.use('/api', require('./routes/' + n)));
app.use('/api', require('./routes/ai'));      // /translate and /assistant
app.use('/api/admin', require('./routes/admin'));

app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/api', (_q, r) => r.status(404).json({ error: 'Not found' }));
// Errors come back as JSON so the page can show the reason (e.g. Paystack's own message)
app.use((err, _q, res, _n) => { console.error(err); const s = err.status || 500; res.status(s).json({ error: s === 500 ? 'Something went wrong' : err.message }); });
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Prismforge running on http://localhost:${port}`));
