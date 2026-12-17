const F = (s) => document.querySelector(s);
const FKEY = "studyforge-session";
let fConfig = null, fMode = "signup";
let fSession = JSON.parse(localStorage.getItem(FKEY) || "null");
const fEsc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function fToast(msg){const el=F("#toast");if(!el)return;el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2500)}
async function fInit(){
  try { const r=await fetch("/api/config"); fConfig=await r.json(); }
  catch { fConfig={friendsEnabled:false}; }
  if(!fConfig.friendsEnabled){F("#friends-disabled").classList.remove("hidden");F("#friends-auth").classList.add("hidden");return;}
  if(fSession?.access_token) await fShowApp(); else fShowAuth();
}
function fShowAuth(){
  F("#friends-auth").classList.remove("hidden");F("#friends-app").classList.add("hidden");
  fSetMode("signup");
}
function fSetMode(mode){
  fMode=mode;
  document.querySelectorAll("[data-auth-mode]").forEach(b=>b.classList.toggle("active",b.dataset.authMode===mode));
  F("#display-name-field").classList.toggle("hidden",mode!=="signup");
  F("#username-field").classList.toggle("hidden",mode!=="signup");
  F("#auth-submit").textContent=mode==="signup"?"Create account →":"Sign in →";
  F("#auth-message").textContent=mode==="signup"?"Choose a unique username friends can search for.":"Welcome back to StudyForge.";
  F("#auth-password").autocomplete=mode==="signup"?"new-password":"current-password";
}
async function fAuth(){
  const email=F("#auth-email").value.trim(),password=F("#auth-password").value;
  const username=F("#auth-username").value.trim().toLowerCase(),display=F("#auth-display").value.trim()||"Student";
  if(!email||!password){F("#auth-message").textContent="Enter your email and password.";return;}
  if(fMode==="signup"&&!/^[a-z0-9_]{3,20}$/.test(username)){F("#auth-message").textContent="Username must be 3–20 letters, numbers, or underscores.";return;}
  const btn=F("#auth-submit");btn.disabled=true;btn.textContent="One sec…";
  try{
    const endpoint=fMode==="signup"?"/auth/v1/signup":"/auth/v1/token?grant_type=password";
    const payload=fMode==="signup"?{email,password,data:{username,display_name:display}}:{email,password};
    const r=await fetch(fConfig.supabaseUrl+endpoint,{method:"POST",headers:{"Content-Type":"application/json",apikey:fConfig.supabaseAnonKey},body:JSON.stringify(payload)});
    const data=await r.json();if(!r.ok)throw new Error(data.msg||data.message||data.error_description||data.error||"Could not sign in.");
    if(!data.access_token){
      F("#auth-message").textContent="Account created! Check your email to confirm it, then switch to Sign in.";
      fSetMode("login");return;
    }
    fSession={access_token:data.access_token,refresh_token:data.refresh_token,user:data.user};localStorage.setItem(FKEY,JSON.stringify(fSession));
    await fShowApp();
  }catch(e){F("#auth-message").textContent=e.message;}
  finally{btn.disabled=false;btn.textContent=fMode==="signup"?"Create account →":"Sign in →";}
}
async function fApi(path,options={}){
  const r=await fetch(path,{...options,headers:{"Content-Type":"application/json",Authorization:"Bearer "+fSession.access_token,...options.headers}});
  const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||"Request failed.");
  return data;
}
function fRow(profile,actions=""){
  const name=profile.display_name||profile.username||"Student";
  return '<div class="friend-row"><div class="friend-avatar">'+fEsc(name.slice(0,1).toUpperCase())+'</div><div class="friend-info"><strong>'+fEsc(name)+'</strong><small>@'+fEsc(profile.username||"")+'</small></div>'+actions+'</div>';
}
async function fShowApp(){
  F("#friends-auth").classList.add("hidden");F("#friends-app").classList.remove("hidden");
  const meta=fSession.user?.user_metadata||{};
  F("#friends-welcome").textContent="Hey, "+(meta.display_name||meta.username||"student")+"!";
  await fRefresh();
}
async function fRefresh(){
  try{
    const [friends,requests]=await Promise.all([fApi("/api/friends"),fApi("/api/friends/requests")]);
    F("#friends-list").innerHTML=friends.friends.length?friends.friends.map(p=>fRow(p,'<button data-remove="'+p.id+'">Remove</button>')).join(""):'<p class="subhead">No friends yet. Search for someone by username above!</p>';
    const incoming=requests.incoming.map(x=>fRow(x.profile,'<button class="accept" data-respond="accept" data-id="'+x.id+'">Accept</button><button data-respond="decline" data-id="'+x.id+'">Decline</button>'));
    const outgoing=requests.outgoing.map(x=>fRow(x.profile,'<span class="privacy-note">Pending</span>'));
    F("#friend-requests").innerHTML=incoming.concat(outgoing).join("")||'<p class="subhead">No pending requests. Send one to get started.</p>';
    document.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Remove this friend?"))return;try{await fApi("/api/friends/"+b.dataset.remove,{method:"DELETE"});fToast("Friend removed.");fRefresh();}catch(e){fToast(e.message)}}));
    document.querySelectorAll("[data-respond]").forEach(b=>b.addEventListener("click",async()=>{try{const d=await fApi("/api/friends/respond",{method:"POST",body:JSON.stringify({requestId:b.dataset.id,action:b.dataset.respond})});fToast(d.message);fRefresh();}catch(e){fToast(e.message)}}));
  }catch(e){if(/session expired/i.test(e.message)){localStorage.removeItem(FKEY);fSession=null;fShowAuth();}else fToast(e.message);}
}
F("#auth-submit").addEventListener("click",fAuth);
document.querySelectorAll("[data-auth-mode]").forEach(b=>b.addEventListener("click",()=>fSetMode(b.dataset.authMode)));
F("#send-request").addEventListener("click",async()=>{
  const username=F("#friend-username").value.trim();if(!username){fToast("Enter a username first.");return;}
  const b=F("#send-request");b.disabled=true;
  try{const d=await fApi("/api/friends/request",{method:"POST",body:JSON.stringify({username})});fToast(d.message);F("#friend-username").value="";fRefresh();}
  catch(e){fToast(e.message);}finally{b.disabled=false;}
});
F("#refresh-friends").addEventListener("click",fRefresh);
F("#friends-signout").addEventListener("click",async()=>{try{await fetch(fConfig.supabaseUrl+"/auth/v1/logout",{method:"POST",headers:{apikey:fConfig.supabaseAnonKey,Authorization:"Bearer "+fSession.access_token}});}catch{}localStorage.removeItem(FKEY);fSession=null;fShowAuth();fToast("Signed out.");});
document.querySelector('[data-view="friends"]').addEventListener("click",()=>{if(fSession?.access_token)fRefresh();});
fInit();
