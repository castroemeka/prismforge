(()=>{const T=localStorage.prismforge_token,tb=document.getElementById('a-co');if(!T||!tb)return;
const H={Authorization:'Bearer '+T,'Content-Type':'application/json'};
async function load(){const r=await fetch('/api/admin/contests',{headers:H});if(!r.ok)return;tb.textContent='';
for(const c of (await r.json()).contests){const tr=tb.insertRow(),cell=t=>{const td=tr.insertCell();td.textContent=t;return td},now=Date.now();
const link=cell('').appendChild(document.createElement('a'));link.textContent=c.title;link.className='text-link';link.href='contest.html?slug='+encodeURIComponent(c.slug);
cell(c.organizer);cell(new Date(c.endsAt).toLocaleDateString());
cell(c.suspended?'SUSPENDED':c.draft?'DRAFT':now<new Date(c.startsAt)?'UPCOMING':now>new Date(c.endsAt)?'ENDED':'LIVE');
const b=document.createElement('button');b.className='btn btn-ghost';b.textContent=c.suspended?'Restore':'Suspend';
b.onclick=async()=>{if(!c.suspended&&!confirm('Suspend "'+c.title+'"? It will disappear from the site and voting will stop.'))return;b.disabled=true;await fetch('/api/admin/contests/'+c.id+'/suspend',{method:'PATCH',headers:H,body:JSON.stringify({suspended:!c.suspended})});load()};
const v=document.createElement('button');v.className='btn btn-ghost';v.textContent='Votes';
v.onclick=async()=>{const nx=tr.nextElementSibling;if(nx?.dataset.votes){nx.remove();return}const row=tb.insertRow(tr.sectionRowIndex+1),td=row.insertCell();row.dataset.votes=1;td.colSpan=5;showVotes(c,td)};
tr.insertCell().append(v,b)}}
const mk=(t,x)=>{const e=document.createElement(t);if(x)e.textContent=x;return e},btn=(t,fn)=>{const b=mk('button',t);b.className='btn btn-ghost';b.onclick=fn;return b};
const post=async(u,b)=>{const r=await fetch('/api/admin/'+u,{method:'POST',headers:H,body:JSON.stringify(b)}),d=await r.json().catch(()=>({}));if(!r.ok)alert(d.error||'Failed');return d};
const money=n=>'₦'+n.toLocaleString(),when=t=>new Date(t).toLocaleString();
async function showVotes(c,td){const d=await(await fetch('/api/admin/contests/'+c.id+'/votes',{headers:H})).json(),again=()=>showVotes(c,td);td.textContent='';
const top=mk('div');top.style.cssText='display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:8px';
for(const p of d.contestants){top.append(mk('span',p.name+': '+p.votes+' votes'),btn('Add votes',async()=>{const quantity=Number(prompt('Votes to add to '+p.name+' (1–5000):'));if(!Number.isInteger(quantity)||quantity<1)return;const reference=prompt('Payment reference or transfer reference (letters and numbers):');if(!reference)return;const reason=prompt('Reason, for example: voter paid but Paystack was not notified');if(!reason)return;
const paymentReceived=confirm('Did the money reach your Paystack account?\n\nOK = yes, count it towards the organizer earnings\nCancel = no, add the votes only');if(!confirm('Add '+quantity+' votes to '+p.name+'? This is recorded permanently.'))return;const r=await post('contestants/'+p.id+'/credit-votes',{quantity,reference,reason,paymentReceived});if(r.ok)again()}))}
top.append(btn('Recover a missed payment',async()=>{const ref=prompt('Paystack reference of the payment (from your Paystack dashboard):');if(!ref)return;const r=await post('payments/recover',{reference:ref});if(r.message)alert(r.message);again()}));td.append(top);
const list=(title,rows,label,fn)=>{if(!rows.length)return;td.append(mk('strong',title));for(const t of rows){const l=mk('div',`${t.contestant}: ${t.quantity} votes, ${money(t.amount)}, ${t.email}, ${when(t.at)}, ${t.status}, ${t.reference} `);l.style.cssText='padding:3px 0;overflow-wrap:anywhere';l.append(btn(label,()=>fn(t)));td.append(l)}};
list('Paid transactions (reverse fraud)',d.paid,'Reverse as fraud',async t=>{const reason=prompt('Why is this payment fraudulent? The organizer will be emailed this.');if(!reason)return;await post('transactions/'+t.id+'/reverse',{reason});again()});
list('Unconfirmed payments (not yet counted)',d.unconfirmed,'Check with Paystack',async t=>{const r=await post('payments/recover',{reference:t.reference});if(r.message)alert(r.message);again()});
if(d.log.length){const lg=mk('div');lg.hidden=true;for(const l of d.log)lg.append(mk('div',`${when(l.at)}: ${{REMOVED:'removed',RECOVERED:'recovered',MANUAL_ADD:'added manually'}[l.kind]} ${l.quantity} for ${l.contestant} (${l.reference}) – ${l.reason}`));const tg=btn('Show admin log',()=>{lg.hidden=!lg.hidden});tg.style.marginTop='8px';td.append(tg,lg)}}
load()})();
