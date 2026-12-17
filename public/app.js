const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
let selectedMode = "worksheet";
let uploadedData = null;
let currentResult = null;
let library = JSON.parse(localStorage.getItem("studyforge-library") || "[]");
let activeTab = "questions";

function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2300)}
function navigate(view){$$(".view").forEach(v=>v.classList.toggle("active",v.id===`view-${view}`));$$(".nav-item").forEach(n=>n.classList.toggle("active",n.dataset.view===view));$("#crumb-current").textContent=({dashboard:"Overview",create:"Create study set",library:"My study sets",friends:"Friends",results:"Study set"})[view]||"Overview";if(view==="library")renderLibrary();window.scrollTo({top:0,behavior:"smooth"})}
$$("[data-view]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.view)));
$$("[data-go]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.go)));
$$("[data-mode]").forEach(b=>b.addEventListener("click",()=>{selectMode(b.dataset.mode);navigate("create")}));
function selectMode(mode){selectedMode=mode;$$(".format-option").forEach(b=>{b.classList.toggle("selected",b.dataset.mode===mode);$("i",b).textContent=b.dataset.mode===mode?"✓":""})}
$$(".format-option").forEach(b=>b.addEventListener("click",()=>selectMode(b.dataset.mode)));

const input=$("#file-input"), drop=$("#dropzone");
input.addEventListener("change",e=>{if(e.target.files[0])loadFile(e.target.files[0])});
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add("dragover")}));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove("dragover")}));
drop.addEventListener("drop",e=>{const f=e.dataTransfer.files[0];if(f)loadFile(f)});
function loadFile(file){
 const allowed=["application/pdf","image/png","image/jpeg","image/webp","image/gif"];
 if(!allowed.includes(file.type)){toast("Choose a PDF, PNG, JPG, WEBP, or GIF file.");return}
 const isPdf=file.type==="application/pdf", maxSize=isPdf?20*1024*1024:8*1024*1024;
 if(file.size>maxSize){toast(isPdf?"That PDF is over 20 MB. Try a smaller one.":"That image is over 8 MB. Try a smaller one.");return}
 const reader=new FileReader();reader.onload=()=>{
  uploadedData={data:reader.result,mimeType:file.type,filename:file.name};
  const isImage=file.type.startsWith("image/");
  $("#preview").classList.toggle("hidden",!isImage);$("#pdf-preview").classList.toggle("hidden",isImage);
  if(isImage)$("#preview").src=reader.result;else $("#pdf-filename").textContent=file.name;
  $("#preview-wrap").classList.remove("hidden");
  drop.querySelectorAll(":scope > :not(.preview-wrap):not(input)").forEach(x=>x.classList.add("hidden"));
  toast(isPdf?"PDF added — ready to analyze!":"Image added — looking good!");
 };reader.readAsDataURL(file)
}
function clearFile(){uploadedData=null;input.value="";$("#preview-wrap").classList.add("hidden");$("#preview").classList.add("hidden");$("#pdf-preview").classList.add("hidden");drop.querySelectorAll(":scope > :not(.preview-wrap):not(input)").forEach(x=>x.classList.remove("hidden"))}
$("#remove-file").addEventListener("click",e=>{e.preventDefault();e.stopPropagation();clearFile()});

$("#generate-btn").addEventListener("click",async()=>{
 const error=$("#error-box");error.classList.add("hidden");
 if(!uploadedData){error.textContent="Upload a PDF or a photo of your notes first.";error.classList.remove("hidden");return}
 const btn=$("#generate-btn");btn.disabled=true;btn.innerHTML="✦ Reading your material…";btn.style.opacity=".7";
 try{
  const res=await fetch("/api/study",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({fileData:uploadedData.data,mimeType:uploadedData.mimeType,filename:uploadedData.filename,mode:selectedMode,subject:$("#subject").value,level:$("#level").value,focus:$("#focus").value})});
  const data=await res.json();if(!res.ok)throw new Error(data.error||"Could not generate your study set.");
  currentResult=data;currentResult.mode=selectedMode;currentResult.createdAt=new Date().toISOString();library.unshift(currentResult);library=library.slice(0,30);localStorage.setItem("studyforge-library",JSON.stringify(library));renderResults();navigate("results");toast("Your study set is ready!");
 }catch(err){error.textContent=err.message;error.classList.remove("hidden")}
 finally{btn.disabled=false;btn.innerHTML='Generate with AI <span>→</span>';btn.style.opacity="1"}
});


$("#demo-btn").addEventListener("click",()=>{
 currentResult={
  title:"Algebra 1 — Solving Equations",subject:"Algebra 1",mode:"worksheet",createdAt:new Date().toISOString(),
  summary:"Practice isolating variables using inverse operations. Work one step at a time and check each solution by substituting it back into the original equation.",
  keyTopics:["Inverse operations","One-step equations","Two-step equations","Checking solutions"],
  questions:[
   {question:"Solve: x + 7 = 19",type:"Warm-up",answer:"x = 12",explanation:"Subtract 7 from both sides: x = 19 − 7 = 12."},
   {question:"Solve: 4x = 28",type:"Practice",answer:"x = 7",explanation:"Divide both sides by 4: x = 28 ÷ 4 = 7."},
   {question:"Solve: 3x + 5 = 20",type:"Practice",answer:"x = 5",explanation:"Subtract 5: 3x = 15. Divide by 3: x = 5."},
   {question:"Solve: 2(x − 4) = 18",type:"Challenge",answer:"x = 13",explanation:"Divide by 2: x − 4 = 9. Add 4: x = 13."}
  ],
  flashcards:[{front:"What is an inverse operation?",back:"An operation that undoes another operation, such as addition and subtraction."},{front:"How do you solve 5x = 30?",back:"Divide both sides by 5. x = 6."},{front:"How can you check a solution?",back:"Substitute your value for the variable in the original equation and verify both sides are equal."}],
  methods:[{name:"Solve in reverse order",why:"Undo operations in the reverse order they were applied.",steps:["Undo addition or subtraction first.","Undo multiplication or division next.","Check your answer in the original equation."]}],
  answerKey:[{number:1,answer:"x = 12",explanation:"19 − 7 = 12."},{number:2,answer:"x = 7",explanation:"28 ÷ 4 = 7."},{number:3,answer:"x = 5",explanation:"(20 − 5) ÷ 3 = 5."},{number:4,answer:"x = 13",explanation:"18 ÷ 2 + 4 = 13."}]
 };
 library.unshift(currentResult);library=library.slice(0,30);localStorage.setItem("studyforge-library",JSON.stringify(library));
 renderResults();navigate("results");toast("Free sample loaded — no AI credits used!");
});
\nfunction esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function renderResults(){
 $("#result-title").textContent=currentResult.title||"Your study set";
 $("#result-subtitle").textContent=`${currentResult.subject||"Study material"} · ${new Date(currentResult.createdAt||Date.now()).toLocaleDateString()}`;
 $("#result-summary").textContent=currentResult.summary||"Your material has been organized into a study set.";
 $("#topic-chips").innerHTML=(currentResult.keyTopics||[]).map(t=>`<span class="chip">${esc(t)}</span>`).join("");
 activeTab=currentResult.mode==="flashcards"?"flashcards":currentResult.mode==="study"?"methods":"questions";
 $$(".result-tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===activeTab));renderTab()
}
function renderTab(){
 const host=$("#result-content");
 if(activeTab==="questions"){
  const qs=currentResult.questions||[];
  host.innerHTML=qs.length?qs.map((q,i)=>`<article class="question-card"><div class="question-meta">QUESTION ${i+1} · ${esc(q.type||"PRACTICE")}</div><h3>${esc(q.question)}</h3><button class="answer-toggle">Reveal hint / answer</button><div class="answer-text"><b>Answer:</b> ${esc(q.answer)}<br><br>${esc(q.explanation||"")}</div></article>`).join(""):'<p class="subhead">No practice questions were returned. Try generating another format.</p>';
  $$(".answer-toggle",host).forEach(b=>b.addEventListener("click",()=>{const a=b.nextElementSibling;a.classList.toggle("show");b.textContent=a.classList.contains("show")?"Hide answer":"Reveal hint / answer"}));
 }else if(activeTab==="flashcards"){
  host.innerHTML='<p class="flash-hint">Tap a card to flip it and reveal the answer.</p>'+((currentResult.flashcards||[]).map((c,i)=>`<article class="flashcard"><small>FLASHCARD ${i+1} · TAP TO FLIP</small><strong class="front">${esc(c.front)}</strong><span class="back">${esc(c.back)}</span></article>`).join("")||'<p class="subhead">No flashcards were returned for this set.</p>');
  $$(".flashcard",host).forEach(c=>c.addEventListener("click",()=>c.classList.toggle("flipped")));
 }else if(activeTab==="methods"){
  host.innerHTML=(currentResult.methods||[]).map(m=>`<article class="method-card"><div class="question-meta">STUDY METHOD</div><h3>${esc(m.name)}</h3><p>${esc(m.why||"")}</p><ol>${(m.steps||[]).map(s=>`<li>${esc(s)}</li>`).join("")}</ol></article>`).join("")||'<p class="subhead">No study methods were returned.</p>';
 }else{
  host.innerHTML=(currentResult.answerKey||[]).map((a,i)=>`<div class="answer-row"><strong>${esc(a.number||i+1)}. ${esc(a.answer)}</strong><p>${esc(a.explanation||"")}</p></div>`).join("")||'<p class="subhead">No answer key was returned.</p>';
 }
}
$$(".result-tab").forEach(b=>b.addEventListener("click",()=>{activeTab=b.dataset.tab;$$(".result-tab").forEach(x=>x.classList.toggle("active",x===b));renderTab()}));
function renderLibrary(){
 const host=$("#library-list");
 if(!library.length){host.innerHTML='<div class="empty-state"><span>▤</span><h3>Your library is waiting</h3><p>Create your first study set and it will appear here.</p><button class="primary-btn" data-go="create">Create a study set</button></div>';host.querySelector("[data-go]").addEventListener("click",()=>navigate("create"));return}
 host.innerHTML=library.map((item,i)=>`<div class="library-item"><div><strong>${esc(item.title||"Untitled study set")}</strong><small>${esc(item.subject||"Study material")} · ${new Date(item.createdAt).toLocaleDateString()}</small></div><button data-open="${i}">Open study set →</button></div>`).join("");
 $$("[data-open]",host).forEach(b=>b.addEventListener("click",()=>{currentResult=library[Number(b.dataset.open)];renderResults();navigate("results")}));
}
