(() => {
  const box = document.getElementById('payment-content');
  const q = new URLSearchParams(location.search);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;'
  }[c]));

  async function result() {
    box.innerHTML = '<div class="loading">Confirming your payment…</div>';
    try {
      const r = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: q.get('reference') })
      });
      const d = await r.json();
      box.innerHTML = d.status === 'paid'
        ? '<h2>✓ Vote counted</h2><p>Thank you! Your payment was verified and your votes are on the leaderboard.</p><a class="btn btn-primary" href="voting.html">Back to competitions</a>'
        : '<h2>Payment not completed</h2><p>You were not charged for votes that were not confirmed. Please try again.</p><a class="btn btn-primary" href="voting.html">Try again</a>';
    } catch {
      box.innerHTML = '<div class="empty">Could not confirm payment. If you were charged, contact support with reference ' + esc(q.get('reference')) + '.</div>';
    }
  }

  if (q.get('reference')) return result();

  (async () => {
    try {
      const contestantId = q.get('contestantId') || '';
      const r = await fetch('/api/voting/contestant/' + encodeURIComponent(contestantId));
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Could not load contestant details.');
      const p = Number(d.contest.pricePerVote) || 0;

      box.innerHTML = `
        <p>Voting for <strong>${esc(d.contestant.name)}</strong> in ${esc(d.contest.title)}</p>
        <form class="pf-form" id="vf" novalidate>
          <label>Number of votes
            <input name="quantity" type="number" min="1" max="1000" value="10" required>
          </label>
          <div class="filters">
            ${[5, 10, 50, 100].map(n => `<button type="button" class="btn btn-ghost" data-n="${n}">${n}</button>`).join('')}
          </div>
          <label>Email for your receipt
            <input name="email" type="email" required autocomplete="email">
          </label>
          <input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">
          <div class="fee-box" id="tot"></div>
          <button type="submit" class="btn btn-primary btn-lg full">Pay securely with Paystack</button>
          <p class="auth-foot">🔒 Card, bank transfer, USSD or mobile money. Paid on Paystack’s secure page; we never see your card details. Votes are added only after the payment is verified.</p>
          <p id="err" class="auth-foot" role="alert"></p>
        </form>
      `;

      const f = document.getElementById('vf');
      const errEl = document.getElementById('err');
      const totEl = document.getElementById('tot');
      const updateTotal = () => {
        const qty = Math.max(0, Math.floor(+f.quantity.value || 0));
        totEl.textContent = 'Total: ₦' + (qty * p).toLocaleString();
      };

      updateTotal();
      f.quantity.oninput = updateTotal;
      box.querySelectorAll('[data-n]').forEach(b => {
        b.onclick = () => {
          f.quantity.value = b.dataset.n;
          updateTotal();
        };
      });

      f.onsubmit = async e => {
        e.preventDefault();
        errEl.textContent = '';

        const quantity = Math.floor(+f.quantity.value || 0);
        const email = f.email.value.trim();

        if (!contestantId) {
          errEl.textContent = 'Missing contestant ID in URL.';
          return;
        }
        if (quantity < 1 || quantity > 1000) {
          errEl.textContent = 'Enter a valid vote count between 1 and 1,000.';
          return;
        }
        if (!email || !email.includes('@')) {
          errEl.textContent = 'Enter a valid email address for your receipt.';
          return;
        }

        const btn = f.querySelector('button[type="submit"]');
        btn.disabled = true;

        try {
          const r = await fetch('/api/payments/vote/initialize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contestantId,
              quantity,
              email,
              website: f.website.value
            })
          });

          const rawText = await r.text();
          let data = {};
          try {
            data = rawText ? JSON.parse(rawText) : {};
          } catch {
            throw new Error(`Invalid response from server (${r.status}).`);
          }

          if (!r.ok) {
            throw new Error(data.error || data.message || `Payment initialization failed (${r.status}).`);
          }

          const paystackUrl = data.authorizationUrl || data.authorization_url || data.data?.authorization_url;
          if (!paystackUrl) {
            throw new Error('Server response missing Paystack checkout URL.');
          }

          location.href = paystackUrl;
        } catch (x) {
          errEl.textContent = x.message || 'Unable to start payment.';
          btn.disabled = false;
        }
      };
    } catch (e) {
      box.innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
    }
  })();
})();
```[cite: 5]

### Quick Check on Your HTML Script Order
Make sure `vote-payment.html` includes `vote-payment_2.js` (not an old filename like `vote-payment.js`) after `#payment-content` exists in the DOM, and check DevTools **Network** (`Fetch/XHR`) when clicking **Pay securely with Paystack** to see what `/api/payments/vote/initialize` returns[cite: 5].

<ElicitationsGroup message="If clicking Pay securely with Paystack still doesn't redirect:">
  <Elicitation label="Share /api/payments/vote/initialize route" query="Here is my /api/payments/vote/initialize backend code. Why is it failing or not returning authorizationUrl?"/>
  <Elicitation label="Share vote-payment.html" query="Here is my vote-payment.html file. Can you check how scripts and #payment-content are loaded?"/>
</ElicitationsGroup>
