const router = require('express').Router();
const hits = new Map();
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6';
const LANGS = { es: 'Spanish', fr: 'French', en: 'English' };

function limiter(max, windowMs) {
  return (req, res, next) => {
    const k = req.ip, now = Date.now();
    const h = (hits.get(k) || []).filter(t => now - t < windowMs);
    if (h.length >= max) return res.status(429).json({ error: 'Too many requests, slow down.' });
    h.push(now); hits.set(k, h); next();
  };
}
// External callers must send x-api-key = TRANSLATE_API_KEY. Our own website (same host) is allowed without it.
function translateAuth(req, res, next) {
  const key = req.get('x-api-key');
  if (key && process.env.TRANSLATE_API_KEY && key === process.env.TRANSLATE_API_KEY) return next();
  const src = req.get('origin') || req.get('referer') || '';
  try { if (src && new URL(src).host === req.get('host')) return next(); } catch {}
  res.status(401).json({ error: 'Missing or invalid API key' });
}
async function claude(system, user, max = 1500) {
  if (!process.env.ANTHROPIC_API_KEY) throw Object.assign(new Error('AI service not configured'), { status: 503 });
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: max, system, messages: [{ role: 'user', content: user }] })
  });
  const d = await r.json();
  if (!r.ok) throw Object.assign(new Error(d.error?.message || 'AI request failed'), { status: 502 });
  return d.content.map(c => c.text || '').join('');
}

// POST /api/translate  { text | texts: string[], target: "es" | "fr" }
router.post('/translate', limiter(30, 60000), translateAuth, async (req, res) => {
  try {
    const target = req.body.target;
    if (!LANGS[target] || target === 'en') return res.status(400).json({ error: 'target must be "es" or "fr"' });
    const texts = Array.isArray(req.body.texts) ? req.body.texts : [req.body.text];
    if (!texts.length || texts.length > 200 || texts.some(t => typeof t !== 'string' || t.length > 500)) return res.status(400).json({ error: 'Invalid texts' });
    const out = await claude(
      `Translate each item of the JSON array from English to ${LANGS[target]}. Keep brand names (Prismforge), numbers and symbols unchanged. Reply with ONLY a JSON array of the same length.`,
      JSON.stringify(texts), 4000);
    const arr = JSON.parse(out.replace(/```json|```/g, '').trim());
    if (!Array.isArray(arr) || arr.length !== texts.length) throw new Error('Bad translation response');
    res.json({ target, translations: arr });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

const KB = `You are the Prismforge assistant. Prismforge is a platform for events, digital QR tickets and paid online voting competitions (payments via Paystack).
How to vote: open Voting, choose a competition, pick a contestant, choose number of votes, pay securely; votes count only after the server verifies payment.
How to create an event: register or log in as an organizer, open Organizer, click Create event, read the notice that Prismforge charges a 10% service charge per event, accept the Terms and Conditions, then fill in title, venue, date and ticket price.
Tickets: after payment, QR tickets appear under My Tickets; organizers scan them at the gate.
Only answer questions about using Prismforge. Be brief and friendly. If unsure, say so and suggest contacting the organizer or support.`;

// POST /api/assistant { question, lang }
router.post('/assistant', limiter(15, 60000), async (req, res) => {
  try {
    const q = String(req.body.question || '').slice(0, 500);
    if (!q.trim()) return res.status(400).json({ error: 'Question required' });
    const lang = LANGS[req.body.lang] || 'English';
    res.json({ answer: await claude(KB + `\nAnswer in ${lang}.`, q, 400) });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
module.exports = router;
