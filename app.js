/* =====================================================================
   RESQ BACKEND / LOGIC  |  Requires items.js (SAMPLE_ITEMS) loaded first
   ===================================================================== */

/* ---------- Shared config: backend developer reads the model link here ---------- */
const RESQ_CONFIG = { modelUrl: null, demoMode: false, model: null };
/* Minimum real confidence (0-1) needed to accept a prediction. Below this, the item is treated as not recognizable. */
const CONF_THRESHOLD = 0.75;
window.RESQ_CONFIG = RESQ_CONFIG;

/* ---------- Helpers ---------- */
const $ = id => document.getElementById(id);
const scrollTo_ = id => { const el=$(id); el.scrollIntoView({ behavior:'smooth', block:'start' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); };
function updateSys(){ /* status readout removed in wireframe layout */ }
let toastTimer;
function toast(msg){ const t=$('toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove('show'),2600); }

/* ---------- Setup modal / model link ---------- */
const modal = $('setupModal'), input = $('modelLink'), errBox = $('linkError');

function validateLink(value){
  const v = value.trim();
  if(!v) return 'Enter your Teachable Machine link to continue.';
  let u; try { u = new URL(v); } catch { return 'That is not a valid URL. Start with https://, for example https://teachablemachine.withgoogle.com/models/abc123/'; }
  if(!['http:','https:'].includes(u.protocol)) return 'The link must start with http:// or https://.';
  return '';
}
function showError(msg){ errBox.textContent=msg; errBox.classList.toggle('show',!!msg); input.classList.toggle('invalid',!!msg); }
function openModal(){ input.value = RESQ_CONFIG.modelUrl || ''; showError(''); modal.classList.add('open'); input.focus(); }
function closeModal(){ modal.classList.remove('open'); }

/* Loads the Teachable Machine image model from the shareable link */
async function loadModel(url){
  if(typeof tmImage==='undefined') throw new Error('Teachable Machine library failed to load. Check your internet connection.');
  const base = url.trim().split('?')[0].replace(/\/(model|metadata)\.json$/,'').replace(/\/+$/,'') + '/';
  return await tmImage.load(base+'model.json', base+'metadata.json');
}
$('connectBtn').addEventListener('click',async()=>{
  const msg = validateLink(input.value);
  if(msg){ showError(msg); input.focus(); return; }
  const btn=$('connectBtn'); btn.disabled=true; const label=btn.textContent; btn.textContent='LOADING MODEL…';
  try{
    RESQ_CONFIG.model = await loadModel(input.value);
    RESQ_CONFIG.modelUrl = input.value.trim();
    RESQ_CONFIG.demoMode = false;
    closeModal(); updateSys(); toast('Model loaded');
  }catch(err){
    showError('Could not load the model. Check that the link is correct and the model is shared publicly. ('+(err.message||err)+')');
  }finally{ btn.disabled=false; btn.textContent=label; }
});
$('demoBtn').addEventListener('click',()=>{ RESQ_CONFIG.demoMode = true; RESQ_CONFIG.model = null; closeModal(); updateSys(); toast('Demo mode: sample data only'); });
input.addEventListener('input',()=>showError(''));
input.addEventListener('keydown',e=>{ if(e.key==='Enter') $('connectBtn').click(); });
$('settingsBtn').addEventListener('click',openModal);
document.addEventListener('keydown',e=>{ if(e.key==='Escape' && (RESQ_CONFIG.modelUrl||RESQ_CONFIG.demoMode)) closeModal(); });

/* ---------- Camera ---------- */
const screenEl=$('screen'), video=$('webcam'), camBtn=$('camBtn'), camMsg=$('camMsg');
let stream=null;

function setCam(on){
  screenEl.classList.toggle('live',on);
  $('camStatus').textContent = on ? 'Camera live' : 'Camera off';
  $('camBtnText').textContent = on ? 'STOP CAMERA' : 'START CAMERA';
  camBtn.classList.toggle('btn-danger',on); camBtn.classList.toggle('btn-ghost',!on);
  updateSys();
}
async function startCamera(){
  camMsg.textContent='';
  if(!navigator.mediaDevices?.getUserMedia){ camMsg.textContent='This browser does not support camera access. Use the demo scan instead.'; return; }
  try{
    stream = await navigator.mediaDevices.getUserMedia({ video:{ facingMode:'user' }, audio:false });
    video.srcObject = stream; setCam(true);
  }catch(err){
    camMsg.textContent = err.name==='NotAllowedError' ? 'Camera access was blocked. Allow it in your browser settings and try again.' : 'No camera found. You can still try SCAN ITEM with sample data.';
  }
}
function stopCamera(){ stream?.getTracks().forEach(t=>t.stop()); stream=null; video.srcObject=null; setCam(false); }
camBtn.addEventListener('click',()=> stream ? stopCamera() : startCamera());

/* ---------- Scan (SIMULATED) ---------- */
let current=null, scanning=false;

/* Matches a Teachable Machine class name to an entry in SAMPLE_ITEMS (by id or name) */
const norm = t => String(t).toLowerCase().replace(/[^a-z0-9]/g,'');
function findItem(className){
  const c = norm(className);
  return SAMPLE_ITEMS.find(i => norm(i.id)===c || norm(i.name)===c || norm(i.name.split('/')[0])===c) || null;
}
const wait = ms => new Promise(r=>setTimeout(r,ms));

/* Returns { item, confidence } for a recognized item, or null when not recognizable / not listed.
   Real mode: reads the live webcam through the Teachable Machine model (averaged over a few frames).
   Demo mode: still returns a random sample item. */
async function detectItem(){
  if(RESQ_CONFIG.demoMode || !RESQ_CONFIG.model){
    await wait(2200);
    const pool = SAMPLE_ITEMS.filter(i=>i.id!==current?.id);
    const item = pool[Math.floor(Math.random()*pool.length)];
    return { item, confidence:item.confidence };
  }
  const FRAMES = 5, totals = {};
  for(let n=0; n<FRAMES; n++){
    const preds = await RESQ_CONFIG.model.predict(video);
    preds.forEach(p => { totals[p.className] = (totals[p.className]||0) + p.probability; });
    await wait(300);
  }
  const best = Object.entries(totals).map(([name,sum])=>({ name, confidence:sum/FRAMES })).sort((a,b)=>b.confidence-a.confidence)[0];
  const item = best && findItem(best.name);
  if(!item || best.confidence < CONF_THRESHOLD) return null;
  return { item, confidence:best.confidence };
}
async function scan(){
  if(scanning) return;
  if(!RESQ_CONFIG.demoMode && RESQ_CONFIG.model && (!stream || video.readyState<2)){ toast('Start the camera first, then press SCAN ITEM'); return; }
  scanning=true; $('scanBtn').disabled=true; screenEl.classList.add('scanning');
  let found=null;
  try{ found = await detectItem(); }catch(err){ console.error(err); toast('Scan failed. Please try again.'); screenEl.classList.remove('scanning'); $('scanBtn').disabled=false; scanning=false; return; }
  screenEl.classList.remove('scanning'); $('scanBtn').disabled=false; scanning=false;
  if(found) displayResult({ ...found.item, confidence:found.confidence });  // real confidence overrides the sample value
  else showUnrecognized();
}
$('scanBtn').addEventListener('click',scan);

/* BACKEND: call displayResult(item) with the model's response to update the UI */
function displayResult(item){
  current=item; updateSys();
  $('result').classList.remove('no-match');
  $('itemName').textContent=item.name;
  $('itemDesc').textContent=item.description;
  $('itemFact').textContent=item.funFact;
  const pct=Math.round(item.confidence*1000)/10;  // real confidence, one decimal (e.g. 87.4%)
  $('confText').textContent=pct.toFixed(1)+'%';
  $('confBar').style.width='0';
  $('result').classList.add('has-item');
  requestAnimationFrame(()=>requestAnimationFrame(()=>{ $('confBar').style.width=pct+'%'; }));
  setVideo(item);
}
/* Shown when the model can't match the scan to a listed item */
function showUnrecognized(){
  current=null; updateSys();
  $('result').classList.remove('has-item'); $('result').classList.add('no-match');
  $('confBar').style.width='0';
  showNoScan();
}
function resetResult(){ current=null; updateSys(); $('result').classList.remove('has-item','no-match'); $('confBar').style.width='0'; }
window.RESQ = { displayResult, resetResult }; // handy entry points for the integration developer

/* ---------- Video section ---------- */
const localVideo=$('localVideo');
/* Start / reset state: black screen, no item scanned yet */
function showNoScan(){
  localVideo.pause(); localVideo.removeAttribute('src'); localVideo.load();
  $('videoItemName').style.display='none';
  $('player').classList.add('no-video','idle');
  $('videoMsg').textContent='No scanned item yet.';
  $('videoPathHint').textContent='Scan an item to watch its tutorial.';
}
function setVideo(item){
  $('videoItemName').textContent=item.name;
  $('videoItemName').style.display='';
  $('player').classList.remove('idle');
  $('videoMsg').textContent='Video file not found for this item yet.';
  /* File path comes from videos.js (RESQ_VIDEOS), matched by item.id */
  const path=(RESQ_VIDEOS[item.id]||'').trim();
  localVideo.pause();
  $('player').classList.toggle('no-video',!path);
  $('videoPathHint').textContent=path ? 'Expected file: '+path : 'Add a file name for this item in videos.js';
  if(path){ localVideo.src=path; localVideo.load(); }
  else{ localVideo.removeAttribute('src'); localVideo.load(); }
}
/* If the file is missing or can't be played, show the "not found" message */
localVideo.addEventListener('error',()=>{ if(localVideo.getAttribute('src')) $('player').classList.add('no-video'); });

/* ---------- Navigation + reset ---------- */
$('showVideoBtn').addEventListener('click',()=>scrollTo_('video'));
$('backBtn').addEventListener('click',()=>scrollTo_('scanner'));
$('scanAgainBtn').addEventListener('click',()=>{ resetResult(); showNoScan(); scrollTo_('scanner'); });

showNoScan(); // Section 2 starts black until an item is scanned

/* ---------- Light / Dark theme toggle (saved in localStorage) ---------- */
const THEME_KEY='resq-theme';
function applyTheme(t){
  document.documentElement.setAttribute('data-theme',t);
  const dark=t==='dark';
  $('themeText').textContent = dark ? 'LIGHT MODE' : 'DARK MODE';
  $('themeBtn').setAttribute('aria-pressed',dark);
  $('themeBtn').setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');
}
$('themeBtn').addEventListener('click',()=>{
  const next = document.documentElement.getAttribute('data-theme')==='dark' ? 'light' : 'dark';
  applyTheme(next);
  try{ localStorage.setItem(THEME_KEY,next); }catch(e){}
});
applyTheme(document.documentElement.getAttribute('data-theme')==='dark' ? 'dark' : 'light');

updateSys();
window.addEventListener('beforeunload',stopCamera);
