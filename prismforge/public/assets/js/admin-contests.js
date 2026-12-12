(()=>{const T=localStorage.prismforge_token,tb=document.getElementById('a-co');if(!T||!tb)return;
const H={Authorization:'Bearer '+T,'Content-Type':'application/json'};
async function load(){const r=await fetch('/api/admin/contests',{headers:H});if(!r.ok)return;tb.textContent='';
for(const c of (await r.json()).contests){const tr=tb.insertRow(),cell=t=>{const td=tr.insertCell();td.textContent=t;return td},now=Date.now();
const link=cell('').appendChild(document.createElement('a'));link.textContent=c.title;link.className='text-link';link.href='contest.html?slug='+encodeURIComponent(c.slug);
cell(c.organizer);cell(new Date(c.endsAt).toLocaleDateString());
cell(c.suspended?'SUSPENDED':c.draft?'DRAFT':now<new Date(c.startsAt)?'UPCOMING':now>new Date(c.endsAt)?'ENDED':'LIVE');
const b=document.createElement('button');b.className='btn btn-ghost';b.textContent=c.suspended?'Restore':'Suspend';
b.onclick=async()=>{if(!c.suspended&&!confirm('Suspend "'+c.title+'"? It will disappear from the site and voting will stop.'))return;b.disabled=true;await fetch('/api/admin/contests/'+c.id+'/suspend',{method:'PATCH',headers:H,body:JSON.stringify({suspended:!c.suspended})});load()};
tr.insertCell().append(b)}}
load()})();
