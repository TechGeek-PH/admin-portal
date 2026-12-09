(()=>{'use strict';
const container = document.querySelector('[data-statement]');
if (!container) return;
container.classList.add('statement-card');
container.innerHTML = `
  <h1>Statement of Account</h1>
  <p class="statement-message" id="msg" role="status" aria-live="polite">Loading your billing record…</p>
  <div id="summary" class="statement-summary" hidden></div>
  <button id="downloadBtn" class="btn primary" type="button" hidden>Download SOA PDF</button>
  <a id="openPdfBtn" class="btn secondary" target="_blank" rel="noopener" hidden>Open PDF</a>
  <button id="sharePdfBtn" class="btn secondary" type="button" hidden>Share or save PDF</button>
  <div id="browserFallback" hidden>
    <p>Open Billing in your phone’s browser and sign in there if asked. You can also copy the portal link.</p>
    <a id="browserBilling" class="btn secondary" href="/dashboard?external=billing#billing">Open Billing in browser</a>
    <button id="copyBillingLink" class="btn secondary" type="button">Copy browser link</button>
    <span id="browserAddress" hidden>https://client.network-techgeekph.com/dashboard#billing</span>
  </div>
  <a class="statement-back" href="/dashboard#billing">← Back to Billing</a>`;
const TOKEN_KEY='tg_client_portal_token', db=window.TechGeekSupabase, $=id=>container.querySelector('#'+id);
let ctx=null, lastPdfUrl=null, shareFile=null, pdfLibrary;
function loadPdfLibrary() {
 if (window.jspdf?.jsPDF) return Promise.resolve();
 if (!pdfLibrary) pdfLibrary = new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   script.src='https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
   script.integrity='sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk';
   script.crossOrigin='anonymous';
   script.onload=resolve;
   script.onerror=()=>{pdfLibrary=null;script.remove();reject(new Error('Could not load the PDF tools. Check your connection and try again.'))};
   document.head.appendChild(script);
 });
 return pdfLibrary;
}
const appVersion=(navigator.userAgent.match(/TechGeekPHClient\/(\d+)\.(\d+)\.(\d+)/i)||[]).slice(1).map(Number);
const inApp=appVersion.length>0 || /; wv\)|FBAN|FBAV|FB_IAB|Instagram/i.test(navigator.userAgent);
function supportsNativeSave() {
 const onDashboard=/^\/dashboard\/?$/.test(location.pathname);
 const [major,minor,patch]=appVersion;
 const supportsDashboard=major>3 || (major===3 && (minor>1 || (minor===1 && patch>=4)));
 return typeof window.TechGeekPdf?.postMessage==='function' && (!onDashboard || supportsDashboard);
}
$('copyBillingLink').addEventListener('click',async()=>{
 const url='https://client.network-techgeekph.com/dashboard#billing';
 try { await navigator.clipboard.writeText(url);setMsg('Portal link copied. Paste it into your browser and open Billing.','ok'); }
 catch { $('browserAddress').hidden=false;setMsg('Copy the portal address shown below.'); }
});
$('sharePdfBtn').addEventListener('click',async()=>{
 if (!shareFile) return;
 try { await navigator.share({files:[shareFile]}); }
 catch(e) { if (e.name!=='AbortError') setMsg('Unable to share this PDF. Use Open PDF or open Billing in your browser.','err'); }
});
const num=v=>Number(v||0),moneyText=v=>num(v).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtDate=v=>{if(!v)return'--';try{return new Intl.DateTimeFormat('en-PH',{year:'numeric',month:'short',day:'numeric'}).format(new Date(String(v).slice(0,10)+'T00:00:00'))}catch(_){return String(v)}};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function setMsg(t,k=''){const el=$('msg');el.textContent=t;el.className='statement-message'+(k?' '+k:'')}
async function rpc(name,args){if(!db)throw new Error('Portal connection is not ready.');const r=await db.rpc(name,args);if(r.error)throw r.error;return r.data}
function paid(x){return (x?.balance!=null&&String(x.balance).trim()!==''&&Number.isFinite(Number(x.balance))&&Number(x.balance)<=0)||['PAID','SETTLED'].includes(String(x?.billing_status||'').trim().toUpperCase())}
function paymentFor(r,b){return (r.payments||[]).find(p=>String(p.billing_id||'')===String(b.billing_id||''))||{}}
function reference(b,p){return b.payment_reference||p.gateway_reference||p.client_reference||'--'}
function soaNo(c,b){const raw=String(b.billing_period||b.due_date||'').match(/(20\d{2})\D?(0[1-9]|1[0-2])/);const ym=raw?raw[1]+raw[2]:new Date().toISOString().slice(0,7).replace('-','');return 'SOA-'+ym+'-'+String(c.account_no||'CLIENT')}
function summaryHtml(c,b,p){return [['Account Number',c.account_no],['Client Name',c.client_name],['SOA Number',soaNo(c,b)],['Billing Period',b.billing_period],['Due Date',fmtDate(b.due_date)],['Amount Paid','PHP '+moneyText(b.amount_paid)],['Remaining Balance','PHP '+moneyText(b.balance)],['Payment Reference',reference(b,p)],['Status','PAID']].map(([a,v])=>`<div class="row"><span>${esc(a)}</span><b>${esc(v||'--')}</b></div>`).join('')}
async function logoData(){try{const r=await fetch('../assets/TechGeekPH%20-%20logo.png',{cache:'no-store'});const blob=await r.blob();return await new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=rej;fr.readAsDataURL(blob)})}catch(_){return null}}
function txt(pdf,t,x,y,opt={}){pdf.setFont(opt.font||'courier',opt.bold?'bold':'normal');pdf.setFontSize(opt.size||9);pdf.setTextColor(opt.gray??30);pdf.text(String(t??''),x,y,opt.align?{align:opt.align}:undefined)}
function line(pdf,x1,y1,x2,y2,w=.25){pdf.setDrawColor(30);pdf.setLineWidth(w);pdf.line(x1,y1,x2,y2)}
function rect(pdf,x,y,w,h,lw=.35){pdf.setDrawColor(30);pdf.setLineWidth(lw);pdf.rect(x,y,w,h)}
function peso(pdf,v,x,y,opt={}){const s=moneyText(v);pdf.setFont('courier',opt.bold?'bold':'normal');pdf.setFontSize(opt.size||9);pdf.setTextColor(20);const align=opt.align||'left';if(align==='right'){const full='P '+s;pdf.text(full,x,y,{align:'right'});const width=pdf.getTextWidth(full);const px=x-width+0.3;line(pdf,px,y-2.15,px+2.7,y-2.15,.16);line(pdf,px,y-1.2,px+2.7,y-1.2,.16)}else{pdf.text('P',x,y);line(pdf,x+.15,y-2.15,x+2.85,y-2.15,.16);line(pdf,x+.15,y-1.2,x+2.85,y-1.2,.16);pdf.text(s,x+5,y)}}
function fit(pdf,t,max,size=8){pdf.setFont('courier','normal');pdf.setFontSize(size);const s=String(t||'--');if(pdf.getTextWidth(s)<=max)return s;let out=s;while(out.length>3&&pdf.getTextWidth(out+'…')>max)out=out.slice(0,-1);return out+'…'}
function nativeSavePdf(blob,filename){
 const bridge=window.TechGeekPdf;
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  let timer;
  const cleanup=()=>{clearTimeout(timer);bridge.onmessage=null};
  bridge.onmessage=event=>{
   try{const reply=JSON.parse(event.data);cleanup();if(reply.status==='saved')resolve(reply.message);else reject(new Error(reply.message||'PDF was not saved.'))}
   catch(_){cleanup();reject(new Error('Invalid response from Android PDF saver.'))}
  };
  reader.onerror=()=>{cleanup();reject(new Error('Unable to read the generated PDF.'))};
  reader.onload=()=>{
   try{
    const base64=String(reader.result).split(',')[1];
    if(!base64)throw new Error('Generated PDF is empty.');
    timer=setTimeout(()=>{cleanup();reject(new Error('Could not confirm the save. Check Downloads before retrying.'))},300000);
    bridge.postMessage(JSON.stringify({filename,base64}));
   }catch(error){cleanup();reject(error)}
  };
  reader.readAsDataURL(blob);
 });
}
async function makePdf(){if(!ctx)throw new Error('Billing record is not ready.');const record=ctx,{c,b,p}=record;const btn=$('downloadBtn');btn.disabled=true;btn.textContent='Preparing PDF…';try{
 await loadPdfLibrary();
 const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4'}),logo=await logoData(),W=210;
 if(logo)try{pdf.addImage(logo,'PNG',11,12,45,18)}catch(_){}
 txt(pdf,'TECHGEEKPH SOLUTIONS & SERVICES INC.',151,12,{bold:true,size:10,align:'center'});
 txt(pdf,'Lt. 74, Road 4, Purok 1, ABNAI Street',151,19,{size:8,align:'center',gray:80});
 txt(pdf,'Barangay Santa Ana, Taytay, Rizal',151,24,{size:8,align:'center',gray:80});
 txt(pdf,'Contact No.: +63 965 075 3950 / +63 993 741 8007',151,29,{size:7.5,align:'center',gray:80});
 txt(pdf,'Email: contactus.taytay@gmail.com',151,34,{size:7.5,align:'center',gray:80});
 txt(pdf,'Website: https://techgeekph.net',151,39,{size:7.5,align:'center',gray:80});
 txt(pdf,'STATEMENT OF ACCOUNT',105,50,{bold:true,size:20,align:'center'});

 // Main client / SOA information box
 rect(pdf,10,56,190,30,.45);line(pdf,108,56,108,86,.35);line(pdf,151,56,151,86,.35);line(pdf,108,71,200,71,.35);
 txt(pdf,fit(pdf,String(c.client_name||'').toUpperCase(),88,11),14,65,{bold:true,size:11});
 txt(pdf,fit(pdf,String(c.service_address||'').toUpperCase(),89,9),14,73,{size:9,gray:75});
 txt(pdf,'CONTACT NO.: '+String(c.phone||c.phone_masked||'--'),14,81,{size:8.5,gray:75});
 txt(pdf,'Account Number',129.5,62.5,{bold:true,size:7.5,align:'center'});txt(pdf,c.account_no||'--',129.5,68,{size:9,align:'center',gray:80});
 txt(pdf,'SOA Number',175.5,62.5,{bold:true,size:7.5,align:'center'});txt(pdf,soaNo(c,b),175.5,68,{size:8,align:'center',gray:80});
 txt(pdf,'Statement Date',129.5,77,{bold:true,size:7.5,align:'center'});txt(pdf,fmtDate(b.date_paid||p.payment_date||new Date().toISOString()),129.5,83,{size:8.5,align:'center',gray:80});
 txt(pdf,'Billing Period',175.5,77,{bold:true,size:7.5,align:'center'});txt(pdf,b.billing_period||'--',175.5,83,{size:8.5,align:'center',gray:80});

 // Summary strip
 rect(pdf,10,88,190,17,.45);for(const x of [57.5,105,152.5])line(pdf,x,88,x,105,.35);line(pdf,10,96,200,96,.35);
 [['Remaining Balance',33.75],['Amount Billed',81.25],['Due Date',128.75],['Plan',176.25]].forEach(([t,x])=>txt(pdf,t,x,93.7,{bold:true,size:7.5,align:'center'}));
 peso(pdf,b.balance,33.75,102,{align:'center',size:10});peso(pdf,b.amount_due,81.25,102,{align:'center',size:10});txt(pdf,fmtDate(b.due_date),128.75,102,{size:8.5,align:'center',gray:80});txt(pdf,fit(pdf,[c.plan,c.speed].filter(Boolean).join(' / ').toUpperCase(),42,8),176.25,102,{size:8,align:'center',gray:80});

 const prev=num(b.previous_balance),adj=num(b.adjustments),paidAmt=num(b.amount_paid),base=num(b.base_charge)||Math.max(0,num(b.amount_due)-prev-num(b.penalty)-num(b.reconnection_fee)-num(b.extension_fee)-num(b.processing_fee)-Math.max(adj,0)+Math.max(-adj,0));
 const addAdj=Math.max(adj,0),discount=Math.max(-adj,0),rext=num(b.reconnection_fee)+num(b.extension_fee),other=num(b.penalty)+num(b.processing_fee)+addAdj,currentTotal=Math.max(0,base+rext+other-discount),prevRemain=Math.max(0,prev+addAdj-paidAmt);
 let y=116;txt(pdf,'PREVIOUS CHARGES:',14,y,{bold:true,size:10});y+=7;
 const charge=(label,val,bold=false)=>{txt(pdf,label,14,y,{size:9,bold,gray:bold?20:80});peso(pdf,val,170,y,{align:'right',size:9,bold});y+=6.5};
 charge('Previous Bill Balance',prev);charge('Payments received (Thank you)',paidAmt);charge('Add Adjustment',addAdj);line(pdf,130,y-3.2,170,y-3.2,.25);charge('Remaining balance from Previous Bill',prevRemain);
 y+=3;txt(pdf,'CURRENT CHARGES:',14,y,{bold:true,size:10});y+=7;charge('Monthly Internet Fee --',base);charge('Reconnection / Extension Fee',rext);charge('Other Charges',other);charge('Discount / Rebate',discount);line(pdf,130,y-3.2,170,y-3.2,.25);charge('Total Current Charges',currentTotal);
 y+=2;line(pdf,130,y-3,170,y-3,.35);txt(pdf,'TOTAL AMOUNT DUE:',14,y+2,{bold:true,size:11});peso(pdf,b.balance,170,y+2,{align:'right',bold:true,size:12});

 // Reminder box
 y+=10;rect(pdf,14,y,182,25,.35);line(pdf,14,y+8,196,y+8,.3);txt(pdf,'IMPORTANT REMINDERS',18,y+5.5,{bold:true,size:9.5});
 txt(pdf,'Please settle your account on or before the due date to avoid service',18,y+14,{size:7.7,gray:80});txt(pdf,'interruption. For questions, contact TechGeekPH support.',18,y+19,{size:7.7,gray:80});

 // Keep the detachable stub and its signature lines inside the printable A4 area.
 const stubY = 238;
 pdf.setLineDashPattern([1.5,1.2],0); line(pdf,10,stubY,200,stubY); pdf.setLineDashPattern([],0);
 txt(pdf,'Billing stub',105,stubY+5,{bold:true,align:'center'});
 const stubField=(label,value,x,y)=>{txt(pdf,label,x,y,{bold:true,size:8});txt(pdf,fit(pdf,value,58,8),x+32,y,{size:8,gray:80})};
 stubField('Account number',c.account_no,10,251); stubField('Due date',fmtDate(b.due_date),108,251);
 stubField('Name',c.client_name,10,258); stubField('SOA number',soaNo(c,b),108,258);
 stubField('Contact no.',c.phone||c.phone_masked,10,265); stubField('Balance','PHP '+moneyText(b.balance),108,265);
 line(pdf,17,281,89,281); line(pdf,117,281,189,281);
 txt(pdf,'Received by / signature over printed name',53,286,{size:7,align:'center'});
 txt(pdf,'Date and time',153,286,{size:7,align:'center'});

 const safe=String(b.billing_id||c.account_no||'SOA').replace(/[^A-Za-z0-9_-]+/g,'-');
  const pdfBlob=pdf.output('blob');
  if(!pdfBlob||!pdfBlob.size)throw new Error('Generated PDF file is empty.');
  const filename='TechGeekPH-SOA-'+safe.slice(0,120)+'.pdf';
  if(ctx!==record || localStorage.getItem(TOKEN_KEY)!==record.token) throw new Error('Your account changed. Reopen the statement from Billing.');
  if(supportsNativeSave()){
   if(pdfBlob.size>5*1024*1024)throw new Error('SOA PDF exceeds the 5 MB app download limit.');
   btn.textContent='Saving PDF…';
   try { const message=await nativeSavePdf(pdfBlob,filename); setMsg(message,'ok'); }
   catch(error){ $('browserFallback').hidden=false; throw error; }
   return;
  }
  if(lastPdfUrl)URL.revokeObjectURL(lastPdfUrl);
  lastPdfUrl=URL.createObjectURL(pdfBlob);
  const manual=$('openPdfBtn');manual.href=lastPdfUrl;manual.hidden=false;
  if(typeof File==='function' && typeof navigator.canShare==='function'){
   const file=new File([pdfBlob],filename,{type:'application/pdf'});
   if(navigator.canShare({files:[file]})){shareFile=file;$('sharePdfBtn').hidden=false;}
  }
  if(inApp){
   $('browserFallback').hidden=false;
   setMsg('PDF ready. For a direct download, update the TechGeekPH app or open Billing in your browser.');
   return;
  }
  const link=document.createElement('a');link.href=lastPdfUrl;link.download=filename;
  document.body.appendChild(link);link.click();link.remove();
  setMsg('SOA PDF prepared. Check Downloads, or tap Open PDF.','ok')
 }finally{btn.disabled=false;btn.textContent='Download SOA PDF'}}
function clearStatement() {
 ctx=null; shareFile=null;
 if(lastPdfUrl) URL.revokeObjectURL(lastPdfUrl);
 lastPdfUrl=null;
 $('summary').replaceChildren(); $('summary').hidden=true;
 for(const id of ['downloadBtn','openPdfBtn','sharePdfBtn','browserFallback']) $(id).hidden=true;
 $('openPdfBtn').removeAttribute('href');
}
let generation=0;
async function init(){
 const current=++generation;
 clearStatement();
 try {
  const token=localStorage.getItem(TOKEN_KEY);
  if(!token) throw new Error('Please sign in to the Client Portal first.');
  const billingId=new URLSearchParams(location.search).get('billing_id');
  if(!billingId) throw new Error('Billing ID is missing.');
  const r=await rpc('client_portal_get_data',{p_token:token});
  if(current!==generation || token!==localStorage.getItem(TOKEN_KEY)) return;
  if(!r?.ok) throw new Error(r?.message||'Unable to load client data.');
  const b=(r.recent_bills||[]).find(x=>String(x.billing_id||'')===billingId);
  if(!b) throw new Error('This billing record was not found in your account.');
  if(!paid(b)) throw new Error('SOA PDF is available after the bill is fully paid.');
  const c=r.client||{},p=paymentFor(r,b);
  ctx={c,b,p,token};
  $('summary').innerHTML=summaryHtml(c,b,p); $('summary').hidden=false; $('downloadBtn').hidden=false;
  $('browserFallback').hidden=!(inApp && !supportsNativeSave());
  setMsg('SOA ready. Tap Download SOA PDF to save it to your device.','ok');
 }catch(e){if(current===generation)setMsg(e.message||'Unable to prepare SOA.','err')}
}
$('downloadBtn').addEventListener('click',()=>makePdf().catch(e=>setMsg(e.message||'Unable to download PDF.','err')));
window.addEventListener('pagehide',()=>{++generation;clearStatement()});
window.addEventListener('pageshow',e=>{if(e.persisted)init()});
const pane=container.closest('.pane');
if(pane) {
 const app=document.getElementById('appView');
 const account=document.getElementById('topAccount');
 let active=account?.textContent;
 const observer=new MutationObserver(()=>{
   if(!pane.classList.contains('active') || app.classList.contains('hidden')) {++generation;clearStatement();return}
   if(account?.textContent!==active){active=account?.textContent;init()}
 });
 observer.observe(pane,{attributes:true,attributeFilter:['class']});
 observer.observe(app,{attributes:true,attributeFilter:['class']});
 if(account)observer.observe(account,{childList:true,subtree:true,characterData:true});
}
init();
})();
