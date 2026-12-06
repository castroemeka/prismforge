(()=>{const $=s=>document.querySelector(s),msg=$('#login-msg'),LS=localStorage,next=new URLSearchParams(location.search).get('next');
const mode=up=>{$('#login-form').hidden=up;$('#signup-form').hidden=!up;$('#tab-in').className='btn '+(up?'btn-ghost':'btn-primary');$('#tab-up').className='btn '+(up?'btn-primary':'btn-ghost');$('#auth-title').textContent=up?'Join Prismforge':'Welcome back';msg.textContent=''};
$('#tab-in').onclick=()=>mode(false);$('#tab-up').onclick=()=>mode(true);if(location.hash==='#signup')mode(true);
const go=u=>location.href=next&&/^[a-z-]+\.html/.test(next)?next:u.role==='ADMIN'?'admin.html':u.role==='ORGANIZER'?'organizer.html':'dashboard.html';
async function submit(e,url){e.preventDefault();const f=e.currentTarget,b=f.querySelector('button'),old=b.textContent;b.disabled=true;b.textContent='Please wait…';msg.textContent='';
try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(f)))});let d={};try{d=await r.json()}catch{}
if(!r.ok)throw Error(d.error||(r.status===404?'The server API was not found. Prismforge must run on a Node.js host (see setup notes).':'Something went wrong ('+r.status+')'));LS.setItem('prismforge_token',d.token);go(d.user)}
catch(x){msg.textContent=x instanceof TypeError?'Cannot reach the server. Check your internet or that the site backend is running.':x.message;b.disabled=false;b.textContent=old}}
$('#login-form').addEventListener('submit',e=>submit(e,'/api/auth/login'));$('#signup-form').addEventListener('submit',e=>submit(e,'/api/auth/register'))})();
