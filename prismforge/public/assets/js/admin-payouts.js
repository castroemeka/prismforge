(()=>{const T=localStorage.prismforge_token,tb=document.getElementById('a-wd');if(!T||!tb)return;
const H={Authorization:'Bearer '+T,'Content-Type':'application/json'};
async function act(id,action,body){const r=await fetch(`/api/admin/withdrawals/${id}/${action}`,{method:'POST',headers:H,body:JSON.stringify(body||{})});if(!r.ok)alert((await r.json().catch(()=>({}))).error||'Request failed');load()}
async function load(){const r=await fetch('/api/admin/withdrawals',{headers:H});if(!r.ok)return;const{withdrawals}=await r.json();tb.textContent='';
for(const w of withdrawals){const tr=tb.insertRow(),cell=t=>{const td=tr.insertCell();td.textContent=t;return td},money='₦'+w.amount.toLocaleString(),to=`${w.accountName}, ${w.bankName} ${w.accountNumber}`;
cell(new Date(w.createdAt).toLocaleDateString());cell(w.user?.email||w.userId);cell(money);cell(to);cell(w.status+(w.note?' – '+w.note:''));
const td=cell(''),btn=(label,fn)=>{const b=document.createElement('button');b.className='btn btn-ghost';b.textContent=label;b.onclick=fn;td.append(b)};
if(w.status==='PENDING'){btn('Approve & send',()=>confirm(`Send ${money} to ${to}?`)&&act(w.id,'approve'));btn('Mark paid manually',()=>confirm(`Have you already sent ${money} to ${to}?`)&&act(w.id,'manual'));btn('Reject',()=>{const note=prompt('Reason for rejecting');if(note!==null)act(w.id,'reject',{note})})}
if(w.status==='PROCESSING'){if(w.transferCode)btn('Enter OTP',()=>{const otp=prompt('Code Paystack sent you');if(otp)act(w.id,'otp',{otp})});btn('Check status',()=>act(w.id,'check'))}}}
load()})();
