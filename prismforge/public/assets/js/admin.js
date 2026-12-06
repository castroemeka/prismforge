(()=>{const T=localStorage.prismforge_token,$=s=>document.querySelector(s),H={Authorization:'Bearer '+T,'Content-Type':'application/json'};
if(!T)return location.href='login.html?next=admin.html';
const row=(tb,cells)=>{const tr=document.createElement('tr');cells.forEach(c=>{const td=document.createElement('td');c instanceof Node?td.append(c):td.textContent=c;tr.append(td)});tb.append(tr)};
async function load(){const[o,u,e]=await Promise.all(['overview','users','events'].map(k=>fetch('/api/admin/'+k,{headers:H})));
if(o.status===401||o.status===403){document.querySelector('main').innerHTML='<div class="empty section">Admins only. <a class="text-link" href="login.html?next=admin.html">Log in with an admin account</a></div>';return}
const ov=await o.json();$('#a-u').textContent=ov.users;$('#a-e').textContent=ov.events;$('#a-o').textContent=ov.orders;$('#a-v').textContent=ov.votes;
const ub=$('#a-us');ub.textContent='';(await u.json()).users.forEach(x=>row(ub,[x.name,x.email,x.role,new Date(x.createdAt).toLocaleDateString()]));
const eb=$('#a-ev');eb.textContent='';(await e.json()).events.forEach(x=>{const b=document.createElement('button');b.className='btn btn-ghost';const sus=x.status!=='SUSPENDED';b.textContent=sus?'Suspend':'Publish';b.onclick=async()=>{b.disabled=true;await fetch('/api/admin/events/'+x.id+'/status',{method:'PATCH',headers:H,body:JSON.stringify({status:sus?'SUSPENDED':'PUBLISHED'})});load()};row(eb,[x.title,x.organizer?.email||'',new Date(x.startsAt).toLocaleDateString(),x.status,b])})}
load().catch(()=>{document.querySelector('main').innerHTML='<div class="empty section">Cannot reach the server.</div>'})})();
