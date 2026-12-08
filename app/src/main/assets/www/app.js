/* SAND POS — local-first POS and inventory.
   APP_VERSION must match android/app/build.gradle.kts versionName.
   Screens: sale, products, purchases, suppliers, customers, credit, invoices, reports, more.
   All data local (SQLite in IndexedDB). Features gated through Plan.on(flag). */
/* Page-level failures never reach the shell on their own; record them so a frozen screen has a reason. */
window.addEventListener('error', e => {
  try { if(window.SandNative && window.SandNative.jsError) window.SandNative.jsError('error: ' + (e.message||'') + ' @' + (e.lineno||0) + ':' + (e.colno||0) + ' ' + (e.filename||'')); } catch(x){}
});
window.addEventListener('unhandledrejection', e => {
  try { const r = e.reason; if(window.SandNative && window.SandNative.jsError) window.SandNative.jsError('promise: ' + ((r && (r.stack||r.message)) || r)); } catch(x){}
});

const APP_VERSION='0.32.0';

/* Any JavaScript failure is shown on screen instead of leaving a blank page. */
function sandFatal(msg){
  try{
    let el = document.getElementById('fatalbar');
    if(!el){ el = document.createElement('div'); el.id='fatalbar'; el.className='fatalbar'; document.body.appendChild(el); }
    el.textContent = 'خطأ: ' + msg;
  }catch(_){}
}
window.addEventListener('error', e => sandFatal((e.message||'') + ' — ' + String(e.filename||'').split('/').pop() + ':' + (e.lineno||'')));
window.addEventListener('unhandledrejection', e => sandFatal(String((e.reason && e.reason.message) || e.reason || '')));
const S = { tab:'sale', cart:[], cat:'all', q:'', form:null, invoiceId:null, lastInvoice:null, payOpen:false, method:'cash', invSub:'products', pform:null, sform:null, purchaseId:null, finSub:'invoices', creditId:'', payNow:'', customerId:null, custForm:null, payCustomer:null, rep:'today', labelQty:{}, printMode:null, disc:0, edit:null, ret:null, expForm:null, editInv:null, owner:false, pin:null, acc:null, accId:null, wh:null, whId:null, incForm:null, quoteId:null, poId:null, tax:false, scan:false, scanStream:null, payCur:'', payRecv:'', held:false };
const $ = s => document.querySelector(s);
const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => (Math.round((Number(n)||0)*100)/100).toFixed(2);
const money = n => { const v = Number(n)||0; const s = cur(); return v<0 ? `<span class="amt" dir="ltr">−${fmt(Math.abs(v))}</span><span class="cur">${s}</span>` : `<span class="amt">${fmt(v)}</span><span class="cur">${s}</span>`; };
const cur = () => DB.setting('currency','ج.م');
function currencies(){ try { const a = JSON.parse(DB.setting('currencies','[]')); return Array.isArray(a) ? a.filter(c=>c && c.code) : []; } catch(e){ return []; } }
function saveCurrencies(list){ DB.setSetting('currencies', JSON.stringify(list)); }
function fxByCode(code){ return currencies().find(c=>c.code===code) || null; }
function payTotal(){ const sub = cartTotal(); return round2(sub + round2(sub * taxRate() / 100)); }
function invFx(inv){ const code = inv && inv.fx_code ? String(inv.fx_code) : ''; if(!code) return null;
  const amount = Number(inv.fx_amount)||0, rate = Number(inv.fx_rate)||0;
  if(!(amount>0) || !(rate>0)) return null;
  return { code, amount, rate, base: round2(amount*rate) }; }
function invFxChange(inv){ const f = invFx(inv); if(!f) return 0; return round2(f.amount - (Number(inv.total)||0)/f.rate); }
function fxPreviewHTML(){
  const c = fxByCode(S.payCur);
  if(!c) return '';
  const rate = Number(c.rate)||0, recv = Number(S.payRecv)||0, total = payTotal();
  if(!(rate>0)) return `<span style="color:var(--red)">سعر العملة صفر — عدّله من شاشة العملات</span>`;
  if(!(recv>0)) return `<span class="muted">1 ${esc(c.code)} = ${fmt(rate)} ${cur()} · اكتب المبلغ اللي العميل ناوله</span>`;
  const base = round2(recv*rate), diff = round2(recv - total/rate);
  return `<span>يعادل <b>${fmt(base)} ${cur()}</b></span>` + (diff >= 0
    ? ` · <span style="color:var(--green)">الباقي ${fmt(diff)} ${esc(c.code)}</span>`
    : ` · <span style="color:var(--red)">ناقص ${fmt(Math.abs(diff))} ${esc(c.code)}</span>`);
}
function taxRate(){ return Number(DB.setting('tax_rate','0')) || 0; }
function cartTax(){ return round2(cartTotal() * taxRate() / 100); }
function cartGrand(){ return round2(cartTotal() + cartTax()); }
function invRate(inv){ const t = Number(inv && inv.tax || 0), g = Number(inv && inv.total || 0); return (t>0 && g>t) ? t/(g-t) : 0; }
const dt = iso => { const d=new Date(iso); const p=n=>String(n).padStart(2,'0'); return `<span dir="ltr" style="unicode-bidi:isolate">${p(d.getDate())}/${p(d.getMonth()+1)} ${p(d.getHours())}:${p(d.getMinutes())}</span>`; };
const INCOME_CATS = ['توصيل','خدمة','بيع أصول','أخرى'];
const METHODS = { cash:'نقدي', card:'بطاقة', wallet:'محفظة', bank:'بنك', credit:'آجل' };
const ICON_BOX = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5 12 3l9 4.5v9L12 21 3 16.5v-9Z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>`;
const ICON_SEARCH = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
const ICON_MIC = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
const ICON_SCAN = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16"/></svg>`;
const ICON_CHECK = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9.5 18 20 6.5"/></svg>`;

function toast(msg){ let t=document.querySelector('.toast'); if(!t){ t=document.createElement('div'); t.className='toast'; document.body.appendChild(t);} t.textContent=msg; t.classList.add('on'); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove('on'),1800); }


function pinHash(pin){ let h=5381; for(let i2=0;i2<pin.length;i2++){ h=((h*33)^pin.charCodeAt(i2))>>>0; } return ('00000000'+h.toString(16)).slice(-8)+'-'+pin.length; }
function pinSet(){ return String(DB.setting('app_pin','')) !== ''; }
function isOwner(){ return !pinSet() || S.owner===true; }
function hideProfit(){ return !isOwner(); }
function openPin(goal, stage){ S.pin={goal:goal, stage:stage||'old', buf:'', first:''}; renderSheet(); }
function pinCancel(){ S.pin=null; renderSheet(); }
function pinPress(d){ if(!S.pin) return; if(S.pin.buf.length>=4) return; S.pin.buf+=String(d); if(S.pin.buf.length===4) pinSubmit(); else renderSheet(); }
function pinDel(){ if(!S.pin) return; S.pin.buf=S.pin.buf.slice(0,-1); renderSheet(); }
function pinSubmit(){
  const st=S.pin; if(!st) return;
  const pin=st.buf; st.buf='';
  const ok=()=>{ S.pin=null; S.owner=true; render(); };
  const bad=(m,stage)=>{ st.stage=stage; st.first=''; toast(m); renderSheet(); };
  if(st.goal==='unlock'){ if(pinHash(pin)===String(DB.setting('app_pin',''))) ok(); else bad('الرمز غلط','check'); return; }
  if(st.goal==='set'){
    if(st.stage==='new'){ st.first=pin; st.stage='confirm'; renderSheet(); return; }
    if(pin===st.first){ DB.setSetting('app_pin', pinHash(pin)); toast('تم تعيين الرمز'); ok(); }
    else bad('الرمزين مش زي بعض — جرّب تاني','new');
    return;
  }
  if(st.goal==='change'){
    if(st.stage==='old'){ if(pinHash(pin)===String(DB.setting('app_pin',''))){ st.stage='new'; renderSheet(); } else bad('الرمز الحالي غلط','old'); return; }
    if(st.stage==='new'){ st.first=pin; st.stage='confirm'; renderSheet(); return; }
    if(pin===st.first){ DB.setSetting('app_pin', pinHash(pin)); toast('تم تغيير الرمز'); ok(); }
    else bad('الرمزين مش زي بعض — جرّب تاني','new');
    return;
  }
  if(st.goal==='off'){
    if(pinHash(pin)===String(DB.setting('app_pin',''))){ DB.setSetting('app_pin',''); toast('تم إلغاء القفل'); ok(); }
    else bad('الرمز غلط','old');
    return;
  }
}
function pinScreenHTML(){
  const st=S.pin; if(!st) return '';
  const titles={unlock:['دخول المالك','اكتب رمز المالك عشان تشوف الأرباح والإعدادات'],
    set:[st.stage==='confirm'?'تأكيد الرمز':'تعيين رمز المالك', st.stage==='confirm'?'اكتب نفس الرمز مرة تانية':'٤ أرقام — المالك بس اللي يعرفها'],
    change:[st.stage==='old'?'الرمز الحالي':(st.stage==='confirm'?'تأكيد الرمز الجديد':'الرمز الجديد'),''],
    off:['إلغاء القفل','اكتب الرمز الحالي للتأكيد']};
  const t=titles[st.goal]||['الرمز',''];
  const dots=[0,1,2,3].map(i2=>`<div class="pindot ${i2<st.buf.length?'on':''}"></div>`).join('');
  const keys=['1','2','3','4','5','6','7','8','9'].map(d=>`<button class="pinbtn" data-act="pin" data-id="${d}">${d}</button>`).join('');
  return `<div class="pinwrap">
    <div class="pinhead"><div class="pintitle">${t[0]}</div><div class="pinsub">${t[1]}</div></div>
    <div class="pindots">${dots}</div>
    <div class="pinpad">${keys}
      <button class="pinbtn ghost" data-act="pincancel">إلغاء</button>
      <button class="pinbtn" data-act="pin" data-id="0">0</button>
      <button class="pinbtn ghost" data-act="pindel">حذف</button>
    </div>
  </div>`;
}

/* ---------- data helpers ---------- */
function products(){ return DB.all('SELECT * FROM products ORDER BY name'); }
function categories(){ return DB.all('SELECT * FROM categories ORDER BY sort'); }
const round2 = n => Math.round((Number(n)||0)*100)/100;
const lineGross = i => round2(i.qty*i.price);
const lineNet = i => Math.max(0, round2(i.qty*i.price - (Number(i.disc)||0)));
function cartSub(){ return round2(S.cart.reduce((s,i)=>s+lineNet(i),0)); }
function cartTotal(){ return Math.max(0, round2(cartSub() - (Number(S.disc)||0))); }
function cartProfit(){ return round2(S.cart.reduce((s,i)=>s + lineNet(i) - i.qty*(Number(i.cost)||0), 0) - (Number(S.disc)||0)); }
function cartCount(){ return S.cart.reduce((s,i)=>s+i.qty,0); }

/* ---------- sale ---------- */
function gridHTML(){
  const q = S.q.trim();
  let list = products();
  if(S.cat!=='all') list = list.filter(p=>p.category_id===S.cat);
  if(q) list = list.filter(p => (p.name||'').includes(q) || (p.barcode||'').includes(q));
  if(!list.length) return `<div class="empty">لا يوجد صنف مطابق</div>`;
  return list.map(p=>{
    const low = Number(p.stock) <= Number(p.min_stock);
    return `<div class="pcard" data-act="add" data-id="${p.id}">
      <div class="ptile">${ICON_BOX}<span class="padd">+</span></div>
      <div class="pname">${esc(p.name)}</div>
      <div class="punit">${esc(p.unit||'')}</div>
      <div class="prow">
        <div class="price">${money(p.price)}</div>
        <div class="stock"><i class="dot ${low?'low':''}"></i>${Number(p.stock)}</div>
      </div>
    </div>`;
  }).join('');
}

function saleHTML(){
  const cats = categories();
  const chips = [`<button class="chip ${S.cat==='all'?'on':''}" data-act="cat" data-id="all">الكل</button>`]
    .concat(cats.map(c=>`<button class="chip ${S.cat===c.id?'on':''}" data-act="cat" data-id="${c.id}">${esc(c.name)}</button>`)).join('');
  return `<div class="scroll">
    <div class="searchrow">
      <div class="searchbox">${ICON_SEARCH}<input id="q" placeholder="ابحث باسم الصنف أو الباركود" value="${esc(S.q)}"></div>
      ${heldCarts().length?`<button class="iconbtn" data-act="openheld" title="الفواتير المعلقة" style="font-weight:800">${heldCarts().length}</button>`:''}
      <button class="iconbtn" data-act="voice">${ICON_MIC}</button>
      <button class="iconbtn gold" data-act="scan">${ICON_SCAN}</button>
    </div>
    <div class="chips">${chips}</div>
    <div class="grid" id="grid">${gridHTML()}</div>
  </div>
  ${S.cart.length ? cartHTML() : ''}`;
}

function cartHTML(){
  const lines = S.cart.map((i,ix)=>`<div class="cline">
      <div class="cname" data-act="editline" data-id="${ix}">${esc(i.name)}${i.is_service?' <span class="tag">خدمة</span>':''}${Number(i.disc)>0?` <span class="tag disc">−${fmt(i.disc)}</span>`:''}</div>
      <div class="qty"><button data-act="dec" data-id="${ix}">−</button><span>${i.qty}</span><button data-act="inc" data-id="${ix}">+</button></div>
      <div class="cline-total">${fmt(lineNet(i))}</div>
    </div>`).join('');
  return `<div class="bottombar"><div class="cartpanel">
    <div class="cp-head"><div class="cp-title">الفاتورة الحالية</div><div class="cp-count">${cartCount()} أصناف</div><button class="cp-hold" data-act="hold">تعليق مؤقت</button>${heldCarts().length?`<button class="cp-hold" data-act="openheld" style="margin-inline-start:6px">المعلقة ${heldCarts().length}</button>`:''}</div>
    <div class="cp-lines">${lines}</div>
    <div class="cpextra">
      <button class="cpchip" data-act="editinv">خصم الفاتورة${Number(S.disc)>0?' −'+fmt(S.disc):''}</button>
      <button class="cpchip" data-act="addsvc">إضافة خدمة</button>
      <button class="cpchip" data-act="savequote">عرض سعر</button>
    </div>
    ${Number(S.disc)>0?`<div class="cpdisc"><span>الخصم</span><span>−${fmt(S.disc)} ${cur()}</span></div>`:''}
    ${taxRate()>0?`<div class="cpdisc"><span>الضريبة ${taxRate()}%</span><span>${fmt(cartTax())} ${cur()}</span></div>`:''}
    <div class="cp-total"><div class="lbl">الإجمالي</div><div class="val">${fmt(cartGrand())}</div><span class="cur">${cur()}</span></div>
    ${hideProfit()?'':`<div class="cpprofit">الربح المتوقع ${fmt(cartProfit())} ${cur()}</div>`}
    <button class="paybtn" data-act="pay">تحصيل ${fmt(cartGrand())}</button>
  </div></div>`;
}

function addToCart(id){
  const p = DB.one('SELECT * FROM products WHERE id=?',[id]); if(!p) return;
  const line = S.cart.find(l=>l.product_id===id);
  if(line){ line.qty++; } else { S.cart.push({ product_id:id, name:p.name, unit:p.unit, price:Number(p.price), cost:Number(p.cost), qty:1, disc:0, is_service:0 }); }
  render();
}
function changeQty(ix, d){
  const line = S.cart[Number(ix)]; if(!line) return;
  line.qty = Math.round((Number(line.qty)+d)*1000)/1000;
  if(line.qty<=0) S.cart.splice(Number(ix), 1);
  render();
}

function openPay(){ if(!S.cart.length){ toast('الفاتورة فاضية'); return; } S.payOpen=true; renderSheet(); }
function editSheetHTML(){
  const e = S.edit;
  const back = `<button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="closesheet">رجوع</button>`;
  if(e.kind==='line'){
    const i = S.cart[e.ix]; if(!i) return '';
    return `<div class="sheet"><h3>تعديل السطر</h3>
      <div class="muted" style="margin-bottom:10px">${esc(i.name)}</div>
      <div class="two"><div class="field"><label>الكمية</label><input id="ed_qty" type="number" inputmode="decimal" value="${i.qty}"></div>
      <div class="field"><label>السعر</label><input id="ed_price" type="number" inputmode="decimal" value="${i.price}"></div></div>
      <div class="field"><label>خصم على السطر (${cur()})</label><input id="ed_disc" type="number" inputmode="decimal" value="${Number(i.disc)||0}"></div>
      <button class="paybtn" data-act="saveline" data-id="${e.ix}">حفظ</button>
      <button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="delline" data-id="${e.ix}">حذف السطر</button>
      ${back}</div>`;
  }
  if(e.kind==='svc'){
    return `<div class="sheet"><h3>إضافة خدمة</h3>
      <div class="muted" style="margin-bottom:10px">توصيل أو تركيب أو صيانة — تُحسب في الإجمالي والتقارير ولا تمس المخزون.</div>
      <div class="field"><label>الوصف</label><input id="sv_name" placeholder="توصيل"></div>
      <div class="field"><label>المبلغ (${cur()})</label><input id="sv_price" type="number" inputmode="decimal" placeholder="0"></div>
      <button class="paybtn" data-act="savesvc">إضافة للفاتورة</button>
      ${back}</div>`;
  }
  if(e.kind==='cancel'){
    const inv = DB.one('SELECT * FROM invoices WHERE id=?', [e.invId]);
    return `<div class="sheet"><h3>إلغاء الفاتورة #${inv?inv.number:''}</h3>
      <div class="muted" style="margin-bottom:10px">يرجع المخزون كله، ويتحرر الباقي على العميل، وتبقى الفاتورة في السجل معلَّمة كملغاة. لا يمكن التراجع.</div>
      <button class="paybtn" style="background:var(--red);color:#fff" data-act="docancel" data-id="${e.invId}">نعم، ألغِ الفاتورة</button>
      ${back}</div>`;
  }
  if(e.kind==='inv'){
    return `<div class="sheet"><h3>خصم على الفاتورة</h3>
      <div class="field"><label>المبلغ (${cur()})</label><input id="iv_disc" type="number" inputmode="decimal" value="${Number(S.disc)||0}"></div>
      <button class="paybtn" data-act="saveinv">حفظ</button>
      ${back}</div>`;
  }
  return '';
}

function openWhSheet(mode, id){ S.wh = { mode: mode, id: id || '' }; renderSheet(); }
function warehousesHTML(){
  const list = warehouses(), act = activeWarehouse() || {};
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="more">رجوع</button><h1>المخازن</h1></div>
    <div class="card" style="padding:2px 14px">
      ${list.map(w=>{ const q = DB.one('SELECT COALESCE(SUM(qty),0) q FROM warehouse_stock WHERE warehouse_id=?',[w.id]).q;
        return `<div class="row" data-act="warehouse" data-id="${w.id}"><div class="t"><div class="n">${esc(w.name)}${w.id===act.id?' · النشط':''}</div><div class="s">${Number(q)} وحدة</div></div><div class="v">فتح</div></div>`; }).join('') || `<div class="empty">لا مخازن</div>`}
    </div>
    <div style="display:flex;gap:10px;margin-top:10px">
      <button class="btn gold" style="flex:1;justify-content:center" data-act="newwh">+ مخزن</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="whtransfer">تحويل</button>
    </div>
    <div class="muted" style="margin:10px 2px">البيع والصرف يتخصموا من المخزن النشط والشراء يدخل عليه. غيّر النشط من اسم المخزن فوق.</div>
  </div>`;
}
function warehouseHTML(id){
  const w = DB.one('SELECT * FROM warehouses WHERE id=?',[id]); if(!w) return warehousesHTML();
  const items = DB.all('SELECT p.id,p.name,p.unit,w.qty,p.price FROM warehouse_stock w JOIN products p ON p.id=w.product_id WHERE w.warehouse_id=? AND w.qty<>0 ORDER BY p.name',[id]);
  const moves = DB.all('SELECT m.*, p.name FROM stock_moves m LEFT JOIN products p ON p.id=m.product_id WHERE m.from_wh=? OR m.to_wh=? ORDER BY m.created_at DESC LIMIT 40',[id,id]);
  const total = round2(items.reduce((s2,it)=>s2+Number(it.qty)*Number(it.price),0));
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="warehouses">رجوع</button><h1>${esc(w.name)}</h1></div>
    <div class="card"><div class="row"><div class="t"><div class="n">قيمة المخزون بسعر البيع</div><div class="s">${items.length} صنف</div></div><div class="v" style="font-size:16px">${money(total)}</div></div></div>
    <div style="display:flex;gap:8px;margin-top:10px">
      <button class="btn gold" style="flex:1;justify-content:center" data-act="setwh" data-id="${w.id}">اجعله النشط</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="whtransfer" data-id="${w.id}">تحويل منه</button>
    </div>
    <div class="sec-title">الأصناف</div>
    <div class="card" style="padding:2px 14px">
      ${items.map(it=>`<div class="row"><div class="t"><div class="n">${esc(it.name)}</div><div class="s">${Number(it.qty)} ${esc(it.unit||'')}</div></div><div class="v">${money(Number(it.qty)*Number(it.price))}</div></div>`).join('') || `<div class="empty">المخزن فاضي</div>`}
    </div>
    <div class="sec-title">آخر الحركة</div>
    <div class="card" style="padding:2px 14px">
      ${moves.map(m=>`<div class="row"><div class="t"><div class="n">${esc(m.name||'')} — ${m.kind==='in'?'دخول':(m.kind==='out'?'خروج':'تحويل')}</div><div class="s">${dt(m.created_at)}${m.ref?' · '+esc(m.ref):''}</div></div><div class="v">${Number(m.qty)}</div></div>`).join('') || `<div class="empty">لا حركة بعد</div>`}
    </div>
  </div>`;
}
function whSheetHTML(){
  const e = S.wh; if(!e) return '';
  const list = warehouses(), act = activeWarehouse() || {};
  const back = `<button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="closesheet">رجوع</button>`;
  if(e.mode==='pick'){
    return `<div class="sheet"><h3>المخزن النشط</h3>
      ${list.map(w=>{ const q = DB.one('SELECT COALESCE(SUM(qty),0) q FROM warehouse_stock WHERE warehouse_id=?',[w.id]).q;
        return `<div class="row" data-act="setwh" data-id="${w.id}"><div class="t"><div class="n">${esc(w.name)}${w.id===act.id?' ✓':''}</div><div class="s">${Number(q)} وحدة</div></div><div class="v">${w.id===act.id?'الحالي':'اختيار'}</div></div>`; }).join('')}
      <button class="btn gold" style="width:100%;justify-content:center;margin-top:10px" data-act="nav" data-nav="warehouses">إدارة المخازن والتحويلات</button>
      ${back}</div>`;
  }
  if(e.mode==='new'){
    return `<div class="sheet"><h3>مخزن جديد</h3>
      <div class="field"><label>الاسم</label><input id="wh_name" placeholder="فرع / مخزن"></div>
      <button class="paybtn" data-act="savewh">حفظ</button>${back}</div>`;
  }
  if(e.mode==='transfer'){
    if(list.length<2) return `<div class="sheet"><h3>تحويل بين المخازن</h3><div class="muted" style="margin-bottom:10px">لازم مخزنين على الأقل. أضف مخزن تاني الأول.</div><button class="btn gold" style="width:100%;justify-content:center" data-act="newwh">+ مخزن جديد</button>${back}</div>`;
    const prods = DB.all('SELECT id,name FROM products ORDER BY name');
    const fromId = e.id || act.id;
    const toId = (list.find(w=>w.id!==fromId)||{}).id;
    return `<div class="sheet"><h3>تحويل بين المخازن</h3>
      <div class="field"><label>الصنف</label><select id="wh_prod">${prods.map(pr=>`<option value="${pr.id}">${esc(pr.name)} — متاح ${Number(whQty(pr.id,fromId))}</option>`).join('')}</select></div>
      <div class="field"><label>من</label><select id="wh_from">${list.map(w=>`<option value="${w.id}" ${w.id===fromId?'selected':''}>${esc(w.name)}</option>`).join('')}</select></div>
      <div class="field"><label>إلى</label><select id="wh_to">${list.map(w=>`<option value="${w.id}" ${w.id===toId?'selected':''}>${esc(w.name)}</option>`).join('')}</select></div>
      <div class="field"><label>الكمية</label><input id="wh_qty" type="number" inputmode="decimal" placeholder="0"></div>
      <button class="paybtn" data-act="savewhtransfer">تحويل</button>${back}</div>`;
  }
  return '';
}
function saveWarehouse(){
  const name = (($('#wh_name')||{}).value||'').trim(); if(!name){ toast('اكتب اسم المخزن'); return; }
  const id = DB.uuid();
  DB.run('INSERT INTO warehouses(id,name,note,sort,created_at) VALUES(?,?,?,?,?)',[id,name,'',warehouses().length,DB.now()]);
  DB.logChange('warehouse', id, 'create', { name });
  S.wh = null; S.whId = id; S.tab = 'warehouse'; toast('تم إنشاء المخزن'); render();
}
function saveWarehouseTransfer(){
  const e = S.wh; if(!e) return;
  const productId = ($('#wh_prod')||{}).value || '';
  const from = ($('#wh_from')||{}).value || '';
  const to = ($('#wh_to')||{}).value || '';
  const qty = Number(($('#wh_qty')||{}).value)||0;
  if(!productId || !from || !to){ toast('اختر الصنف والمخزنين'); return; }
  if(from===to){ toast('اختر مخزنين مختلفين'); return; }
  if(qty<=0){ toast('اكتب كمية أكبر من صفر'); return; }
  const have = whQty(productId, from);
  if(qty > have + 0.0001){ toast('المتاح في المخزن '+fmt(have)+' بس'); return; }
  stockTransfer(productId, from, to, qty, '');
  S.wh = null; S.whId = from; S.tab = 'warehouse'; toast('تم التحويل'); render();
}

/* ---------- warehouses ---------- */
function warehouses(){ return DB.all('SELECT * FROM warehouses ORDER BY sort, created_at'); }
function activeWarehouse(){ const id=DB.setting('active_warehouse',''); let w=DB.one('SELECT * FROM warehouses WHERE id=?',[id]); if(!w) w=warehouses()[0]; return w; }
function whQty(productId, whId){ const r=DB.one('SELECT qty FROM warehouse_stock WHERE warehouse_id=? AND product_id=?',[whId,productId]); return Number(r?r.qty:0); }
function setWhQty(productId, whId, qty){
  if(!productId || !whId) return;
  DB.run('INSERT INTO warehouse_stock(warehouse_id,product_id,qty) VALUES(?,?,?) ON CONFLICT(warehouse_id,product_id) DO UPDATE SET qty=excluded.qty',[whId,productId,round2(qty)]);
  DB.run('UPDATE products SET stock=COALESCE((SELECT SUM(qty) FROM warehouse_stock WHERE product_id=?),0), updated_at=? WHERE id=?',[productId, DB.now(), productId]);
}
function logStock(productId, fromWh, toWh, qty, kind, ref, note){
  DB.run('INSERT INTO stock_moves(id,product_id,from_wh,to_wh,qty,kind,ref,note,created_at,device) VALUES(?,?,?,?,?,?,?,?,?,?)',
    [DB.uuid(), productId, fromWh||'', toWh||'', round2(qty), kind, ref||'', note||'', DB.now(), DB.deviceId()]);
}
function stockOut(productId, qty, ref, whId){
  const w = whId || (activeWarehouse()||{}).id; if(!w || !productId || !Number(qty)) return;
  setWhQty(productId, w, whQty(productId,w) - Math.abs(Number(qty)));
  logStock(productId, w, '', Math.abs(Number(qty)), 'out', ref, '');
}
function stockIn(productId, qty, ref, whId){
  const w = whId || (activeWarehouse()||{}).id; if(!w || !productId || !Number(qty)) return;
  setWhQty(productId, w, whQty(productId,w) + Math.abs(Number(qty)));
  logStock(productId, '', w, Math.abs(Number(qty)), 'in', ref, '');
}
function stockAdjust(productId, delta, ref, whId){
  const w = whId || (activeWarehouse()||{}).id; const d = Number(delta)||0;
  if(!w || !productId || !d) return;
  setWhQty(productId, w, whQty(productId,w) + d);
  logStock(productId, d<0?w:'', d<0?'':w, Math.abs(d), d<0?'out':'in', ref, 'تعديل');
}
function stockTransfer(productId, fromWh, toWh, qty, note){
  const q = Math.abs(Number(qty)||0);
  if(!productId || !fromWh || !toWh || fromWh===toWh || !q) return false;
  setWhQty(productId, fromWh, whQty(productId,fromWh) - q);
  setWhQty(productId, toWh, whQty(productId,toWh) + q);
  logStock(productId, fromWh, toWh, q, 'transfer', 'تحويل مخزون', note||'');
  return true;
}

/* ---------- cash boxes and bank accounts ---------- */
function accounts(){ return DB.all('SELECT * FROM accounts ORDER BY sort, created_at'); }
function accBalance(id){
  const a = DB.one('SELECT * FROM accounts WHERE id=?',[id]); if(!a) return 0;
  const m = DB.one('SELECT COALESCE(SUM(amount),0) v FROM account_moves WHERE account_id=?',[id]);
  return round2(Number(a.opening||0) + Number(m.v||0));
}
function cashAccount(){ return DB.one("SELECT * FROM accounts WHERE kind='cash' ORDER BY sort, created_at LIMIT 1") || DB.one('SELECT * FROM accounts ORDER BY sort, created_at LIMIT 1'); }
function bankAccount(){ return DB.one("SELECT * FROM accounts WHERE kind='bank' ORDER BY sort, created_at LIMIT 1"); }
function accountFor(method){ if(method==='bank'||method==='card'||method==='wallet') return bankAccount() || cashAccount(); return cashAccount(); }
function addMove(accountId, amount, kind, ref, note){
  if(!accountId || !Number(amount)) return;
  DB.run('INSERT INTO account_moves(id,account_id,kind,amount,ref,note,created_at,device) VALUES(?,?,?,?,?,?,?,?)',
    [DB.uuid(), accountId, kind, round2(amount), ref||'', note||'', DB.now(), DB.deviceId()]);
}
function cashIn(amount, ref, note, method){ const a=accountFor(method||'cash'); if(a) addMove(a.id, Math.abs(Number(amount)||0), 'in', ref, note); }
function cashOut(amount, ref, note, method){ const a=accountFor(method||'cash'); if(a) addMove(a.id, -Math.abs(Number(amount)||0), 'out', ref, note); }
function accountsTotal(){ return round2(accounts().reduce((s2,a)=>s2+accBalance(a.id),0)); }
function accKindName(k){ return k==='bank' ? 'حساب بنكي' : (k==='wallet' ? 'محفظة' : 'خزنة نقدية'); }
function accMoveName(k){ return k==='in' ? 'إيداع' : (k==='out' ? 'سحب' : (k==='transfer_in' ? 'تحويل داخل' : 'تحويل خارج')); }
function openAccSheet(mode, id){ S.acc = { mode: mode, id: id || '' }; renderSheet(); }

function stocktakeHTML(){
  const w = activeWarehouse() || {};
  const prods = DB.all('SELECT * FROM products ORDER BY name');
  const last = DB.all('SELECT s.*, w.name AS wh FROM stocktakes s LEFT JOIN warehouses w ON w.id=s.warehouse_id ORDER BY s.created_at DESC LIMIT 10');
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="products">رجوع</button><h1>جرد المخزن</h1></div>
    <div class="card"><div class="row"><div class="t"><div class="n">${esc(w.name||'')}</div><div class="s">اكتب الكمية اللي عددتها فعليًا. سيب الخانة فاضية لو مش بتعد الصنف ده.</div></div></div></div>
    <div class="card" style="padding:2px 14px;margin-top:10px">
      ${prods.map(pr=>{ const exp = whQty(pr.id, w.id); return `<div class="row"><div class="t"><div class="n">${esc(pr.name)}</div><div class="s">المفروض ${Number(exp)} ${esc(pr.unit||'')}</div></div><input id="st_${pr.id}" type="number" inputmode="decimal" placeholder="—" style="width:88px;text-align:center"></div>`; }).join('')}
    </div>
    <button class="paybtn" style="margin-top:10px" data-act="savestocktake">حفظ الجرد</button>
    <div class="sec-title">آخر الجرد</div>
    <div class="card" style="padding:2px 14px">
      ${last.map(s2=>`<div class="row"><div class="t"><div class="n">جرد #${s2.number} — ${esc(s2.wh||'')}</div><div class="s">${dt(s2.created_at)}</div></div><div class="v" style="color:${Number(s2.diff_value)<0?'var(--red)':'var(--green)'}">${money(s2.diff_value)}</div></div>`).join('') || `<div class="empty">مفيش جرد قبل كده</div>`}
    </div>
  </div>`;
}
function saveStocktake(){
  const w = activeWarehouse(); if(!w){ toast('مفيش مخزن'); return; }
  const prods = DB.all('SELECT * FROM products ORDER BY name');
  const picks = [];
  prods.forEach(pr=>{
    const el = document.getElementById('st_'+pr.id); if(!el) return;
    const raw = String(el.value||'').trim(); if(raw==='') return;
    const counted = Number(raw); if(isNaN(counted)) return;
    const expected = whQty(pr.id, w.id);
    if(Math.abs(counted - expected) < 0.0001) return;
    picks.push({ pr, expected, counted, diff: round2(counted - expected) });
  });
  if(!picks.length){ toast('مفيش فرق في الأصناف اللي عدّدتها'); return; }
  const num = Number(DB.setting('stocktake_seq','1'));
  const id = DB.uuid();
  const diffValue = round2(picks.reduce((s2,p2)=>s2 + p2.diff*Number(p2.pr.cost||0), 0));
  DB.run('INSERT INTO stocktakes(id,number,warehouse_id,note,diff_value,created_at,device) VALUES(?,?,?,?,?,?,?)',[id,num,w.id,'',diffValue,DB.now(),DB.deviceId()]);
  picks.forEach(p2=>{
    DB.run('INSERT INTO stocktake_items(id,stocktake_id,product_id,name,expected,counted,diff,cost) VALUES(?,?,?,?,?,?,?,?)',
      [DB.uuid(), id, p2.pr.id, p2.pr.name, p2.expected, p2.counted, p2.diff, Number(p2.pr.cost||0)]);
    setWhQty(p2.pr.id, w.id, p2.counted);
    logStock(p2.pr.id, p2.diff<0?w.id:'', p2.diff<0?'':w.id, Math.abs(p2.diff), 'stocktake', 'جرد #'+num, 'تسوية جرد');
  });
  DB.setSetting('stocktake_seq', num+1);
  DB.logChange('stocktake', id, 'create', { number:num, warehouse:w.name, diffValue, items:picks.length });
  toast('تم حفظ الجرد #'+num);
  render();
}

function accountsHTML(){
  const list = accounts();
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="more">رجوع</button><h1>الصندوق والحسابات</h1></div>
    <div class="card"><div class="row"><div class="t"><div class="n">إجمالي الفلوس</div><div class="s">${list.length} حساب</div></div><div class="v" style="font-size:18px">${money(accountsTotal())}</div></div></div>
    <div class="card" style="padding:2px 14px;margin-top:10px">
      ${list.map(a=>`<div class="row" data-act="account" data-id="${a.id}">
        <div class="t"><div class="n">${esc(a.name)}</div><div class="s">${accKindName(a.kind)}</div></div>
        <div class="v" style="color:${accBalance(a.id)<0?'var(--red)':'var(--ink)'}">${money(accBalance(a.id))}</div>
      </div>`).join('') || `<div class="empty">أضف خزنة أو حساب بنكي</div>`}
    </div>
    <div style="display:flex;gap:10px;margin-top:10px">
      <button class="btn gold" style="flex:1;justify-content:center" data-act="newacc">+ حساب</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="acctx">تحويل</button>
    </div>
    <div class="muted" style="margin:10px 2px">البيع النقدي والتحصيل يدخلوا الخزنة، والمصروفات وفواتير الشراء تخرج منها، والآجل يتحرك على حساب العميل.</div>
  </div>`;
}

function accountHTML(id){
  const a = DB.one('SELECT * FROM accounts WHERE id=?',[id]); if(!a) return accountsHTML();
  const moves = DB.all('SELECT * FROM account_moves WHERE account_id=? ORDER BY created_at DESC LIMIT 60',[id]);
  const bal = accBalance(id);
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="accounts">رجوع</button><h1>${esc(a.name)}</h1></div>
    <div class="card"><div class="row"><div class="t"><div class="n">الرصيد</div><div class="s">${accKindName(a.kind)}${Number(a.opening)?' · افتتاحي '+fmt(a.opening):''}</div></div><div class="v" style="font-size:18px;color:${bal<0?'var(--red)':'var(--ink)'}">${money(bal)}</div></div></div>
    <div style="display:flex;gap:8px;margin-top:10px">
      <button class="btn gold" style="flex:1;justify-content:center" data-act="accdep" data-id="${a.id}">إيداع</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="accwd" data-id="${a.id}">سحب</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="acctx" data-id="${a.id}">تحويل</button>
    </div>
    <div class="sec-title">الحركة</div>
    <div class="card" style="padding:2px 14px">
      ${moves.map(m=>`<div class="row"><div class="t"><div class="n">${accMoveName(m.kind)}${m.note?' — '+esc(m.note):''}</div><div class="s">${dt(m.created_at)}${m.ref?' · '+esc(m.ref):''}</div></div><div class="v" style="color:${Number(m.amount)<0?'var(--red)':'var(--green)'}"><span dir="ltr">${Number(m.amount)<0?'−':'+'}${fmt(Math.abs(Number(m.amount)))}</span> ${cur()}</div></div>`).join('') || `<div class="empty">لا حركة بعد</div>`}
    </div>
  </div>`;
}

function accSheetHTML(){
  const e = S.acc; if(!e) return '';
  const list = accounts();
  const back = `<button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="closesheet">رجوع</button>`;
  if(e.mode==='new'){
    return `<div class="sheet"><h3>حساب جديد</h3>
      <div class="field"><label>الاسم</label><input id="ac_name" placeholder="الخزنة أو اسم البنك"></div>
      <div class="field"><label>النوع</label><select id="ac_kind"><option value="cash">خزنة نقدية</option><option value="bank">حساب بنكي</option></select></div>
      <div class="field"><label>رصيد افتتاحي (${cur()})</label><input id="ac_opening" type="number" inputmode="decimal" value="0"></div>
      <button class="paybtn" data-act="saveacc">حفظ</button>${back}</div>`;
  }
  if(e.mode==='deposit'||e.mode==='withdraw'){
    const a = DB.one('SELECT * FROM accounts WHERE id=?',[e.id]);
    return `<div class="sheet"><h3>${e.mode==='deposit'?'إيداع في':'سحب من'} ${esc(a?a.name:'')}</h3>
      <div class="field"><label>المبلغ (${cur()})</label><input id="ac_amount" type="number" inputmode="decimal" placeholder="0"></div>
      <div class="field"><label>ملاحظة</label><input id="ac_note" placeholder="سبب الحركة"></div>
      <button class="paybtn" data-act="accmove">حفظ</button>${back}</div>`;
  }
  if(e.mode==='transfer'){
    return `<div class="sheet"><h3>تحويل بين الحسابات</h3>
      <div class="field"><label>من</label><select id="ac_from">${list.map(a=>`<option value="${a.id}" ${e.id===a.id?'selected':''}>${esc(a.name)} — ${fmt(accBalance(a.id))}</option>`).join('')}</select></div>
      <div class="field"><label>إلى</label><select id="ac_to">${list.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
      <div class="field"><label>المبلغ (${cur()})</label><input id="ac_amount" type="number" inputmode="decimal" placeholder="0"></div>
      <div class="field"><label>ملاحظة</label><input id="ac_note" placeholder="اختياري"></div>
      <button class="paybtn" data-act="acctransfer">تحويل</button>${back}</div>`;
  }
  return '';
}

function saveAccount(){
  const name=(($('#ac_name')||{}).value||'').trim(); if(!name){ toast('اكتب اسم الحساب'); return; }
  const kind=(($('#ac_kind')||{}).value||'cash');
  const opening=Number(($('#ac_opening')||{}).value)||0;
  const id=DB.uuid();
  DB.run('INSERT INTO accounts(id,name,kind,opening,note,sort,created_at) VALUES(?,?,?,?,?,?,?)',[id,name,kind,round2(opening),'',accounts().length,DB.now()]);
  DB.logChange('account', id, 'create', { name, kind, opening });
  S.acc=null; S.accId=id; S.tab='account'; toast('تم إنشاء الحساب'); render();
}
function saveAccMove(){
  const e=S.acc; if(!e) return;
  const amt=Number(($('#ac_amount')||{}).value)||0;
  if(amt<=0){ toast('اكتب مبلغ أكبر من صفر'); return; }
  const note=(($('#ac_note')||{}).value||'').trim();
  addMove(e.id, e.mode==='deposit'?amt:-amt, e.mode==='deposit'?'in':'out', '', note);
  DB.logChange('account', e.id, e.mode==='deposit'?'deposit':'withdraw', { amount:amt, note });
  S.acc=null; S.accId=e.id; S.tab='account'; toast(e.mode==='deposit'?'تم الإيداع':'تم السحب'); render();
}
function saveAccTransfer(){
  const e=S.acc; if(!e) return;
  const from=(($('#ac_from')||{}).value||''), to=(($('#ac_to')||{}).value||'');
  const amt=Number(($('#ac_amount')||{}).value)||0;
  const note=(($('#ac_note')||{}).value||'').trim();
  if(!from || !to || from===to){ toast('اختر حسابين مختلفين'); return; }
  if(amt<=0){ toast('اكتب مبلغ أكبر من صفر'); return; }
  const ref='تحويل '+fmt(amt)+' '+cur();
  addMove(from, -amt, 'transfer_out', ref, note);
  addMove(to, amt, 'transfer_in', ref, note);
  DB.logChange('account', from, 'transfer_out', { to, amount:amt });
  DB.logChange('account', to, 'transfer_in', { from, amount:amt });
  S.acc=null; S.accId=from; S.tab='account'; toast('تم التحويل'); render();
}

function renderSheet(){
  const el = $('#sheet');
  if(S.edit || S.payOpen || S.pin || S.acc || S.wh || S.tax || S.scan || S.held){ const t=document.querySelector('.toast'); if(t){ clearTimeout(t._h); t.classList.remove('on'); } }
  if(S.pin){ el.hidden=false; el.innerHTML=pinScreenHTML(); return; }
  if(S.acc){ el.hidden=false; el.innerHTML=accSheetHTML(); return; }
  if(S.held){ el.hidden=false; el.innerHTML=heldSheetHTML(); return; }
  if(S.scan){ el.hidden=false; el.innerHTML=scanSheetHTML(); setTimeout(startScan, 0); return; }
  if(S.wh){ el.hidden=false; el.innerHTML=whSheetHTML(); return; }
  if(S.tax){ el.hidden=false; el.innerHTML=`<div class="sheet"><h3>الضريبة</h3>
    <div class="field"><label>النسبة %</label><input id="tx_rate" type="number" inputmode="decimal" value="${taxRate()}"></div>
    <div class="muted" style="margin-bottom:10px">٠ يعني مفيش ضريبة. النسبة بتتحسب على الفاتورة بعد الخصم، والفواتير القديمة بتفضل بنسبتها.</div>
    <button class="paybtn" data-act="savetax">حفظ</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="closesheet">رجوع</button></div>`; return; }
  if(S.edit){ el.hidden=false; el.innerHTML = editSheetHTML(); return; }
  if(!S.payOpen){ el.hidden=true; el.innerHTML=''; return; }
  el.hidden=false;
  el.innerHTML = `<div class="sheet">
    <h3>اختر طريقة الدفع ثم أكد</h3>
    <div class="paytotal"><div class="val">${fmt(cartTotal())}</div><span class="cur">${cur()}</span></div>
    <div class="methods">${Object.entries(METHODS).map(([k,v])=>`<button class="method ${S.method===k?'on':''}" data-act="method" data-id="${k}">${v}</button>`).join('')}</div>
    ${S.method==='cash' && currencies().length ? `<div class="card" style="margin:10px 0;padding:8px 14px">
      <div class="muted" style="margin:2px 0 6px">العميل دفع بعملة تانية؟</div>
      <div class="methods">${[{code:'',sym:cur()}].concat(currencies().map(c=>({code:c.code,sym:c.symbol||c.code}))).map(c=>`<button class="method ${(S.payCur||'')===c.code?'on':''}" data-act="paycur" data-id="${esc(c.code)}">${esc(c.sym)}</button>`).join('')}</div>
      ${S.payCur?`<div class="field" style="margin-top:8px"><label>المبلغ المستلم (${esc(S.payCur)})</label><input id="pc_recv" type="number" inputmode="decimal" value="${esc(S.payRecv||'')}" placeholder="0"></div>
      <div id="fxPreview" style="font-size:12.5px;margin-bottom:2px">${fxPreviewHTML()}</div>`:''}
    </div>`:''}
    ${S.method==='credit'?`<div class="creditbox">
      <div class="field"><label>العميل</label><select id="cr_customer">${['<option value="">اختر العميل</option>'].concat(DB.all('SELECT id,name,balance FROM customers ORDER BY name').map(c=>`<option value="${c.id}" ${S.creditId===c.id?'selected':''}>${esc(c.name)}${Number(c.balance)>0?' — عليه '+fmt(c.balance):''}</option>`)).join('')}</select></div>
      <div class="field"><label>المدفوع الآن (الباقي على الحساب)</label><input id="cr_paid" type="number" inputmode="decimal" min="0" value="${esc(S.payNow)}" placeholder="0"></div>
    </div>`:''}
    <button class="paybtn" data-act="confirmpay">تأكيد الدفع</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="closesheet">رجوع</button>
  </div>`;
}

function doPay(){
  const sub = cartTotal();
  const tax = round2(sub * taxRate() / 100);
  const total = round2(sub + tax);
  const invDisc = Number(S.disc) || 0;
  const num = Number(DB.setting('invoice_seq','1'));
  const id = DB.uuid(), at = DB.now();
  let method = S.method, paid = total, status = 'paid', customerId = '', due = 0;
  if(method==='credit'){
    customerId = S.creditId || '';
    if(!customerId){ toast('اختر العميل أولاً'); return; }
    paid = Math.max(0, Math.min(total, Number(S.payNow||0) || 0));
    due = Math.round((total - paid)*100)/100;
    status = due<=0 ? 'paid' : (paid>0 ? 'partial' : 'credit');
  }
  let fxCode = '', fxAmount = 0, fxRate = 0;
  if(method==='cash' && S.payCur){
    const c = fxByCode(S.payCur);
    if(!c || !(Number(c.rate)>0)){ toast('سعر العملة مش مضبوط — عدّله من شاشة العملات'); return; }
    fxCode = c.code; fxRate = Number(c.rate); fxAmount = round2(Number(S.payRecv)||0);
    if(!(fxAmount>0)){ toast('اكتب المبلغ المستلم بالـ' + fxCode); return; }
    if(round2(fxAmount*fxRate) + 0.005 < total){ toast('المبلغ بالـ' + fxCode + ' أقل من الإجمالي'); return; }
  }
  DB.run('INSERT INTO invoices(id,number,kind,customer_id,total,paid,pay_method,status,due,discount,tax,created_at,device,fx_code,fx_amount,fx_rate) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [id, num, 'sale', customerId, total, paid, method, status, due, invDisc, tax, at, DB.deviceId(), fxCode, fxAmount, fxRate]);
  S.cart.forEach(i=>{
    DB.run('INSERT INTO invoice_items(id,invoice_id,product_id,name,qty,price,cost,total,disc,is_service) VALUES(?,?,?,?,?,?,?,?,?,?)',
      [DB.uuid(), id, i.product_id||'', i.name, i.qty, i.price, i.cost, lineNet(i), Number(i.disc)||0, i.is_service?1:0]);
    if(i.product_id && !i.is_service){
      stockOut(i.product_id, i.qty, 'فاتورة #'+num);
      DB.logChange('product', i.product_id, 'stock_out', { qty:i.qty, invoice:num });
    }
  });
  DB.setSetting('invoice_seq', num+1);
  if(customerId && due>0){
    DB.run('UPDATE customers SET balance=balance+? WHERE id=?',[due, customerId]);
    DB.logChange('customer', customerId, 'credit_charge', { invoice:num, amount:due });
  }
  if(paid > 0) cashIn(paid, 'فاتورة #'+num, METHODS[method]||'', method);
  DB.logChange('invoice', id, 'create', { number:num, total, method, status, due });
  S.cart = []; S.payOpen = false; S.disc = 0; S.edit = null; S.payCur=''; S.payRecv=''; S.lastInvoice = id; S.tab='receipt';
  render();
}

function receiptHTML(){
  const inv = DB.one('SELECT * FROM invoices WHERE id=?',[S.lastInvoice]) || DB.one('SELECT * FROM invoices ORDER BY created_at DESC LIMIT 1');
  if(!inv) return `<div class="scroll"><div class="empty">لا توجد فاتورة بعد</div></div>`;
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=?',[inv.id]);
  const shop = DB.setting('shop_name','متجر سند');
  return `<div class="scroll">
    <div class="center" style="padding:6px 0 12px">
      <div class="okmark">${ICON_CHECK}</div>
      <div style="font-size:14px;font-weight:800">تم حفظ الفاتورة #${inv.number}</div>
      <div class="muted" style="margin-top:4px">${METHODS[inv.pay_method]||''} · ${dt(inv.created_at)}</div>
    </div>
    <div class="receipt">
      <div class="r-head">${esc(shop)}</div>
      <div class="r-sub">فاتورة رقم ${inv.number}</div>
      ${items.map(it=>`<div class="r-line"><span>${it.qty} × ${esc(it.name)}</span><span>${fmt(it.total)}</span></div>`).join('')}
      <div class="r-sep"></div>
      ${Number(inv.discount)>0?`<div class="r-line" style="color:var(--red)"><span>الخصم</span><span>−${fmt(inv.discount)} ${cur()}</span></div>`:''}
      ${Number(inv.tax)>0?`<div class="r-line"><span>المجموع قبل الضريبة</span><span>${fmt(round2(Number(inv.total)-Number(inv.tax)))} ${cur()}</span></div>
      <div class="r-line"><span>الضريبة</span><span>${fmt(inv.tax)} ${cur()}</span></div>`:''}
      <div class="r-tot"><span>الإجمالي</span><span>${fmt(inv.total)} ${cur()}</span></div>
      ${(()=>{ const f = invFx(inv); if(!f) return ''; const ch = invFxChange(inv);
        return `<div class="r-line"><span>استلمت ${fmt(f.amount)} ${esc(f.code)}</span><span>${fmt(f.base)} ${cur()}</span></div>
        <div class="r-line" style="color:#846c4c"><span>سعر ${esc(f.code)}</span><span>${fmt(f.rate)} ${cur()}</span></div>` +
        (ch>0?`<div class="r-line" style="color:#846c4c"><span>الباقي للعميل</span><span>${fmt(ch)} ${esc(f.code)}</span></div>`:''); })()}
      <div class="r-line" style="color:#846c4c"><span>${METHODS[inv.pay_method]||''}</span><span>${inv.status==='paid'?'مدفوع':(Number(inv.paid)>0?'مدفوع '+fmt(inv.paid):'غير مدفوع')}</span></div>
      ${Number(inv.due)>0?`<div class="r-line" style="color:var(--red)"><span>الباقي على الحساب</span><span>${fmt(inv.due)} ${cur()}</span></div>`:''}
      ${inv.customer_id?`<div class="r-line"><span>العميل</span><span>${esc((DB.one('SELECT name FROM customers WHERE id=?',[inv.customer_id])||{}).name||'')}</span></div>`:''}
      <div class="barcode"></div>
      <div class="center muted" style="font-size:10px">شكراً لتعاملكم معنا</div>
    </div>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button class="btn gold" style="flex:1;justify-content:center" data-act="newsale">فاتورة جديدة</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="shareinvoice" data-id="${inv.id}">مشاركة</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="print">طباعة</button>
    </div>
  </div>`;
}

/* ---------- products ---------- */
function segHTML(){
  const items = [['products','الأصناف'],['purchases','المشتريات'],['orders','أوامر شراء'],['suppliers','الموردون']];
  return `<div class="seg">${items.map(([k,v])=>`<button class="seg-b ${S.invSub===k?'on':''}" data-act="invsub" data-id="${k}">${v}</button>`).join('')}</div>`;
}

function inventoryHTML(){
  const head = `<div class="screenhead"><h1>المخزون</h1>${S.invSub==='products'?`<button class="btn gold" data-act="newproduct">+ صنف جديد</button><button class="btn" data-act="nav" data-nav="stocktake">جرد</button><button class="btn" data-act="labels">ملصقات</button>`:''}${S.invSub==='purchases'?`<button class="btn gold" data-act="newpurchase">+ فاتورة شراء</button>`:''}${S.invSub==='suppliers'?`<button class="btn gold" data-act="newsupplier">+ مورد</button><button class="btn" data-act="nav" data-nav="supplierprices">مقارنة</button>`:''}</div>${segHTML()}`;
  if(S.invSub==='purchases') return `<div class="scroll">${head}${purchasesListHTML()}</div>`;
  if(S.invSub==='orders') return `<div class="scroll">${head}${purchaseOrdersHTML()}</div>`;
  if(S.invSub==='suppliers') return `<div class="scroll">${head}${suppliersListHTML()}</div>`;
  return productsHTML(head);
}

function productsHTML(head){
  const q = S.q.trim();
  let list = products();
  if(q) list = list.filter(p=>(p.name||'').includes(q)||(p.barcode||'').includes(q));
  const rows = list.map(p=>`<div class="row" data-act="editproduct" data-id="${p.id}">
      <div class="t"><div class="n">${esc(p.name)}</div><div class="s">${esc(p.barcode||'')} · ${Number(p.stock)} ${esc(p.unit||'')}</div></div>
      <div class="v">${money(p.price)}</div>
    </div>`).join('') || `<div class="empty">لا يوجد صنف</div>`;
  return `<div class="scroll">
    ${head || `<div class="screenhead"><h1>المخزون</h1><button class="btn gold" data-act="newproduct">+ صنف جديد</button></div>`}
    <div class="searchrow"><div class="searchbox">${ICON_SEARCH}<input id="pq" placeholder="ابحث عن صنف" value="${esc(S.q)}"></div></div>
    <div class="card" style="padding:2px 14px">${rows}</div>
    <div class="muted" style="margin-top:10px">${list.length} صنف · كل التعديلات تُحفظ على الجهاز</div>
  </div>`;
}

function productFormHTML(){
  const f = S.form || {};
  const cats = categories();
  const isNew = !f.id;
  return `<div class="scroll">
    <div class="screenhead"><h1>${isNew?'صنف جديد':'تعديل صنف'}</h1></div>
    <div class="card">
      <div class="field"><label>اسم الصنف</label><input id="f_name" value="${esc(f.name||'')}" placeholder="مثال: قهوة عربية 250 جم"></div>
      <div class="field"><label>الباركود</label>
        <div style="display:flex;gap:8px"><input id="f_barcode" value="${esc(f.barcode||'')}" placeholder="امسحه أو اكتبه" style="flex:1"><button class="btn" data-act="genbarcode">توليد</button></div>
      </div>
      <div id="f_bcprev" class="bctest">${f.barcode?barcodeSVG(f.barcode,{height:46}):''}</div>
      <div class="f2">
        <div class="field"><label>الفئة</label><select id="f_cat">${cats.map(c=>`<option value="${c.id}" ${f.category_id===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label>الوحدة</label><input id="f_unit" value="${esc(f.unit||'')}" placeholder="قطعة / كجم / لتر"></div>
      </div>
      <div class="f2">
        <div class="field"><label>سعر البيع</label><input id="f_price" type="number" inputmode="decimal" value="${f.price!=null?f.price:''}"></div>
        ${hideProfit()?'':`<div class="field"><label>سعر التكلفة</label><input id="f_cost" type="number" inputmode="decimal" value="${f.cost!=null?f.cost:''}"></div>`}
      </div>
      <div class="f2">
        <div class="field"><label>الكمية في المخزن</label><input id="f_stock" type="number" inputmode="decimal" value="${f.stock!=null?f.stock:''}"></div>
        <div class="field"><label>حد التنبيه</label><input id="f_min" type="number" inputmode="decimal" value="${f.min_stock!=null?f.min_stock:''}"></div>
      </div>
      <button class="paybtn" data-act="saveproduct" data-id="${f.id||''}">حفظ</button>
      <button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="nav" data-nav="products">رجوع</button>
    </div>
  </div>`;
}

function saveProduct(id){
  const g = k => { const el = document.getElementById(k); return el ? el.value.trim() : ''; };
  const name = g('f_name'); if(!name){ toast('اكتب اسم الصنف'); return; }
  const costEl = document.getElementById('f_cost');
  const oldCost = id ? Number((DB.one('SELECT cost FROM products WHERE id=?',[id])||{}).cost||0) : 0;
  const rec = { name, barcode:g('f_barcode'), category_id:g('f_cat'), unit:g('f_unit'),
    price:Number(g('f_price')||0), cost:costEl?Number(costEl.value||0):oldCost, stock:Number(g('f_stock')||0), min_stock:Number(g('f_min')||0) };
  const wh = activeWarehouse();
  if(id){
    DB.run('UPDATE products SET name=?,barcode=?,category_id=?,unit=?,price=?,cost=?,min_stock=?,updated_at=? WHERE id=?',
      [rec.name,rec.barcode,rec.category_id,rec.unit,rec.price,rec.cost,rec.min_stock,DB.now(),id]);
    if(wh) setWhQty(id, wh.id, rec.stock);
    DB.logChange('product', id, 'update', rec);
  } else {
    const nid = DB.uuid();
    DB.run('INSERT INTO products(id,name,barcode,category_id,unit,price,cost,stock,min_stock,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      [nid,rec.name,rec.barcode,rec.category_id,rec.unit,rec.price,rec.cost,0,rec.min_stock,DB.now(),DB.now()]);
    if(wh) setWhQty(nid, wh.id, rec.stock);
    DB.logChange('product', nid, 'create', rec);
  }
  S.form = null; S.tab='products'; render(); toast('تم الحفظ');
}

/* ---------- invoices ---------- */
function quotesListHTML(){
  const rows = DB.all("SELECT * FROM invoices WHERE kind='quote' ORDER BY created_at DESC LIMIT 60");
  return `<div class="card" style="padding:2px 14px">
    ${rows.map(q=>`<div class="row" data-act="quote" data-id="${q.id}"><div class="t"><div class="n">عرض سعر #${q.number}${q.status==='converted'?' · اتحول':''}</div><div class="s">${dt(q.created_at)}</div></div><div class="v">${money(q.total)}</div></div>`).join('') || `<div class="empty">لا عروض أسعار بعد</div>`}
  </div>`;
}
function quoteHTML(id){
  const q = DB.one('SELECT * FROM invoices WHERE id=?',[id]); if(!q) return financeHTML();
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=? ORDER BY rowid',[id]);
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="finsub" data-id="quotes">رجوع</button><h1>عرض سعر #${q.number}</h1></div>
    <div class="card">
      ${items.map(it=>`<div class="row"><div class="t"><div class="n">${esc(it.name)}</div><div class="s">${Number(it.qty)} × ${fmt(it.price)}</div></div><div class="v">${money(it.total)}</div></div>`).join('')}
      <div class="row" style="border-top:1px solid var(--line)"><div class="t"><div class="n">الإجمالي</div></div><div class="v" style="font-size:16px">${money(q.total)}</div></div>
    </div>
    <div class="muted" style="margin:8px 2px">عرض السعر مش بيخصم مخزون ولا بيدخل خزنة. لما العميل يوافق حوّله لفاتورة.</div>
    <button class="paybtn" style="margin-top:10px" data-act="usequote" data-id="${q.id}">حوّله لفاتورة</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:10px" data-act="sharequote" data-id="${q.id}">مشاركة العرض</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:10px;color:var(--red)" data-act="delquote" data-id="${q.id}">حذف العرض</button>
  </div>`;
}
function saveQuote(){
  if(!S.cart.length){ toast('الفاتورة فاضية'); return; }
  const num = Number(DB.setting('quote_seq','1'));
  const id = DB.uuid(), total = cartTotal(), at = DB.now();
  DB.run('INSERT INTO invoices(id,number,kind,customer_id,total,paid,pay_method,status,due,discount,created_at,device) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    [id, num, 'quote', S.creditId||'', total, 0, '', 'quote', 0, Number(S.disc)||0, at, DB.deviceId()]);
  S.cart.forEach(i=>{
    DB.run('INSERT INTO invoice_items(id,invoice_id,product_id,name,qty,price,cost,total,disc,is_service) VALUES(?,?,?,?,?,?,?,?,?,?)',
      [DB.uuid(), id, i.product_id||'', i.name, i.qty, i.price, i.cost, lineNet(i), Number(i.disc)||0, i.is_service?1:0]);
  });
  DB.setSetting('quote_seq', num+1);
  DB.logChange('quote', id, 'create', { number:num, total });
  S.cart = []; S.disc = 0; S.tab = 'finance'; S.finSub = 'quotes';
  toast('تم حفظ عرض السعر #'+num);
  render();
}
function useQuote(id){
  const q = DB.one("SELECT * FROM invoices WHERE id=? AND kind='quote'",[id]); if(!q) return;
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=? ORDER BY rowid',[id]);
  if(!items.length){ toast('العرض فاضي'); return; }
  S.cart = items.map(it=>({ product_id: it.product_id||'', name: it.name, price: Number(it.price), cost: Number(it.cost)||0, qty: Number(it.qty), disc: Number(it.disc)||0, is_service: Number(it.is_service)||0 }));
  DB.run("UPDATE invoices SET status='converted' WHERE id=?",[id]);
  S.tab = 'sale'; toast('العرض اتحمل في السلة — كمّل الدفع');
  render();
}
function quoteShareText(q){
  const shop = DB.setting('shop_name','متجر سند');
  const c = cur();
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=? ORDER BY rowid',[q.id]);
  const out = [shop, `عرض سعر #${q.number}`, '----------------'];
  items.forEach(it => out.push(`${it.name} × ${Number(it.qty)} = ${fmt(it.total)} ${c}`));
  out.push('----------------');
  out.push(`الإجمالي: ${fmt(q.total)} ${c}`);
  out.push('الأسعار سارية لغاية إشعار آخر');
  return out.join('\n');
}
function shareQuote(id){
  const q = DB.one('SELECT * FROM invoices WHERE id=?',[id]); if(!q) return;
  const text = quoteShareText(q);
  try { if(window.SandNative && window.SandNative.shareText){ window.SandNative.shareText(text); return; } } catch(e){ jsError('sharequote: '+e.message); }
  try { if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(text); toast('اتنسخ العرض — الصقه في واتساب'); return; } } catch(e){ jsError('clipboard2: '+e.message); }
  toast('المشاركة مش متاحة هنا');
}

function invoicesListHTML(){
  const list = DB.all(`SELECT i.*, c.name AS customer FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id WHERE COALESCE(i.kind,'sale')<>'quote' ORDER BY i.created_at DESC LIMIT 50`);
  const rows = list.map(i=>`<div class="row"${i.status==='canceled'?' style="opacity:.55"':''} data-act="invoice" data-id="${i.id}">
      <div class="t"><div class="n">فاتورة #${i.number}${i.status==='canceled'?' <span class="tag disc">ملغاة</span>':''}${i.customer?' · '+esc(i.customer):''}</div><div class="s">${dt(i.created_at)} · ${METHODS[i.pay_method]||''}${Number(i.due)>0?' · باقي '+fmt(i.due):''}</div></div>
      <div class="v"${i.status==='canceled'?' style="text-decoration:line-through"':''}>${money(i.total)}</div>
    </div>`).join('') || `<div class="empty">لا توجد فواتير بعد</div>`;
  return `<div class="card" style="padding:2px 14px;margin-top:10px">${rows}</div>`;
}

/* ---------- expenses ---------- */
const EXPENSE_CATS = ['إيجار','كهرباء ومياه','مرتبات','نقل وشحن','أخرى'];
function expenseCats(){
  const v = DB.setting('expense_cats','');
  const list = v ? v.split('|').filter(Boolean) : EXPENSE_CATS.slice();
  return list.length ? list : EXPENSE_CATS.slice();
}
function incomesHTML(){
  const rows = DB.all('SELECT * FROM incomes ORDER BY created_at DESC LIMIT 80');
  const month = DB.one("SELECT COALESCE(SUM(amount),0) t, COUNT(*) n FROM incomes WHERE date(created_at) >= date('now','localtime','-29 days')");
  return `<div class="scroll">
    <div class="screenhead"><h1>إيرادات أخرى</h1><button class="btn gold" data-act="newincome">+ إيراد</button></div>
    <div class="stat">
      <div class="card"><div class="k">إيرادات ٣٠ يوم</div><div class="num" style="color:var(--green)">${fmt(month.t)}<span class="cur">${cur()}</span></div></div>
      <div class="card"><div class="k">عددها</div><div class="num">${month.n}</div></div>
    </div>
    <div class="muted" style="margin:0 2px 8px">دخل مش من البيع: توصيل، خدمة، بيع حاجة مستعملة. بيدخل الخزنة وبيزود صافي الربح.</div>
    <div class="card" style="padding:2px 14px">
      ${rows.map(e=>`<div class="row"><div class="t"><div class="n">${esc(e.source||'')}</div><div class="s">${esc(e.note||'')}${e.note?' · ':''}${dt(e.created_at)}</div></div>
        <div class="v" style="color:var(--green)">${fmt(e.amount)} ${cur()}</div>
        <button class="btn" style="margin-inline-start:8px" data-act="delincome" data-id="${e.id}">حذف</button></div>`).join('') || `<div class="empty">لا إيرادات مسجلة</div>`}
    </div>
  </div>`;
}
function incomeFormHTML(){
  const f = S.incForm || { source: INCOME_CATS[0], amount: '', note: '' };
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="incomes">رجوع</button><h1>إيراد جديد</h1></div>
    <div class="card">
      <div class="field"><label>البند</label><select id="in_src">${INCOME_CATS.map(c=>`<option ${f.source===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="field"><label>المبلغ (${cur()})</label><input id="in_amt" type="number" inputmode="decimal" value="${f.amount||''}" placeholder="0"></div>
      <div class="field"><label>ملاحظة (اختياري)</label><input id="in_note" value="${esc(f.note||'')}" placeholder="مثال: توصيل أوردر"></div>
    </div>
    <button class="paybtn" data-act="saveincome">حفظ الإيراد</button>
  </div>`;
}
function saveIncome(){
  const src = ($('#in_src')||{}).value || INCOME_CATS[0];
  const amt = Number(($('#in_amt')||{}).value) || 0;
  const note = (($('#in_note')||{}).value || '').trim();
  if(amt <= 0){ toast('اكتب المبلغ'); return; }
  const id = DB.uuid();
  DB.run('INSERT INTO incomes(id,source,amount,note,created_at,device) VALUES(?,?,?,?,?,?)',[id, src, round2(amt), note, DB.now(), DB.deviceId()]);
  cashIn(amt, 'إيراد — '+src, note, 'cash');
  DB.logChange('income', id, 'create', { source: src, amount: round2(amt) });
  S.incForm = null; S.tab = 'incomes';
  toast('تم حفظ الإيراد');
  render();
}

function expensesHTML(){
  const rows = DB.all('SELECT * FROM expenses ORDER BY created_at DESC LIMIT 80');
  const month = DB.one("SELECT COALESCE(SUM(amount),0) t, COUNT(*) n FROM expenses WHERE date(created_at) >= date('now','localtime','-29 days')");
  return `<div class="scroll">
    <div class="screenhead"><h1>المصروفات</h1><button class="btn gold" data-act="newexpense">+ مصروف</button></div>
    <div class="stat">
      <div class="card"><div class="k">مصروفات ٣٠ يوم</div><div class="num" style="color:var(--red)">${fmt(month.t)}<span class="cur">${cur()}</span></div></div>
      <div class="card"><div class="k">عددها</div><div class="num">${month.n}</div></div>
    </div>
    <div class="card" style="padding:2px 14px">
      ${rows.map(e=>`<div class="row"><div class="t"><div class="n">${esc(e.category||'')}</div><div class="s">${esc(e.note||'')}${e.note?' · ':''}${dt(e.created_at)}</div></div>
        <div class="v" style="color:var(--red)">${fmt(e.amount)} ${cur()}</div>
        <button class="btn" style="margin-inline-start:8px" data-act="delexpense" data-id="${e.id}">حذف</button></div>`).join('') || `<div class="empty">لا مصروفات مسجلة</div>`}
    </div>
  </div>`;
}
function expenseFormHTML(){
  const cats = expenseCats();
  const f = S.expForm || { category: cats[0], amount: '', note: '' };
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="expenses">رجوع</button><h1>مصروف جديد</h1></div>
    <div class="card">
      <div class="field"><label>البند</label><select id="ex_cat">${cats.map(c=>`<option ${f.category===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="field"><label>المبلغ (${cur()})</label><input id="ex_amt" type="number" inputmode="decimal" value="${f.amount||''}" placeholder="0"></div>
      <div class="field"><label>ملاحظة (اختياري)</label><input id="ex_note" value="${esc(f.note||'')}" placeholder="مثال: إيجار ديسمبر"></div>
    </div>
    <button class="paybtn" data-act="saveexpense">حفظ المصروف</button>
  </div>`;
}
function saveExpense(){
  const cat = ($('#ex_cat')||{}).value || expenseCats()[0];
  const amt = Number(($('#ex_amt')||{}).value) || 0;
  const note = (($('#ex_note')||{}).value || '').trim();
  if(amt <= 0){ toast('اكتب مبلغ المصروف'); return; }
  const id = DB.uuid(), at = DB.now();
  DB.run('INSERT INTO expenses(id,category,amount,note,created_at,device) VALUES(?,?,?,?,?,?)',[id, cat, round2(amt), note, at, DB.deviceId()]);
  cashOut(amt, 'مصروف — '+cat, note, 'cash');
  DB.logChange('expense', id, 'create', { category: cat, amount: round2(amt) });
  S.expForm = null; S.tab = 'expenses';
  toast('تم حفظ المصروف');
  render();
}

/* ---------- returns ---------- */
function returnedQty(invoiceId, name){
  const r = DB.one('SELECT COALESCE(SUM(ri.qty),0) q FROM return_items ri JOIN invoice_returns r ON r.id=ri.return_id WHERE r.invoice_id=? AND ri.name=?', [invoiceId, name]);
  return r ? Number(r.q) || 0 : 0;
}
function openReturn(invoiceId){
  const inv = DB.one('SELECT * FROM invoices WHERE id=?', [invoiceId]); if(!inv) return;
  S.ret = { invoiceId, qty: {}, method: inv.pay_method === 'credit' ? 'credit' : 'cash', note: '' };
  S.tab = 'returnform';
  render();
}
function invoiceReturns(invoiceId){
  return DB.all('SELECT * FROM invoice_returns WHERE invoice_id=? ORDER BY created_at DESC', [invoiceId]);
}
function retLines(){
  if(!S.ret) return [];
  const inv = DB.one('SELECT * FROM invoices WHERE id=?', [S.ret.invoiceId]); if(!inv) return [];
  return DB.all('SELECT * FROM invoice_items WHERE invoice_id=? ORDER BY rowid', [inv.id]).map(it => {
    const done = returnedQty(inv.id, it.name);
    return Object.assign({}, it, { done, max: Math.max(0, round2(Number(it.qty) - done)) });
  });
}
function retTotal(){
  return round2(retLines().reduce((s,l)=> s + (Number(S.ret.qty[l.name])||0) * Number(l.price), 0));
}
function returnHTML(){
  if(!S.ret) return invoicesHTML();
  const inv = DB.one('SELECT * FROM invoices WHERE id=?', [S.ret.invoiceId]);
  if(!inv){ S.ret = null; return invoicesHTML(); }
  const lines = retLines();
  const total = retTotal();
  const cust = inv.customer_id ? DB.one('SELECT name,balance FROM customers WHERE id=?', [inv.customer_id]) : null;
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="invoices">رجوع</button><h1>إرجاع من فاتورة #${inv.number}</h1></div>
    <div class="muted" style="margin:0 2px 8px">حدّد الكميات الراجعة. المخزون يرجع تلقائياً، والحساب يُعدَّل إن كان البيع آجلاً.</div>
    <div class="card" style="padding:2px 14px">
      ${lines.map(l=>`<div class="row"><div class="t"><div class="n">${esc(l.name)}</div><div class="s">مباع ${l.qty}${l.done>0?' · مرتجع '+l.done:''} · ${fmt(l.price)} ${cur()}</div></div>
        <div class="qty"><button data-act="retdec" data-id="${esc(l.name)}">−</button><span>${Number(S.ret.qty[l.name])||0}</span><button data-act="retinc" data-id="${esc(l.name)}">+</button></div></div>`).join('')}
    </div>
    ${cust?`<div class="seg"><button class="seg-b ${S.ret.method==='cash'?'on':''}" data-act="retmethod" data-id="cash">استرداد نقدي</button><button class="seg-b ${S.ret.method==='credit'?'on':''}" data-act="retmethod" data-id="credit">خصم من حساب ${esc(cust.name)}</button></div>`:''}
    <div class="card" style="margin-top:10px"><div class="row"><div class="t"><div class="n">قيمة المرتجع</div><div class="s">${cust&&S.ret.method==='credit'?'يُخصم من رصيد العميل':'يُرد نقداً للعميل'}</div></div><div class="v" style="font-size:16px">${money(total)}</div></div></div>
    <button class="paybtn" data-act="savereturn" style="margin-top:10px">تأكيد الإرجاع</button>
  </div>`;
}
function doReturn(){
  if(!S.ret) return;
  const inv = DB.one('SELECT * FROM invoices WHERE id=?', [S.ret.invoiceId]); if(!inv) return;
  const picked = retLines().map(l => ({ l, q: Number(S.ret.qty[l.name]) || 0 })).filter(x => x.q > 0);
  if(!picked.length){ toast('اختر كمية للإرجاع'); return; }
  const netTotal = round2(picked.reduce((s2,x) => s2 + x.q * Number(x.l.price), 0));
  const rRate = invRate(inv);
  const rTax = rRate > 0 ? round2(netTotal * rRate) : 0;
  const total = round2(netTotal + rTax);
  const num = Number(DB.setting('return_seq','1'));
  const id = DB.uuid(), at = DB.now();
  DB.run('INSERT INTO invoice_returns(id,invoice_id,number,total,method,note,created_at,device,tax) VALUES(?,?,?,?,?,?,?,?,?)',
    [id, inv.id, num, total, S.ret.method, S.ret.note || '', at, DB.deviceId(), rTax]);
  picked.forEach(({ l, q }) => {
    DB.run('INSERT INTO return_items(id,return_id,product_id,name,qty,price,cost,total) VALUES(?,?,?,?,?,?,?,?)',
      [DB.uuid(), id, l.product_id || '', l.name, q, l.price, l.cost, round2(q * Number(l.price))]);
    if(l.product_id && !Number(l.is_service)){
      stockIn(l.product_id, q, 'مرتجع #'+num);
      DB.logChange('product', l.product_id, 'stock_return', { qty: q, returnNo: num });
    }
  });
  DB.setSetting('return_seq', num + 1);
  if(inv.customer_id && S.ret.method === 'credit'){
    const newDue = Math.max(0, round2(Number(inv.due || 0) - total));
    DB.run('UPDATE invoices SET due=?, status=? WHERE id=?', [newDue, newDue <= 0 ? 'paid' : 'partial', inv.id]);
    DB.run('UPDATE customers SET balance=balance-? WHERE id=?', [total, inv.customer_id]);
    DB.logChange('customer', inv.customer_id, 'return_credit', { returnNo: num, amount: total });
  }
  if(S.ret.method !== 'credit') cashOut(total, 'مرتجع #'+num, '', 'cash');
  DB.logChange('return', id, 'create', { invoice: inv.number, total, method: S.ret.method });
  S.ret = null; S.invoiceId = inv.id; S.tab = 'invoice';
  toast('تم تسجيل المرتجع');
  render();
}
function returnsListHTML(){
  const rows = DB.all('SELECT r.*, i.number invnum FROM invoice_returns r LEFT JOIN invoices i ON i.id=r.invoice_id ORDER BY r.created_at DESC LIMIT 100');
  if(!rows.length) return `<div class="empty">لا مرتجعات بعد</div>`;
  return `<div class="card" style="padding:2px 14px">${rows.map(r=>`<div class="row" data-act="openinvoice" data-id="${r.invoice_id}">
      <div class="t"><div class="n">مرتجع #${r.number} · فاتورة #${r.invnum||''}</div><div class="s">${dt(r.created_at)} · ${r.method==='credit'?'على حساب العميل':'نقدي'}</div></div>
      <div class="v" style="color:var(--red)">−${fmt(r.total)} ${cur()}</div></div>`).join('')}</div>`;
}

/* ---------- edit / cancel a saved invoice ---------- */
function invoiceHasReturns(id){
  const r = DB.one('SELECT COUNT(*) c FROM invoice_returns WHERE invoice_id=?', [id]);
  return !!(r && Number(r.c));
}
function cancelInvoice(id){
  const inv = DB.one('SELECT * FROM invoices WHERE id=?', [id]); if(!inv) return;
  if(inv.status === 'canceled'){ toast('الفاتورة ملغاة بالفعل'); return; }
  const at = DB.now();
  DB.all('SELECT * FROM invoice_items WHERE invoice_id=?', [id]).forEach(it => {
    if(!it.product_id || Number(it.is_service)) return;
    const back = round2(Number(it.qty) - returnedQty(id, it.name));
    if(back > 0){
      stockAdjust(it.product_id, back, 'إلغاء فاتورة #'+(inv.number||''));
      DB.logChange('product', it.product_id, 'stock_cancel', { qty: back, invoice: inv.number });
    }
  });
  if(inv.customer_id && Number(inv.due) > 0){
    DB.run('UPDATE customers SET balance=balance-? WHERE id=?', [Number(inv.due), inv.customer_id]);
    DB.logChange('customer', inv.customer_id, 'cancel_release', { invoice: inv.number, amount: Number(inv.due) });
  }
  DB.run("UPDATE invoices SET status='canceled', due=0 WHERE id=?", [id]);
  DB.logChange('invoice', id, 'cancel', { number: inv.number, total: inv.total });
  S.editInv = null;
  toast('أُلغيت الفاتورة ورجع المخزون');
  render();
}
function openEditInvoice(id){
  const inv = DB.one('SELECT * FROM invoices WHERE id=?', [id]); if(!inv) return;
  if(inv.status === 'canceled'){ toast('الفاتورة ملغاة'); return; }
  if(invoiceHasReturns(id)){ toast('عليها مرتجع — عدّلها بالإرجاع أو ألغِ الفاتورة'); return; }
  S.editInv = { invoiceId: id, qty: {}, price: {} };
  DB.all('SELECT * FROM invoice_items WHERE invoice_id=? ORDER BY rowid', [id]).forEach(it => {
    S.editInv.qty[it.id] = Number(it.qty);
    S.editInv.price[it.id] = Number(it.price);
  });
  S.tab = 'invoiceedit';
  render();
}
function editLines(){
  if(!S.editInv) return [];
  return DB.all('SELECT * FROM invoice_items WHERE invoice_id=? ORDER BY rowid', [S.editInv.invoiceId]);
}
function editNewTotal(){
  const inv = DB.one('SELECT * FROM invoices WHERE id=?', [S.editInv.invoiceId]);
  const sum = editLines().reduce((s2,it) => s2 + (Number(S.editInv.qty[it.id])||0) * (Number(S.editInv.price[it.id])||0), 0);
  return Math.max(0, round2(sum - Number(inv.discount||0)));
}
function saveInvoiceEdit(){
  const inv = DB.one('SELECT * FROM invoices WHERE id=?', [S.editInv.invoiceId]); if(!inv) return;
  const at = DB.now();
  const oldDue = Number(inv.due || 0);
  document.querySelectorAll('[data-eiq]').forEach(el => { S.editInv.qty[el.dataset.eiq] = Number(el.value) || 0; });
  document.querySelectorAll('[data-eip]').forEach(el => { S.editInv.price[el.dataset.eip] = Number(el.value) || 0; });
  const planned = editLines().map(it => ({ it, q: Number(S.editInv.qty[it.id]) || 0, pr: Number(S.editInv.price[it.id]) || 0 }));
  if(planned.some(x => x.q <= 0)){ toast('الكمية لازم تكون أكبر من صفر — لإلغاء السطر ألغِ الفاتورة أو اعمل مرتجع'); return; }
  planned.forEach(({ it, q, pr }) => {
    if(it.product_id && !Number(it.is_service)){
      const delta = round2(Number(it.qty) - q);
      if(delta !== 0) stockAdjust(it.product_id, delta, 'تعديل فاتورة #'+(inv.number||''));
    }
    DB.run('UPDATE invoice_items SET qty=?, price=?, total=? WHERE id=?', [q, pr, round2(q*pr - Number(it.disc||0)), it.id]);
  });
  const subNew = editNewTotal();
  const rate = invRate(inv);
  const taxNew = rate > 0 ? round2(subNew * rate) : 0;
  const total = round2(subNew + taxNew);
  const paid = Math.min(Number(inv.paid || 0), total);
  const due = Math.max(0, round2(total - paid));
  const status = due <= 0 ? 'paid' : (paid > 0 ? 'partial' : 'credit');
  DB.run('UPDATE invoices SET total=?, paid=?, due=?, status=?, tax=? WHERE id=?', [total, paid, due, status, taxNew, inv.id]);
  if(inv.customer_id){
    const delta = round2(due - oldDue);
    if(delta !== 0) DB.run('UPDATE customers SET balance=balance+? WHERE id=?', [delta, inv.customer_id]);
  }
  DB.logChange('invoice', inv.id, 'edit', { number: inv.number, total, due });
  S.editInv = null; S.invoiceId = inv.id; S.tab = 'invoice';
  toast('تم تعديل الفاتورة');
  render();
}
function invoiceEditHTML(){
  if(!S.editInv) return invoicesHTML();
  const inv = DB.one('SELECT * FROM invoices WHERE id=?', [S.editInv.invoiceId]); if(!inv){ S.editInv=null; return invoicesHTML(); }
  const lines = editLines();
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="invoices">رجوع</button><h1>تعديل فاتورة #${inv.number}</h1></div>
    <div class="muted" style="margin:0 2px 8px">عدّل الكمية أو السعر، والمخزون وحساب العميل يتعدلوا بالفرق وحده.</div>
    ${lines.map(it=>`<div class="card" style="margin-bottom:8px">
      <div class="muted" style="margin-bottom:6px">${esc(it.name)}</div>
      <div class="two">
        <div class="field"><label>الكمية</label><input type="number" inputmode="decimal" value="${S.editInv.qty[it.id]}" data-eiq="${it.id}"></div>
        <div class="field"><label>السعر</label><input type="number" inputmode="decimal" value="${S.editInv.price[it.id]}" data-eip="${it.id}"></div>
      </div>
    </div>`).join('')}
    <div class="card"><div class="row"><div class="t"><div class="n">الإجمالي الجديد</div><div class="s" id="editPaid">المدفوع ${fmt(Math.min(Number(inv.paid||0), editNewTotal()))} ${cur()}</div></div><div class="v" id="editTotal" style="font-size:16px">${money(editNewTotal())}</div></div></div>
    <button class="paybtn" data-act="saveinvoiceedit" style="margin-top:10px">حفظ التعديل</button>
  </div>`;
}

/* ---------- barcode scan (EAN-13 read from the camera, decoded here) ---------- */
const EAN_L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const EAN_G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
const EAN_R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100'];
const EAN_PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
function eanChecksumOk(d){
  if(!d || d.length !== 13) return false;
  let sum = 0;
  for(let i=0;i<12;i++) sum += Number(d[i]) * (i%2===0?1:3);
  return ((10 - (sum%10))%10) === Number(d[12]);
}
function eanFromRow(px, width){
  const lum = new Array(width);
  let min = 255, max = 0;
  for(let x=0;x<width;x++){
    const i = x*4; const v = (px[i]*299 + px[i+1]*587 + px[i+2]*114)/1000;
    lum[x] = v; if(v<min) min=v; if(v>max) max=v;
  }
  if(max - min < 45) return null;
  const th = (min + max) / 2;
  let first = -1, last = -1;
  for(let x=0;x<width;x++){ if(lum[x] < th){ if(first<0) first = x; last = x; } }
  if(first < 0) return null;
  const span = last - first + 1;
  const modules = 95;
  const mw = span / modules;
  if(span < 90 || mw < 1.3) return null;   /* too small on screen to trust */
  let bits = '';
  for(let m=0;m<modules;m++){
    const x = Math.round(first + (m + 0.5) * mw);
    bits += (lum[Math.min(width-1, x)] < th) ? '1' : '0';
  }
  if(bits.slice(0,3) !== '101' || bits.slice(45,50) !== '01010' || bits.slice(92,95) !== '101') return null;
  let digits = '', parity = '';
  for(let g=0; g<6; g++){
    const chunk = bits.substr(3 + g*7, 7);
    let li = EAN_L.indexOf(chunk), gi = EAN_G.indexOf(chunk);
    if(li >= 0){ digits += String(li); parity += 'L'; }
    else if(gi >= 0){ digits += String(gi); parity += 'G'; }
    else return null;
  }
  const firstDigit = EAN_PARITY.indexOf(parity);
  if(firstDigit < 0) return null;
  for(let g=0; g<6; g++){
    const chunk = bits.substr(50 + g*7, 7);
    const ri = EAN_R.indexOf(chunk);
    if(ri < 0) return null;
    digits += String(ri);
  }
  return String(firstDigit) + digits;
}
function decodeEAN13FromCanvas(cv){
  try {
    const ctx = cv.getContext('2d');
    const h = cv.height, w = cv.width;
    const rows = [0.3,0.35,0.4,0.45,0.5,0.55,0.6,0.65,0.7].map(f=>Math.floor(h*f));
    const seen = {};
    for(const y of rows){
      const data = ctx.getImageData(0, y, w, 1).data;
      const code = eanFromRow(data, w);
      if(!code) continue;
      if(eanChecksumOk(code)) return code;            /* a proper EAN-13 wins immediately */
      seen[code] = (seen[code] || 0) + 1;             /* shops print labels that skip the check digit */
    }
    for(const code in seen) if(seen[code] >= 2) return code;
  } catch(e){ jsError('decode: '+e.message); }
  return null;
}
function scanSheetHTML(){
  return `<div class="scanwrap">
    <video id="scanVideo" playsinline muted autoplay style="width:100%;height:100%;object-fit:cover"></video>
    <div class="scanfrm"></div>
    <div class="scanhint" id="scanHint">وجّه الكاميرا على الباركود — بيقرا لوحده</div>
    <button class="btn" style="position:absolute;bottom:26px;left:0;right:0;margin:auto;width:max-content;background:var(--card)" data-act="closesheet">إلغاء</button>
  </div>`;
}
async function startScan(){
  try {
    if(window.SandNative && window.SandNative.askCamera){ window.SandNative.askCamera(); await new Promise(r=>setTimeout(r,350)); }
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    S.scanStream = stream;
    const v = document.getElementById('scanVideo');
    if(!v){ stream.getTracks().forEach(t=>t.stop()); return; }
    v.srcObject = stream;
    try { await v.play(); } catch(e){ }
    scanLoop(v);
  } catch(e){
    jsError('scan open: ' + (e && e.message));
    const el = document.getElementById('scanHint');
    if(el) el.textContent = 'مش قادر أفتح الكاميرا — اقفل واكتب الباركود في البحث';
  }
}
function stopScan(){
  try { if(S.scanStream){ S.scanStream.getTracks().forEach(t=>t.stop()); S.scanStream = null; } } catch(e){ }
  S.scan = false;
}
function scanLoop(v){
  const cv = document.createElement('canvas');
  const tick = () => {
    if(!S.scan){ return; }
    try {
      if(v.videoWidth && v.videoHeight){
        cv.width = v.videoWidth; cv.height = v.videoHeight;
        cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
        const code = decodeEAN13FromCanvas(cv);
        if(code){ onScanned(code); return; }
      }
    } catch(e){ jsError('scan tick: ' + e.message); }
    setTimeout(tick, 200);
  };
  tick();
}
document.addEventListener('visibilitychange', function(){
  if(document.hidden && S.scan){ stopScan(); try{ renderSheet(); }catch(e){ } }
});
function onScanned(code){
  stopScan();
  renderSheet();
  const p = DB.one('SELECT * FROM products WHERE barcode=?',[code]);
  if(p){ addToCart(p.id); toast('اتضاف: ' + p.name); return; }
  toast('باركود ' + code + ' مش مسجل');
  S.form = { barcode: code }; S.tab = 'productform'; render();
}

function invoiceShareText(inv, items){
  const shop = DB.setting('shop_name','متجر سند');
  const c = cur();
  const d = new Date(inv.created_at); const p2 = n => String(n).padStart(2,'0');
  const lines = items.map(it => `${it.name} × ${Number(it.qty)} = ${fmt(it.total)} ${c}`);
  const out = [shop, `فاتورة #${inv.number}`, `${p2(d.getDate())}/${p2(d.getMonth()+1)} ${p2(d.getHours())}:${p2(d.getMinutes())}`, '----------------'];
  lines.forEach(l => out.push(l));
  out.push('----------------');
  if(Number(inv.tax) > 0){ out.push(`قبل الضريبة: ${fmt(round2(Number(inv.total)-Number(inv.tax)))} ${c}`); out.push(`الضريبة: ${fmt(inv.tax)} ${c}`); }
  out.push(`الإجمالي: ${fmt(inv.total)} ${c}`);
  { const f = invFx(inv); if(f){ out.push(`استلمت: ${fmt(f.amount)} ${f.code} = ${fmt(f.base)} ${c}`); out.push(`سعر ${f.code}: ${fmt(f.rate)} ${c}`); const ch = invFxChange(inv); if(ch>0) out.push(`الباقي: ${fmt(ch)} ${f.code}`); } }
  if(Number(inv.paid) > 0) out.push(`المدفوع: ${fmt(inv.paid)} ${c}`);
  if(Number(inv.due) > 0) out.push(`الباقي: ${fmt(inv.due)} ${c}`);
  out.push('شكراً لتعاملكم معنا');
  return out.join('\n');
}
function shareInvoice(id){
  const inv = DB.one('SELECT * FROM invoices WHERE id=?',[id]); if(!inv) return;
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=? ORDER BY rowid',[id]);
  const text = invoiceShareText(inv, items);
  try {
    if(window.SandNative && window.SandNative.shareText){ window.SandNative.shareText(text); return; }
  } catch(e){ jsError('share: '+e.message); }
  try {
    if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(text); toast('اتنسخت الفاتورة — الصقها في واتساب'); return; }
  } catch(e){ jsError('clipboard: '+e.message); }
  toast('المشاركة مش متاحة هنا');
}

function invoiceHTML(id){
  const inv = DB.one('SELECT * FROM invoices WHERE id=?',[id]);
  if(!inv) return invoicesHTML();
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=?',[id]);
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="invoices">رجوع</button><h1>فاتورة #${inv.number}</h1></div>
    <div class="card">
      ${items.map(it=>`<div class="row"><div class="t"><div class="n">${esc(it.name)}</div><div class="s">${it.qty} × ${fmt(it.price)}</div></div><div class="v">${money(it.total)}</div></div>`).join('')}
      ${Number(inv.tax)>0?`<div class="row"><div class="t"><div class="n">المجموع قبل الضريبة</div></div><div class="v">${money(round2(Number(inv.total)-Number(inv.tax)))}</div></div>
      <div class="row"><div class="t"><div class="n">الضريبة</div></div><div class="v">${money(inv.tax)}</div></div>`:''}
      <div class="row" style="border-top:1px solid var(--line)"><div class="t"><div class="n">الإجمالي</div></div><div class="v" style="font-size:16px">${money(inv.total)}</div></div>
      <div class="row"><div class="t"><div class="n">طريقة الدفع</div></div><div class="v">${METHODS[inv.pay_method]||''}</div></div>
      ${(()=>{ const f = invFx(inv); return f ? `<div class="row"><div class="t"><div class="n">مدفوع بعملة</div><div class="s">1 ${esc(f.code)} = ${fmt(f.rate)} ${cur()}</div></div><div class="v">${fmt(f.amount)} ${esc(f.code)}</div></div>` : ''; })()}
      ${Number(inv.due)>0?`<div class="row"><div class="t"><div class="n">الباقي على العميل</div></div><div class="v" style="color:var(--red)">${fmt(inv.due)} ${cur()}</div></div>`:''}
      ${(()=>{ const rs = invoiceReturns(id); const rt = round2(rs.reduce((s2,r)=>s2+Number(r.total),0));
        return rt>0 ? `<div class="row"><div class="t"><div class="n">المرتجعات</div><div class="s">${rs.length} مرتجع</div></div><div class="v" style="color:var(--red)">−${fmt(rt)} ${cur()}</div></div>` : ''; })()}
    </div>
    ${inv.status==='canceled'?`<div class="card" style="margin-top:10px"><div class="row"><div class="t"><div class="n" style="color:var(--red)">ملغاة</div><div class="s">رجع المخزون وتحرر حساب العميل، والسجل باقٍ للمراجعة</div></div></div></div>`:''}
    ${inv.status!=='canceled'?`<button class="btn" style="width:100%;justify-content:center;margin-top:10px" data-act="openreturn" data-id="${inv.id}">إرجاع من الفاتورة</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:10px" data-act="editinvoice" data-id="${inv.id}">تعديل الفاتورة</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:10px;color:var(--red)" data-act="askcancel" data-id="${inv.id}">إلغاء الفاتورة</button>`:''}
    <button class="btn gold" style="width:100%;justify-content:center;margin-top:10px" data-act="shareinvoice" data-id="${inv.id}">مشاركة الفاتورة (واتساب)</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:10px" data-act="print">طباعة الفاتورة</button>
  </div>`;
}


/* ---------- purchases & suppliers ---------- */
function suppliersListHTML(){
  const list = DB.all('SELECT * FROM suppliers ORDER BY name');
  const rows = list.map(sp=>`<div class="row" data-act="editsupplier" data-id="${sp.id}">
      <div class="t"><div class="n">${esc(sp.name)}</div><div class="s">${esc(sp.phone||'')}${sp.note?' · '+esc(sp.note):''}</div></div>
      <div class="v" style="color:${Number(sp.balance)>0?'var(--red)':'var(--muted)'}">${Number(sp.balance)>0?money(sp.balance):'لا مستحقات'}</div>
    </div>`).join('') || `<div class="empty">لا يوجد موردون</div>`;
  return `<div class="card" style="padding:2px 14px;margin-top:10px">${rows}</div>
  <div class="muted" style="margin-top:10px">${list.length} مورد · الرصيد الأحمر يعني مبلغ مستحق للمورد</div>`;
}

function purchasesListHTML(){
  const list = DB.all(`SELECT p.*, s.name AS supplier FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE COALESCE(p.kind,'sale')<>'order' ORDER BY p.created_at DESC LIMIT 50`);
  const rows = list.map(p=>`<div class="row" data-act="purchase" data-id="${p.id}">
      <div class="t"><div class="n">شراء #${p.number}</div><div class="s">${esc(p.supplier||'بدون مورد')} · ${dt(p.created_at)} · ${p.status==='paid'?'مدفوعة':'آجلة'}</div></div>
      <div class="v">${money(p.total)}</div>
    </div>`).join('') || `<div class="empty">لا توجد فواتير شراء</div>`;
  return `<div class="card" style="padding:2px 14px;margin-top:10px">${rows}</div>`;
}

function purchaseOrdersHTML(){
  const rows = DB.all(`SELECT p.*, s.name AS supplier FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.kind='order' ORDER BY p.created_at DESC LIMIT 60`);
  return `<div class="card" style="padding:2px 14px;margin-top:10px">
    ${rows.map(o=>`<div class="row" data-act="purchaseorder" data-id="${o.id}"><div class="t"><div class="n">أمر شراء #${o.number}${o.status==='converted'?' · اتحول':''}</div><div class="s">${esc(o.supplier||'بدون مورد')} · ${dt(o.created_at)}</div></div><div class="v">${money(o.total)}</div></div>`).join('') || `<div class="empty">لا أوامر شراء بعد — اعمل واحد من "فاتورة شراء" بزر حفظ كأمر شراء</div>`}
  </div>`;
}
function purchaseOrderHTML(id){
  const o = DB.one("SELECT p.*, s.name AS supplier FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?",[id]);
  if(!o) return inventoryHTML();
  const items = DB.all('SELECT * FROM purchase_items WHERE purchase_id=?',[id]);
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="invsub" data-id="orders">رجوع</button><h1>أمر شراء #${o.number}</h1></div>
    <div class="card">
      <div class="row"><div class="t"><div class="n">${esc(o.supplier||'بدون مورد')}</div><div class="s">${dt(o.created_at)}</div></div><div class="v" style="font-size:16px">${money(o.total)}</div></div>
      ${items.map(it=>`<div class="row"><div class="t"><div class="n">${esc(it.name)}</div><div class="s">${Number(it.qty)} × ${fmt(it.cost)}</div></div><div class="v">${money(it.total)}</div></div>`).join('')}
    </div>
    <div class="muted" style="margin:8px 2px">أمر الشراء مش بيدخل مخزون ولا بيدفع فلوس. لما البضاعة توصل حوّله لفاتورة شراء وادخل الكميات.</div>
    <button class="paybtn" style="margin-top:10px" data-act="usepo" data-id="${o.id}">حوّله لفاتورة شراء</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:10px;color:var(--red)" data-act="delpo" data-id="${o.id}">حذف الأمر</button>
  </div>`;
}
function savePurchaseOrder(){
  const f = S.pform; if(!f || !f.lines.length){ toast('أضف صنفاً واحداً على الأقل'); return; }
  const sup = document.getElementById('pf_supplier') ? document.getElementById('pf_supplier').value : '';
  const total = f.lines.reduce((a,l)=>a+l.qty*l.cost,0);
  const num = Number(DB.setting('po_seq','1'));
  const id = DB.uuid();
  DB.run('INSERT INTO purchases(id,number,supplier_id,total,paid,status,created_at,device,kind) VALUES(?,?,?,?,?,?,?,?,?)',
    [id, num, sup||null, total, 0, 'open', DB.now(), DB.deviceId(), 'order']);
  f.lines.forEach(l=>{
    DB.run('INSERT INTO purchase_items(id,purchase_id,product_id,name,qty,cost,total) VALUES(?,?,?,?,?,?,?)',
      [DB.uuid(), id, l.product_id, l.name, l.qty, l.cost, l.qty*l.cost]);
  });
  DB.setSetting('po_seq', num+1);
  DB.logChange('purchase_order', id, 'create', { number:num, total });
  S.pform = null; S.invSub = 'orders'; S.tab = 'inventory';
  toast('تم حفظ أمر الشراء #'+num);
  render();
}
function usePurchaseOrder(id){
  const o = DB.one("SELECT * FROM purchases WHERE id=? AND kind='order'",[id]); if(!o) return;
  const items = DB.all('SELECT * FROM purchase_items WHERE purchase_id=?',[id]);
  if(!items.length){ toast('الأمر فاضي'); return; }
  S.pform = { supplier_id: o.supplier_id||'', paid: true, lines: items.map(it=>({ product_id: it.product_id, name: it.name, qty: Number(it.qty), cost: Number(it.cost) })) };
  DB.run("UPDATE purchases SET status='converted' WHERE id=?",[id]);
  S.tab = 'purchaseform'; toast('الأمر اتحمل في فاتورة الشراء — راجع الكميات واحفظ');
  render();
}

function purchaseFormHTML(){
  const f = S.pform || (S.pform = { supplier_id:'', paid:true, lines:[] });
  const sups = DB.all('SELECT * FROM suppliers ORDER BY name');
  const prods = DB.all('SELECT * FROM products ORDER BY name');
  const total = f.lines.reduce((a,l)=>a+l.qty*l.cost,0);
  const lines = f.lines.map((l,i)=>`<div class="row"><div class="t"><div class="n">${esc(l.name)}</div><div class="s">${l.qty} × ${fmt(l.cost)}</div></div><div class="v">${fmt(l.qty*l.cost)}</div><button class="btn" style="height:30px;padding:0 10px" data-act="removeline" data-id="${i}">حذف</button></div>`).join('') || `<div class="empty">لم تُضف أصناف بعد</div>`;
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="inventory">رجوع</button><h1>فاتورة شراء</h1></div>
    <div class="card">
      <div class="field"><label>المورد</label><select id="pf_supplier"><option value="">بدون مورد</option>${sups.map(sp=>`<option value="${sp.id}" ${f.supplier_id===sp.id?'selected':''}>${esc(sp.name)}</option>`).join('')}</select></div>
      <div class="sec-title">أصناف الفاتورة</div>
      <div class="field"><label>الصنف</label><select id="pf_product">${prods.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
      <div class="f2">
        <div class="field"><label>الكمية</label><input id="pf_qty" type="number" inputmode="decimal" value="1"></div>
        <div class="field"><label>سعر التكلفة</label><input id="pf_cost" type="number" inputmode="decimal" value="${prods[0]?prods[0].cost:''}"></div>
      </div>
      <button class="btn gold" style="width:100%;justify-content:center" data-act="addline">إضافة صنف</button>
    </div>
    <div class="card" style="padding:2px 14px;margin-top:10px">${lines}</div>
    <div class="card" style="margin-top:10px">
      <div class="row"><div class="t"><div class="n">الإجمالي</div></div><div class="v" style="font-size:17px">${money(total)}</div></div>
      <div class="row"><div class="t"><div class="n">مدفوعة بالكامل</div><div class="s">إن لم تكن مدفوعة، يُضاف المبلغ على رصيد المورد</div></div><input type="checkbox" id="pf_paid" ${f.paid?'checked':''} style="width:22px;height:22px"></div>
    </div>
    <button class="paybtn" style="margin-top:10px" data-act="savepurchase">حفظ فاتورة الشراء</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:10px" data-act="savepo">حفظ كأمر شراء (بدون إضافة للمخزون)</button>
  </div>`;
}

function addPurchaseLine(){
  const pid = document.getElementById('pf_product').value;
  const p = DB.one('SELECT * FROM products WHERE id=?',[pid]); if(!p) return;
  const qty = Number(document.getElementById('pf_qty').value||0);
  const cost = Number(document.getElementById('pf_cost').value||0);
  if(qty<=0){ toast('اكتب كمية صحيحة'); return; }
  const f = S.pform || (S.pform = { supplier_id:'', paid:true, lines:[] });
  f.lines.push({ product_id:pid, name:p.name, qty, cost });
  render();
}

function savePurchase(){
  const f = S.pform; if(!f || !f.lines.length){ toast('أضف صنفاً واحداً على الأقل'); return; }
  const sup = document.getElementById('pf_supplier') ? document.getElementById('pf_supplier').value : '';
  const paid = document.getElementById('pf_paid') ? document.getElementById('pf_paid').checked : true;
  const total = f.lines.reduce((a,l)=>a+l.qty*l.cost,0);
  const num = Number(DB.setting('purchase_seq','1'));
  const id = DB.uuid(), at = DB.now();
  DB.run('INSERT INTO purchases(id,number,supplier_id,total,paid,status,created_at,device) VALUES(?,?,?,?,?,?,?,?)',
    [id, num, sup||null, total, paid?total:0, paid?'paid':'unpaid', at, DB.deviceId()]);
  f.lines.forEach(l=>{
    DB.run('INSERT INTO purchase_items(id,purchase_id,product_id,name,qty,cost,total) VALUES(?,?,?,?,?,?,?)',
      [DB.uuid(), id, l.product_id, l.name, l.qty, l.cost, l.qty*l.cost]);
    stockIn(l.product_id, l.qty, 'شراء #'+num);
    DB.run('UPDATE products SET cost=?, updated_at=? WHERE id=?', [l.cost, at, l.product_id]);
    DB.logChange('product', l.product_id, 'stock_in', { qty:l.qty, cost:l.cost, purchase:num });
  });
  if(!paid && sup) DB.run('UPDATE suppliers SET balance=COALESCE(balance,0)+? WHERE id=?', [total, sup]);
  if(paid) cashOut(total, 'فاتورة شراء #'+num, '', 'cash');
  DB.setSetting('purchase_seq', num+1);
  DB.logChange('purchase', id, 'create', { number:num, total, paid });
  S.pform = null; S.invSub = 'purchases'; S.tab = 'inventory';
  render(); toast('تم حفظ فاتورة الشراء #'+num);
}

function purchaseHTML(id){
  const p = DB.one(`SELECT p.*, s.name AS supplier FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?`,[id]);
  if(!p) return inventoryHTML();
  const items = DB.all('SELECT * FROM purchase_items WHERE purchase_id=?',[id]);
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="inventory">رجوع</button><h1>شراء #${p.number}</h1></div>
    <div class="card">
      <div class="row"><div class="t"><div class="n">${esc(p.supplier||'بدون مورد')}</div><div class="s">${dt(p.created_at)}</div></div><div class="v">${p.status==='paid'?'مدفوعة':'آجلة'}</div></div>
      ${items.map(it=>`<div class="row"><div class="t"><div class="n">${esc(it.name)}</div><div class="s">${it.qty} × ${fmt(it.cost)}</div></div><div class="v">${money(it.total)}</div></div>`).join('')}
      <div class="row"><div class="t"><div class="n">الإجمالي</div></div><div class="v" style="font-size:16px">${money(p.total)}</div></div>
    </div>
  </div>`;
}

function supplierFormHTML(){
  const f = S.sform || {};
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="inventory">رجوع</button><h1>${f.id?'تعديل مورد':'مورد جديد'}</h1></div>
    <div class="card">
      <div class="field"><label>اسم المورد</label><input id="sf_name" value="${esc(f.name||'')}" placeholder="مثال: مورد الجملة - العتبة"></div>
      <div class="field"><label>الهاتف</label><input id="sf_phone" value="${esc(f.phone||'')}" placeholder="01xxxxxxxxx"></div>
      <div class="field"><label>ملاحظة</label><input id="sf_note" value="${esc(f.note||'')}" placeholder="نوع التعامل"></div>
      ${f.id?`<div class="row"><div class="t"><div class="n">الرصيد المستحق</div><div class="s">يُسدد من شاشة المدفوعات لاحقاً</div></div><div class="v">${money(f.balance||0)}</div></div>`:''}
      <button class="paybtn" data-act="savesupplier" data-id="${f.id||''}">حفظ</button>
    </div>
  </div>`;
}

function saveSupplier(id){
  const g = k => { const el=document.getElementById(k); return el?el.value.trim():''; };
  const name = g('sf_name'); if(!name){ toast('اكتب اسم المورد'); return; }
  const rec = { name, phone:g('sf_phone'), note:g('sf_note') };
  if(id){ DB.run('UPDATE suppliers SET name=?,phone=?,note=? WHERE id=?',[rec.name,rec.phone,rec.note,id]); DB.logChange('supplier',id,'update',rec); }
  else { const nid=DB.uuid(); DB.run('INSERT INTO suppliers(id,name,phone,note,balance,created_at) VALUES(?,?,?,?,0,?)',[nid,rec.name,rec.phone,rec.note,DB.now()]); DB.logChange('supplier',nid,'create',rec); }
  S.sform=null; S.invSub='suppliers'; S.tab='inventory'; render(); toast('تم الحفظ');
}

/* ---------- report ---------- */
function reportHTML(){
  const per = S.rep || 'today';
  const span = per==='week' ? "date(i.created_at) >= date('now','localtime','-6 days')"
             : per==='month' ? "date(i.created_at) >= date('now','localtime','-29 days')"
             : per==='today' ? "date(i.created_at) = date('now','localtime')" : "1=1";
  const k = DB.one(`SELECT COUNT(*) n, COALESCE(SUM(i.total),0) t, COALESCE(SUM(i.paid),0) p, COALESCE(SUM(i.due),0) d FROM invoices i WHERE ${span} AND i.status<>'canceled' AND i.kind<>'quote'`);
  const prof = DB.one(`SELECT COALESCE(SUM(ii.qty*(ii.price-ii.cost)),0) v FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE ${span} AND i.status<>'canceled' AND i.kind<>'quote'`);
  const spanR = span.replace(/i\.created_at/g, 'r.created_at');
  const ret = DB.one(`SELECT COUNT(*) n, COALESCE(SUM(r.total),0) t FROM invoice_returns r WHERE ${spanR}`);
  const retProf = DB.one(`SELECT COALESCE(SUM(ri.qty*(ri.price-ri.cost)),0) v FROM return_items ri JOIN invoice_returns r ON r.id=ri.return_id WHERE ${spanR}`);
  const spanE = span.replace(/i\.created_at/g, 'e.created_at');
  const exp = DB.one(`SELECT COUNT(*) n, COALESCE(SUM(e.amount),0) t FROM expenses e WHERE ${spanE}`);
  const taxSum = DB.one(`SELECT COALESCE(SUM(i.tax),0) v FROM invoices i WHERE ${span} AND i.status<>'canceled' AND i.kind<>'quote'`);
  const retTax = DB.one(`SELECT COALESCE(SUM(r.tax),0) v FROM invoice_returns r WHERE ${spanR}`);
  const spanI = span.replace(/i\.created_at/g, 'ic.created_at');
  const inc = DB.one(`SELECT COUNT(*) n, COALESCE(SUM(ic.amount),0) t FROM incomes ic WHERE ${spanI}`);
  const items = DB.one(`SELECT COALESCE(SUM(ii.qty),0) q FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE ${span} AND i.status<>'canceled' AND i.kind<>'quote'`);
  const top = DB.all(`SELECT ii.name, SUM(ii.qty) q, SUM(ii.total) t FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE ${span} AND i.status<>'canceled' AND i.kind<>'quote' GROUP BY ii.name ORDER BY t DESC LIMIT 6`);
  const byMethod = DB.all(`SELECT i.pay_method m, COUNT(*) n, SUM(i.total) t FROM invoices i WHERE ${span} AND i.status<>'canceled' AND i.kind<>'quote' GROUP BY i.pay_method ORDER BY t DESC`);
  const visitsDoneN = DB.one(`SELECT COUNT(*) n FROM visits WHERE status='done' AND ${span.replace(/i\.created_at/g,'done_at')}`).n;
  const fxRows = DB.all(`SELECT i.fx_code code, COUNT(*) n, SUM(i.fx_amount) fa, SUM(i.paid) base FROM invoices i WHERE ${span} AND i.status<>'canceled' AND i.kind<>'quote' AND COALESCE(i.fx_code,'')<>'' GROUP BY i.fx_code ORDER BY base DESC`);
  const topCust = DB.all(`SELECT c.name, COUNT(*) n, SUM(i.total) t, SUM(i.due) d FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.customer_id<>'' AND ${span} GROUP BY c.id ORDER BY t DESC LIMIT 5`);
  const low = DB.all(`SELECT * FROM products WHERE stock <= min_stock ORDER BY stock LIMIT 8`);
  const stockVal = DB.one(`SELECT COALESCE(SUM(stock*cost),0) c, COALESCE(SUM(stock*price),0) p, COUNT(*) n FROM products`);
  const avg = k.n ? k.t/k.n : 0;
  const periods = [['today','اليوم'],['week','٧ أيام'],['month','٣٠ يوم'],['all','الكل']];
  return `<div class="scroll">
    <div class="screenhead"><h1>التقارير</h1></div>
    <div class="seg">${periods.map(([k2,v])=>`<button class="seg-b ${per===k2?'on':''}" data-act="repperiod" data-id="${k2}">${v}</button>`).join('')}</div>
    <div class="stat">
      <div class="card"><div class="k">المبيعات</div><div class="num">${fmt(k.t)}<span class="cur">${cur()}</span></div></div>
      <div class="card"><div class="k">عدد الفواتير</div><div class="num">${k.n}</div></div>
    </div>
    <div class="stat">
      <div class="card"><div class="k">المرتجعات</div><div class="num" style="color:var(--red)">${fmt(ret.t)}<span class="cur">${cur()}</span></div></div>
      <div class="card"><div class="k">صافي المبيعات</div><div class="num">${fmt(round2(k.t - ret.t))}<span class="cur">${cur()}</span></div></div>
    </div>
    ${hideProfit()?`<div class="stat">
      <div class="card"><div class="k">متوسط الفاتورة</div><div class="num">${fmt(avg)}<span class="cur">${cur()}</span></div></div>
      <div class="card"><div class="k">المحصّل</div><div class="num">${fmt(k.p)}<span class="cur">${cur()}</span></div></div>
    </div>
    <div class="card" style="margin-bottom:10px"><div class="row"><div class="t"><div class="n">الربح والمصروفات</div><div class="s">للمالك فقط — يفتحها رمز المالك من «المزيد»</div></div><div class="v" style="color:var(--muted)">مخفي</div></div></div>
    <div class="stat"><div class="card" style="flex:1"><div class="k">آجل هذه الفترة</div><div class="num" style="color:var(--red)">${fmt(k.d)}<span class="cur">${cur()}</span></div></div></div>`
    :`<div class="stat">
      <div class="card"><div class="k">الربح الإجمالي</div><div class="num">${fmt(round2(prof.v - retProf.v))}<span class="cur">${cur()}</span></div></div>
      <div class="card"><div class="k">متوسط الفاتورة</div><div class="num">${fmt(avg)}<span class="cur">${cur()}</span></div></div>
    </div>
    <div class="stat">
      <div class="card"><div class="k">المصروفات</div><div class="num" style="color:var(--red)">${fmt(exp.t)}<span class="cur">${cur()}</span></div></div>
      <div class="card"><div class="k">إيرادات أخرى</div><div class="num" style="color:var(--green)">${fmt(inc.t)}<span class="cur">${cur()}</span></div></div>
      <div class="card" style="flex:1"><div class="k">صافي الربح</div><div class="num">${fmt(round2(prof.v - retProf.v - exp.t + inc.t))}<span class="cur">${cur()}</span></div></div>
      ${Number(taxSum.v)||Number(retTax.v)?`<div class="card" style="flex:1"><div class="k">الضريبة المحصّلة</div><div class="num">${fmt(round2(Number(taxSum.v)-Number(retTax.v)))}<span class="cur">${cur()}</span></div></div>`:''}
    </div>
    <div class="stat">
      <div class="card"><div class="k">المحصّل</div><div class="num">${fmt(k.p)}<span class="cur">${cur()}</span></div></div>
      <div class="card"><div class="k">آجل هذه الفترة</div><div class="num" style="color:var(--red)">${fmt(k.d)}<span class="cur">${cur()}</span></div></div>
    </div>`}
    <div class="muted" style="margin:2px 0 4px">${Number(items.q)} وحدة مباعة في الفترة</div>

    <div class="sec-title">حسب طريقة الدفع</div>
    <div class="card" style="padding:2px 14px">${byMethod.map(m=>`<div class="row"><div class="t"><div class="n">${METHODS[m.m]||m.m||'غير محدد'}</div><div class="s">${m.n} فاتورة</div></div><div class="v">${money(m.t)}</div></div>`).join('') || `<div class="empty">لا مبيعات في الفترة</div>`}</div>

    <div class="sec-title">زيارات العملاء</div>
    <div class="card"><div class="row"><div class="t"><div class="n">زيارات تمت في الفترة</div><div class="s">${visitsLate()?visitsLate()+' زيارة متأخرة لسه مخططة':'مفيش زيارات متأخرة'}</div></div><div class="v" style="font-size:16px">${visitsDoneN}</div></div></div>

    ${fxRows.length?`<div class="sec-title">مدفوعات بعملات تانية</div>
    <div class="card" style="padding:2px 14px">${fxRows.map(f=>`<div class="row"><div class="t"><div class="n">${esc(f.code)}</div><div class="s">${f.n} فاتورة</div></div><div class="v">${fmt(f.fa)} ${esc(f.code)}<div class="s" style="font-size:11px;color:var(--muted)">= ${fmt(f.base)} ${cur()}</div></div></div>`).join('')}</div>`:''}

    <div class="sec-title">الأكثر بيعاً</div>
    <div class="card" style="padding:2px 14px">${top.map(t=>`<div class="row"><div class="t"><div class="n">${esc(t.name)}</div><div class="s">${Number(t.q)} وحدة</div></div><div class="v">${money(t.t)}</div></div>`).join('') || `<div class="empty">لا مبيعات بعد</div>`}</div>

    ${topCust.length?`<div class="sec-title">أفضل العملاء</div>
    <div class="card" style="padding:2px 14px">${topCust.map(c=>`<div class="row"><div class="t"><div class="n">${esc(c.name)}</div><div class="s">${c.n} فاتورة${Number(c.d)>0?' · عليه '+fmt(c.d):''}</div></div><div class="v">${money(c.t)}</div></div>`).join('')}</div>`:''}

    <div class="sec-title">قيمة المخزون</div>
    <div class="card" style="padding:2px 14px">
      ${hideProfit()?'':`<div class="row"><div class="t"><div class="n">بسعر التكلفة</div><div class="s">${stockVal.n} صنف</div></div><div class="v">${money(stockVal.c)}</div></div>`}
      ${(()=>{ const spanS = span.replace(/i\.created_at/g,'s.created_at');
        const st = DB.one(`SELECT COALESCE(SUM(si.diff*si.cost),0) v, COUNT(*) n FROM stocktake_items si JOIN stocktakes s ON s.id=si.stocktake_id WHERE ${spanS}`);
        return Number(st.n) ? `<div class="row"><div class="t"><div class="n">تسويات الجرد</div><div class="s">${st.n} صنف اختلف</div></div><div class="v" style="color:${Number(st.v)<0?'var(--red)':'var(--green)'}">${money(st.v)}</div></div>` : ''; })()}
      <div class="row"><div class="t"><div class="n">بسعر البيع</div><div class="s">لو اتباع كله</div></div><div class="v">${money(stockVal.p)}</div></div>
    </div>

    <div class="sec-title">أصناف تحتاج طلب</div>
    <div class="card" style="padding:2px 14px">${low.map(p2=>`<div class="row" data-act="editproduct" data-id="${p2.id}"><div class="t"><div class="n">${esc(p2.name)}</div><div class="s">الحد ${Number(p2.min_stock)}</div></div><div class="v" style="color:var(--red)">${Number(p2.stock)}</div></div>`).join('') || `<div class="empty">كل الأصناف فوق حد التنبيه</div>`}</div>
  </div>`;
}


/* ---------- plans ---------- */
function plansHTML(){
  const cur = Plan.plan();
  const all = Object.values(PLANS);
  const cards = all.map(pl=>{
    const on = pl.id === cur.id;
    return `<div class="card ${on?'plan-on':''}" style="margin-bottom:10px">
      <div class="row" style="border-bottom:0">
        <div class="t"><div class="n">${esc(pl.name)}${on?' — خطتك':''}</div><div class="s">${esc(pl.note||'')}</div></div>
        <div class="v">${pl.price ? money(pl.price) + ' / شهر' : 'مجاناً'}</div>
      </div>
      <div class="muted" style="font-size:11.5px;margin-top:6px">${pl.flags.length} ميزة مفتوحة</div>
    </div>`;
  }).join('');
  return `<div class="scroll">
    <div class="screenhead"><h1>الخطط</h1><button class="btn" data-act="nav" data-nav="more">رجوع</button></div>
    <div class="card" style="margin-bottom:12px"><div class="muted">كل الميزات مفتوحة الآن على خطتك بلا مقابل. الخطط المدفوعة معروضة للاطلاع فقط، والاشتراك سيعمل بعد ربط حساب الدفع.</div></div>
    ${cards}
    <div class="sec-title">ما الذي تفتحه الخطط</div>
    <div class="card" style="padding:2px 14px">
      ${Plan.flags().slice(0,10).map(f=>`<div class="row"><div class="t"><div class="n" style="font-size:12.5px">${esc(featureName(f))}</div></div><div class="v" style="color:${Plan.on(f)?'var(--green)':'var(--muted)'}">${Plan.on(f)?'مفتوحة':'مقفلة'}</div></div>`).join('')}
    </div>
    <button class="btn" style="width:100%;justify-content:center;margin-top:12px;opacity:.6" data-act="paymob-off">الاشتراك عبر Paymob — غير مفعّل بعد</button>
    <div class="muted center" style="margin-top:8px;font-size:11px">Paymob يبقى مغلقاً حتى يتوفر حساب تاجر للمتجر والموافقة على الشروط.</div>
  </div>`;
}

/* ---------- barcodes & labels ---------- */
function barcodeSVG(value, opts){
  const o = Object.assign({format:'CODE128', width:1.6, height:42, displayValue:true, fontSize:12, margin:0, background:'#ffffff', lineColor:'#000000'}, opts||{});
  try {
    const el = document.createElement('svg');
    JsBarcode(el, String(value), o);
    return el.outerHTML;
  } catch(e) { return `<div class="muted" style="font-size:11px">باركود غير صالح</div>`; }
}
function newBarcode(){
  const base = String(Date.now()).slice(-11);
  return '2' + base + String(Math.floor(Math.random()*9)+1);
}

function labelsHTML(){
  const list = DB.all('SELECT * FROM products ORDER BY name');
  const rows = list.map(pr=>{
    const q = S.labelQty[pr.id]||0;
    return `<div class="row">
      <div class="t"><div class="n">${esc(pr.name)}</div><div class="s">${fmt(pr.price)} ${cur()} · ${esc(pr.barcode||'بدون باركود')}</div></div>
      <div class="qtybox"><button class="qbtn" data-act="lblminus" data-id="${pr.id}">−</button><span class="qval">${q}</span><button class="qbtn" data-act="lblplus" data-id="${pr.id}">+</button></div>
    </div>`;
  }).join('') || `<div class="empty">لا أصناف</div>`;
  const total = Object.values(S.labelQty).reduce((a,b)=>a+Number(b||0),0);
  return `<div class="scroll">
    <div class="screenhead"><h1>ملصقات الباركود</h1><button class="btn" data-act="nav" data-nav="products">رجوع</button></div>
    <div class="muted" style="margin-bottom:8px">اختر عدد الملصقات لكل صنف، ثم عاين واطبع. مقاس الملصق ٥٠×٣٠ مم.</div>
    <div class="card" style="padding:2px 14px">${rows}</div>
    <div style="display:flex;gap:10px;margin-top:10px">
      <button class="btn gold" style="flex:1;justify-content:center" data-act="labelpreview">معاينة ${total?('('+total+')'):''}</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="labelclear">تصفير</button>
    </div>
  </div>`;
}

function labelSheetHTML(){
  const shop = DB.setting('shop_name','متجر سند');
  const prods = DB.all('SELECT * FROM products ORDER BY name').filter(pr=>(S.labelQty[pr.id]||0)>0);
  const cards = [];
  prods.forEach(pr=>{
    const n = Number(S.labelQty[pr.id])||0;
    for(let i=0;i<n;i++){
      cards.push(`<div class="lblcard">
        <div class="lbl-shop">${esc(shop)}</div>
        <div class="lbl-name">${esc(pr.name)}</div>
        <div class="lbl-price">${fmt(pr.price)} <span class="lbl-cur">${cur()}</span></div>
        <div class="lbl-bar">${pr.barcode?barcodeSVG(pr.barcode,{width:1.4,height:34,fontSize:10,margin:0}):''}</div>
      </div>`);
    }
  });
  return cards.join('') || `<div class="empty">لم تختر أي صنف</div>`;
}

function showPrint(html){
  const el = document.getElementById('printarea');
  const native = !!(window.SandNative && window.SandNative.printHtml);
  el.innerHTML = `<div class="printwrap">${html}</div>` + (native?'':`<div class="printbar"><button class="btn gold" data-act="closeprint">إغلاق المعاينة</button><span class="muted">معاينة فقط — دعم الطابعة الحرارية يُضاف في التحديث القادم</span></div>`);
  el.classList.add('on');
  document.body.classList.add('printing');
  setTimeout(()=>{
    if(native){ window.SandNative.printHtml(html); closePrint(); }
    else { window.print(); }
  }, 300);
}
function receiptPrintHTML(inv){
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=?',[inv.id]);
  const shop = DB.setting('shop_name','متجر سند');
  const cust = inv.customer_id ? DB.one('SELECT name FROM customers WHERE id=?',[inv.customer_id]) : null;
  return `<div class="rcp">
    <div class="rcp-shop">${esc(shop)}</div>
    <div class="rcp-sub">فاتورة رقم ${inv.number}</div>
    <div class="rcp-line"><span>${dt(inv.created_at)}</span><span>${METHODS[inv.pay_method]||''}</span></div>
    <div class="rcp-sep"></div>
    ${items.map(it=>`<div class="rcp-line"><span>${esc(it.name)}</span><span>${fmt(it.total)}</span></div><div class="rcp-line rcp-q"><span>${it.qty} × ${fmt(it.price)}</span><span></span></div>`).join('')}
    <div class="rcp-sep"></div>
    ${Number(inv.discount)>0?`<div class="rcp-line"><span>الخصم</span><span>${fmt(inv.discount)} ${cur()}</span></div>`:''}
    <div class="rcp-line rcp-tot"><span>الإجمالي</span><span>${fmt(inv.total)} ${cur()}</span></div>
    ${(()=>{ const f = invFx(inv); if(!f) return ''; const ch = invFxChange(inv);
      return `<div class="rcp-line"><span>استلمت ${fmt(f.amount)} ${esc(f.code)}</span><span>${fmt(f.base)} ${cur()}</span></div>
      <div class="rcp-line rcp-q"><span>1 ${esc(f.code)} = ${fmt(f.rate)} ${cur()}</span><span></span></div>` +
      (ch>0?`<div class="rcp-line"><span>الباقي للعميل</span><span>${fmt(ch)} ${esc(f.code)}</span></div>`:''); })()}
    ${Number(inv.due)>0?`<div class="rcp-line"><span>الباقي</span><span>${fmt(inv.due)} ${cur()}</span></div>`:''}
    ${cust?`<div class="rcp-line"><span>العميل</span><span>${esc(cust.name)}</span></div>`:''}
    <div class="rcp-bar">${barcodeSVG('INV'+inv.number,{width:1.3,height:38,fontSize:10,margin:0,displayValue:false})}</div>
    <div class="rcp-thanks">شكراً لتعاملكم معنا</div>
  </div>`;
}
function escposText(inv){
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=?',[inv.id]);
  const shop = DB.setting('shop_name','متجر سند');
  const cust = inv.customer_id ? DB.one('SELECT name FROM customers WHERE id=?',[inv.customer_id]) : null;
  const L = [];
  L.push(shop);
  L.push('فاتورة رقم ' + inv.number);
  L.push('--------------------------------');
  items.forEach(it=>{
    L.push(it.name);
    L.push('  ' + it.qty + ' × ' + fmt(it.price) + '        ' + fmt(it.total));
  });
  L.push('--------------------------------');
  if(Number(inv.tax)>0){ L.push('قبل الضريبة: ' + fmt(round2(Number(inv.total)-Number(inv.tax))) + ' ' + cur()); L.push('الضريبة: ' + fmt(inv.tax) + ' ' + cur()); }
  L.push('الإجمالي: ' + fmt(inv.total) + ' ' + cur());
  { const f = invFx(inv); if(f){ L.push('استلمت: ' + fmt(f.amount) + ' ' + f.code + ' = ' + fmt(f.base) + ' ' + cur()); L.push('سعر ' + f.code + ': ' + fmt(f.rate) + ' ' + cur()); const ch = invFxChange(inv); if(ch>0) L.push('الباقي: ' + fmt(ch) + ' ' + f.code); } }
  if(Number(inv.due)>0) L.push('الباقي: ' + fmt(inv.due) + ' ' + cur());
  L.push((METHODS[inv.pay_method]||'') + (cust ? ' — ' + cust.name : ''));
  L.push('شكراً لتعاملكم معنا');
  return L.join('\n');
}
window.SAND_PRINT_RESULT = function(res){
  if(res==='ok') toast('تم إرسال الفاتورة للطابعة');
  else if(res==='permission') toast('التطبيق يحتاج إذن البلوتوث');
  else if(res==='no-printer') toast('اختر طابعة من المزيد أولاً');
  else toast('الطباعة لم تنجح: ' + res);
};
async function printInvoice(){
  const inv = DB.one('SELECT * FROM invoices WHERE id=?',[S.invoiceId]) || DB.one('SELECT * FROM invoices WHERE id=?',[S.lastInvoice]) || DB.one('SELECT * FROM invoices ORDER BY created_at DESC LIMIT 1');
  if(!inv){ toast('لا توجد فاتورة للطباعة'); return; }
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=?',[inv.id]);
  const cust = inv.customer_id ? DB.one('SELECT name FROM customers WHERE id=?',[inv.customer_id]) : null;
  const arabic = hasArabic(DB.setting('shop_name','')) || items.some(i=>hasArabic(i.name)) || (cust && hasArabic(cust.name)) || hasArabic(DB.setting('printer_name',''));
  if(window.SandNative && window.SandNative.printRaw && arabic){
    const cv = await receiptCanvas(inv);
    if(await sendRaster(cv, 'الفاتورة')) return;
  }
  const addr = DB.setting('printer_address','');
  if(window.SandNative && window.SandNative.printText && addr){
    toast('جارٍ الطباعة على الطابعة');
    window.SandNative.printText(addr, escposText(inv), 'r');
    return;
  }
  showPrint(receiptPrintHTML(inv));
}


/* ---------- raster (bitmap) printing: the only path that is safe for Arabic ---------- */
const AR_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const hasArabic = v => AR_RE.test(String(v==null?'':v));

function ensureFonts(){
  try {
    return Promise.all([
      document.fonts.load('800 22px "Noto Kufi Arabic"'),
      document.fonts.load('700 16px "Noto Kufi Arabic"'),
      document.fonts.load('400 14px "Noto Kufi Arabic"')
    ]);
  } catch(e){ return Promise.resolve(); }
}

function svgImage(svg){
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

function dashed(ctx, y, W, PAD){
  ctx.save();
  ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.setLineDash([3,3]);
  ctx.beginPath(); ctx.moveTo(PAD, y + 6); ctx.lineTo(W - PAD, y + 6); ctx.stroke();
  ctx.restore();
  return y + 14;
}

/* Draws a 58 mm receipt at 384 dots wide. The browser does the Arabic shaping and bidi here,
   so the printer only ever receives a picture and cannot mangle the script. */

/* Canvas does not apply Arabic line direction here: it lays each string out left to right,
   so an Arabic line comes out with its words in reverse order. Every line is therefore laid
   out by hand: tokens are measured and placed from the right edge leftwards, in logical order. */
function rtlTokens(text){ return String(text == null ? '' : text).split(/\s+/).filter(Boolean); }
function rtlWidth(ctx, text){
  const ts = rtlTokens(text); const sp = ctx.measureText(' ').width;
  return ts.reduce((a, t, i) => a + ctx.measureText(t).width + (i ? sp : 0), 0);
}
function drawRTL(ctx, text, xLeft, y){
  const ts = rtlTokens(text); const sp = ctx.measureText(' ').width;
  let x = xLeft + rtlWidth(ctx, text);
  const pa = ctx.textAlign, pd = ctx.direction;
  ctx.textAlign = 'left'; ctx.direction = 'ltr';
  ts.forEach((t, i) => {
    const w = ctx.measureText(t).width;
    ctx.fillText(t, x - w, y);
    x -= w + (i < ts.length - 1 ? sp : 0);
  });
  ctx.textAlign = pa; ctx.direction = pd;
}
function drawRTLRight(ctx, text, xRight, y){ drawRTL(ctx, text, xRight - rtlWidth(ctx, text), y); }
/* a run the app itself isolates left-to-right, such as a date, is drawn as one piece */
function drawLTRCenter(ctx, text, cx, y){
  const pa = ctx.textAlign, pd = ctx.direction;
  ctx.textAlign = 'left'; ctx.direction = 'ltr';
  ctx.fillText(text, cx - ctx.measureText(text).width/2, y);
  ctx.textAlign = pa; ctx.direction = pd;
}
function drawLTRRight(ctx, text, xRight, y){
  const pa = ctx.textAlign, pd = ctx.direction;
  ctx.textAlign = 'left'; ctx.direction = 'ltr';
  ctx.fillText(text, xRight - ctx.measureText(text).width, y);
  ctx.textAlign = pa; ctx.direction = pd;
}
function drawRTLCenter(ctx, text, cx, y){ drawRTL(ctx, text, cx - rtlWidth(ctx, text)/2, y); }
function fitTo(ctx, text, maxW, bold){
  let size = parseInt(String(ctx.font).match(/(\d+)px/)[1], 10);
  while(size > 9 && rtlWidth(ctx, text) > maxW){
    size -= 1;
    ctx.font = (bold ? '800 ' : '400 ') + size + 'px "Noto Kufi Arabic"';
  }
}

async function receiptCanvas(inv){
  await ensureFonts();
  const W = 384, PAD = 12, HALF = Math.floor(W/2) - PAD;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = 1400;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, cv.height);
  ctx.fillStyle = '#000'; ctx.textBaseline = 'top';
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=?', [inv.id]);
  const cust = inv.customer_id ? DB.one('SELECT name FROM customers WHERE id=?', [inv.customer_id]) : null;
  const shop = DB.setting('shop_name', 'متجر سند');
  let y = 10;
  ctx.font = '800 22px "Noto Kufi Arabic"'; fitTo(ctx, shop, W - 2*PAD, true); drawRTLCenter(ctx, shop, W/2, y); y += 36;
  ctx.font = '600 15px "Noto Kufi Arabic"'; drawRTLCenter(ctx, 'فاتورة رقم ' + inv.number, W/2, y); y += 26;
  ctx.font = '400 13px "Noto Kufi Arabic"';
  drawLTRRight(ctx, fmtDateShort(inv.created_at), W - PAD, y);
  drawRTL(ctx, METHODS[inv.pay_method] || '', PAD, y); y += 22;
  y = dashed(ctx, y, W, PAD);
  items.forEach(it => {
    ctx.font = '600 15px "Noto Kufi Arabic"'; fitTo(ctx, it.name, HALF, true); drawRTLRight(ctx, it.name, W - PAD, y);
    ctx.font = '400 13px "Noto Kufi Arabic"'; drawRTL(ctx, fmt(it.total), PAD, y); y += 22;
    ctx.font = '400 12px "Noto Kufi Arabic"'; drawRTLRight(ctx, it.qty + ' × ' + fmt(it.price), W - PAD, y); y += 22;
  });
  y = dashed(ctx, y, W, PAD);
  const row = (label, value, size, bold) => {
    ctx.font = (bold ? '800 ' : '400 ') + size + 'px "Noto Kufi Arabic"';
    fitTo(ctx, label, HALF, bold); drawRTLRight(ctx, label, W - PAD, y);
    ctx.font = (bold ? '800 ' : '400 ') + size + 'px "Noto Kufi Arabic"';
    fitTo(ctx, value, HALF, bold); drawRTL(ctx, value, PAD, y);
    y += Math.round(size * 1.6) + 2;
  };
  if(Number(inv.discount) > 0) row('الخصم', '−' + fmt(inv.discount) + ' ' + cur(), 14, false);
  if(Number(inv.tax) > 0){ row('قبل الضريبة', fmt(round2(Number(inv.total)-Number(inv.tax))) + ' ' + cur(), 14, false); row('الضريبة', fmt(inv.tax) + ' ' + cur(), 14, false); }
  row('الإجمالي', fmt(inv.total) + ' ' + cur(), 18, true);
  { const f = invFx(inv); if(f){ row('استلمت ' + fmt(f.amount) + ' ' + f.code, fmt(f.base) + ' ' + cur(), 14, false); row('سعر ' + f.code, fmt(f.rate) + ' ' + cur(), 13, false); const ch = invFxChange(inv); if(ch>0) row('الباقي', fmt(ch) + ' ' + f.code, 13, false); } }
  if(Number(inv.due) > 0) row('الباقي', fmt(inv.due) + ' ' + cur(), 16, true);
  if(cust) row('العميل', cust.name, 14, false);
  y += 4;
  try {
    const img = await svgImage(barcodeSVG('INV' + inv.number, { width:1.6, height:44, displayValue:false, margin:0 }));
    const bw = Math.min(W - 2*PAD, 320), bh = 56;
    ctx.drawImage(img, (W - bw)/2, y, bw, bh); y += bh + 6;
  } catch(e){ }
  ctx.font = '400 13px "Noto Kufi Arabic"'; drawRTLCenter(ctx, 'شكراً لتعاملكم معنا', W/2, y); y += 26;
  const out = document.createElement('canvas');
  out.width = W; out.height = Math.min(cv.height, Math.ceil(y));
  out.getContext('2d').drawImage(cv, 0, 0);
  return out;
}

/* One label per block, 384 dots wide, ~30 mm tall, barcode included. */
async function labelsCanvas(){
  await ensureFonts();
  const W = 384, PAD = 12;
  const shop = DB.setting('shop_name', 'متجر سند');
  const prods = DB.all('SELECT * FROM products ORDER BY name').filter(pr => (S.labelQty[pr.id]||0) > 0);
  const cards = [];
  prods.forEach(pr => { for(let i=0;i<(S.labelQty[pr.id]||0);i++) cards.push(pr); });
  const H = Math.max(1, cards.length) * 250 + 10;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000'; ctx.textBaseline = 'top';
  let y = 8;
  for(const pr of cards){
    ctx.font = '600 13px "Noto Kufi Arabic"'; drawRTLCenter(ctx, shop, W/2, y); y += 20;
    ctx.font = '800 17px "Noto Kufi Arabic"'; fitTo(ctx, pr.name, W - 2*PAD, true); drawRTLCenter(ctx, pr.name, W/2, y); y += 26;
    ctx.font = '800 22px "Noto Kufi Arabic"'; drawRTLCenter(ctx, fmt(pr.price) + ' ' + cur(), W/2, y); y += 30;
    if(pr.barcode){
      try {
        const img = await svgImage(barcodeSVG(pr.barcode, { width:1.5, height:52, fontSize:11, margin:0 }));
        const bw = Math.min(W - 2*PAD, 330), bh = 62;
        ctx.drawImage(img, (W - bw)/2, y, bw, bh);
      } catch(e){ }
    }
    y += 78;
    ctx.save(); ctx.strokeStyle = '#000'; ctx.setLineDash([2,4]);
    ctx.beginPath(); ctx.moveTo(0, y - 4); ctx.lineTo(W, y - 4); ctx.stroke(); ctx.restore();
  }
  const out = document.createElement('canvas');
  out.width = W; out.height = Math.max(1, y);
  out.getContext('2d').drawImage(cv, 0, 0);
  return out;
}

async function testCanvas(){
  await ensureFonts();
  const W = 384, PAD = 12;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = 300;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, cv.height);
  ctx.fillStyle = '#000'; ctx.textBaseline = 'top';
  let y = 12;
  ctx.font = '800 22px "Noto Kufi Arabic"'; drawRTLCenter(ctx, DB.setting('shop_name','متجر سند'), W/2, y); y += 34;
  ctx.font = '600 16px "Noto Kufi Arabic"'; drawRTLCenter(ctx, 'اختبار الطباعة', W/2, y); y += 28;
  ctx.font = '400 14px "Noto Kufi Arabic"'; drawLTRCenter(ctx, fmtDateShort(new Date().toISOString()), W/2, y); y += 26;
  ctx.font = '400 14px "Noto Kufi Arabic"'; fitTo(ctx, 'أ ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي', W - 2*PAD, false);
  drawRTLCenter(ctx, 'أ ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي', W/2, y); y += 26;
  ctx.font = '400 14px "Noto Kufi Arabic"'; drawRTLCenter(ctx, 'الأرقام ١٢٣٤٥٦٧٨٩٠ و 0123456789', W/2, y); y += 26;
  ctx.font = '400 14px "Noto Kufi Arabic"'; drawRTLCenter(ctx, fmt(1250) + ' ' + cur(), W/2, y); y += 26;
  const out = document.createElement('canvas'); out.width = W; out.height = y + 8;
  out.getContext('2d').drawImage(cv, 0, 0);
  return out;
}

/* Canvas -> ESC/POS: ESC @, then GS v 0 raster of the 1-bit image, then feeds. */
function rasterBytes(canvas){
  const W = canvas.width, H = canvas.height;
  const data = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  const widthBytes = Math.ceil(W / 8);
  const raster = new Uint8Array(widthBytes * H);
  for(let y=0;y<H;y++){
    for(let x=0;x<W;x++){
      const i = (y*W + x) * 4;
      const lum = data[i]*0.299 + data[i+1]*0.587 + data[i+2]*0.114;
      if(lum < 140) raster[y*widthBytes + (x>>3)] |= (0x80 >> (x & 7));
    }
  }
  const head = [0x1B, 0x40];
  const gsv = [0x1D, 0x76, 0x30, 0x00, widthBytes & 0xff, (widthBytes >> 8) & 0xff, H & 0xff, (H >> 8) & 0xff];
  const tail = [0x0A, 0x0A, 0x0A, 0x0A];
  const out = new Uint8Array(head.length + gsv.length + raster.length + tail.length);
  let o = 0;
  out.set(head, o); o += head.length;
  out.set(gsv, o); o += gsv.length;
  out.set(raster, o); o += raster.length;
  out.set(tail, o);
  return out;
}

function toBase64(u8){
  let s = ''; const chunk = 0x8000;
  for(let i=0;i<u8.length;i+=chunk) s += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  return btoa(s);
}

function fmtDateShort(iso){
  const d = new Date(iso), p = n => String(n).padStart(2,'0');
  return p(d.getDate()) + '/' + p(d.getMonth()+1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

async function sendRaster(canvas, what){
  const addr = DB.setting('printer_address','');
  if(!(window.SandNative && window.SandNative.printRaw)){
    toast('الطباعة المباشرة تعمل داخل التطبيق فقط');
    return false;
  }
  if(!addr){ toast('اختر طابعة من المزيد أولاً'); return false; }
  try {
    const bytes = rasterBytes(canvas);
    toast('جارٍ إرسال ' + what + ' للطابعة');
    window.SandNative.printRaw(addr, toBase64(bytes), 'r');
    return true;
  } catch(e){
    toast('تعذّر تجهيز الطباعة: ' + (e && e.message ? e.message : e));
    return false;
  }
}

/* ---------- thermal printer picker ---------- */
function printersHTML(){
  let list = [];
  try { if(window.SandNative && window.SandNative.askBluetooth && !S._btAsked){ S._btAsked = true; window.SandNative.askBluetooth(); } } catch(e) {}
  try { list = JSON.parse((window.SandNative && window.SandNative.printers) ? window.SandNative.printers() : '[]'); } catch(e) { list = []; }
  const saved = DB.setting('printer_address','');
  const rows = list.map(d=>`<div class="row" data-act="pickprinter" data-id="${esc(d.address)}" data-name="${esc(d.name)}">
      <div class="t"><div class="n">${esc(d.name||'طابعة')}</div><div class="s">${esc(d.address)}</div></div>
      <div class="v">${saved===d.address?'<span style="color:var(--green)">مختارة</span>':'اختيار'}</div>
    </div>`).join('');
  return `<div class="scroll">
    <div class="screenhead"><h1>الطابعة الحرارية</h1><button class="btn" data-act="nav" data-nav="more">رجوع</button></div>
    <div class="card"><div class="muted">${window.SandNative && window.SandNative.printers ? 'اختَر طابعة مقترنة بالهاتف عبر البلوتوث. الفاتورة العربية تُطبع كصورة، فتخرج سليمة على أي طابعة.' : (window.SandNative && window.SandNative.printText) ? 'اختَر طابعة مقترنة بالهاتف عبر البلوتوث.' : 'الطباعة المباشرة على الطابعة الحرارية ستُضاف في تحديث قادم — حالياً تظهر معاينة الطباعة.'}</div></div>
    <div class="card" style="padding:2px 14px;margin-top:10px">${rows || `<div class="empty">لا طابعات مقترنة</div>`}</div>
    ${saved?`<button class="btn" style="width:100%;justify-content:center;margin-top:10px" data-act="unpickprinter">إلغاء اختيار الطابعة</button>`:''}
    <button class="btn gold" style="width:100%;justify-content:center;margin-top:10px" data-act="testprint">طباعة تجريبية</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="printers">تحديث القائمة</button>
  </div>`;
}

function closePrint(){
  const el = document.getElementById('printarea');
  if(el){ el.innerHTML=''; el.classList.remove('on'); }
  document.body.classList.remove('printing');
}

/* ---------- customers & credit ---------- */
function customers(){
  return DB.all('SELECT * FROM customers ORDER BY balance DESC, name');
}
function financeHTML(){
  const seg = [['invoices','الفواتير'],['quotes','عروض'],['returns','المرتجعات'],['customers','العملاء'],['credit','الآجل']];
  const btn = S.finSub==='customers' ? `<button class="btn gold" data-act="newcustomer">+ عميل</button>` : '';
  const head = `<div class="screenhead"><h1>المالية</h1>${btn}</div>
    <div class="seg">${seg.map(([k,v])=>`<button class="seg-b ${S.finSub===k?'on':''}" data-act="finsub" data-id="${k}">${v}</button>`).join('')}</div>`;
  if(S.finSub==='customers') return `<div class="scroll">${head}${customersListHTML()}</div>`;
  if(S.finSub==='credit') return `<div class="scroll">${head}${creditHTML()}</div>`;
  if(S.finSub==='returns') return `<div class="scroll">${head}${returnsListHTML()}</div>`;
  if(S.finSub==='quotes') return `<div class="scroll">${head}${quotesListHTML()}</div>`;
  return `<div class="scroll">${head}${invoicesListHTML()}</div>`;
}

function customersListHTML(){
  const list = customers();
  const rows = list.map(c=>`<div class="row" data-act="customer" data-id="${c.id}">
      <div class="t"><div class="n">${esc(c.name)}</div><div class="s">${esc(c.phone||'بدون رقم')}</div></div>
      <div class="v" style="color:${Number(c.balance)>0?'var(--red)':'var(--muted)'}">${Number(c.balance)>0?money(c.balance):'لا عليه شيء'}</div>
    </div>`).join('') || `<div class="empty">لا يوجد عملاء</div>`;
  return `<div class="card" style="padding:2px 14px">${rows}</div>
    <div class="muted" style="margin-top:10px">${list.length} عميل · الأحمر مبلغ على العميل لم يُسدَّد بعد</div>`;
}

function creditHTML(){
  const tot = DB.one(`SELECT COALESCE(SUM(balance),0) t, COUNT(*) n FROM customers WHERE balance>0`);
  const list = DB.all('SELECT * FROM customers WHERE balance>0 ORDER BY balance DESC');
  const rows = list.map(c=>`<div class="row" data-act="customer" data-id="${c.id}">
      <div class="t"><div class="n">${esc(c.name)}</div><div class="s">${esc(c.phone||'')}</div></div>
      <div class="v" style="color:var(--red)">${money(c.balance)}</div>
    </div>`).join('') || `<div class="empty">لا يوجد آجل على أي عميل</div>`;
  return `<div class="stat">
      <div class="card"><div class="k">إجمالي الآجل</div><div class="num">${fmt(tot.t)}<span class="cur">${cur()}</span></div></div>
      <div class="card"><div class="k">عدد العملاء</div><div class="num">${tot.n}</div></div>
    </div>
    <div class="sec-title">المبالغ المستحقة</div>
    <div class="card" style="padding:2px 14px">${rows}</div>`;
}

function customerFormHTML(){
  const c = S.custForm || {};
  const isNew = !c.id;
  return `<div class="scroll">
    <div class="screenhead"><h1>${isNew?'عميل جديد':'تعديل العميل'}</h1><button class="btn" data-act="nav" data-nav="customers">رجوع</button></div>
    <div class="card">
      <div class="field"><label>الاسم</label><input id="cu_name" value="${esc(c.name||'')}" placeholder="اسم العميل"></div>
      <div class="field"><label>الهاتف</label><input id="cu_phone" inputmode="tel" value="${esc(c.phone||'')}" placeholder="01xxxxxxxxx"></div>
      <div class="field"><label>ملاحظة</label><input id="cu_note" value="${esc(c.note||'')}" placeholder="اختياري"></div>
      ${isNew?`<div class="field"><label>رصيد افتتاحي (مبلغ على العميل)</label><input id="cu_balance" type="number" inputmode="decimal" value="0"></div>`:''}
    </div>
    <button class="btn gold" style="width:100%;justify-content:center;margin-top:10px" data-act="savecustomer" data-id="${c.id||''}">حفظ</button>
  </div>`;
}

function saveCustomer(id){
  const name = ($('#cu_name').value||'').trim();
  if(!name){ toast('اكتب اسم العميل'); return; }
  const phone = ($('#cu_phone').value||'').trim();
  const note = ($('#cu_note').value||'').trim();
  if(id){
    DB.run('UPDATE customers SET name=?, phone=?, note=? WHERE id=?',[name,phone,note,id]);
    DB.logChange('customer', id, 'update', { name, phone });
    toast('تم تحديث العميل');
    S.tab='customer'; S.customerId=id;
  } else {
    const nid = DB.uuid();
    const bal = Math.max(0, Number($('#cu_balance').value||0) || 0);
    DB.run('INSERT INTO customers(id,name,phone,balance,note,created_at) VALUES(?,?,?,?,?,?)',[nid,name,phone,bal,note,DB.now()]);
    DB.logChange('customer', nid, 'create', { name, phone, balance:bal });
    toast('تم إضافة العميل');
    S.tab='customer'; S.customerId=nid;
  }
  render();
}

function customerHTML(id){
  const c = DB.one('SELECT * FROM customers WHERE id=?',[id]);
  if(!c) return customersListHTML();
  const invs = DB.all(`SELECT * FROM invoices WHERE customer_id=? AND (due>0 OR pay_method='credit') ORDER BY created_at DESC`, [id]);
  const pays = DB.all('SELECT * FROM customer_payments WHERE customer_id=? ORDER BY created_at DESC', [id]);
  const moves = [
    ...invs.map(i=>({at:i.created_at, kind:'invoice', label:'فاتورة #'+i.number+(Number(i.paid)>0?' (دفع '+fmt(i.paid)+')':''), amount:Number(i.due)||0})),
    ...pays.map(p=>({at:p.created_at, kind:'payment', label:'دفعة'+(p.note?' — '+p.note:''), amount:-Number(p.amount)}))
  ].sort((a,b)=>String(b.at).localeCompare(String(a.at)));
  return `<div class="scroll">
    <div class="screenhead"><h1>${esc(c.name)}</h1><button class="btn" data-act="nav" data-nav="customers">رجوع</button></div>
    <div class="card">
      <div class="row"><div class="t"><div class="n">المستحق على العميل</div><div class="s">${esc(c.phone||'بدون رقم')}</div></div>
        <div class="v" style="font-size:18px;color:${Number(c.balance)>0?'var(--red)':'var(--green)'}">${money(c.balance)}</div></div>
    </div>
    ${(()=>{ const v = nextVisit(c.id); return v ? `<div class="card" style="margin-top:10px"><div class="row"><div class="t"><div class="n">زيارة مخططة</div><div class="s">${esc(String(v.due_at||'').slice(0,10))}${v.note?' · '+esc(v.note):''}</div></div><button class="btn" data-act="donevisit" data-id="${v.id}">تم</button></div></div>` : ''; })()}
    <div style="display:flex;gap:10px;margin-top:10px">
      <button class="btn gold" style="flex:1;justify-content:center" data-act="editcustomer" data-id="${c.id}">تعديل البيانات</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="openpay" data-id="${c.id}">تسجيل دفعة</button>
    </div>
    <button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="newvisitfor" data-id="${c.id}">زيارة جديدة للعميل</button>
    ${S.payCustomer===c.id?`<div class="card" style="margin-top:10px">
      <div class="field"><label>المبلغ المدفوع</label><input id="pay_amt" type="number" inputmode="decimal" placeholder="0"></div>
      <div class="field"><label>ملاحظة</label><input id="pay_note" placeholder="اختياري"></div>
      <button class="btn gold" style="width:100%;justify-content:center" data-act="savepayment" data-id="${c.id}">تأكيد الدفعة</button>
    </div>`:''}
    <div class="sec-title">كشف الحساب</div>
    <div class="card" style="padding:2px 14px">
      ${moves.map(m=>`<div class="row"><div class="t"><div class="n">${esc(m.label)}</div><div class="s">${dt(m.at)}</div></div>
        <div class="v" style="color:${m.amount>0?'var(--red)':'var(--green)'}">${m.amount>0?money(m.amount):money(-m.amount)}</div></div>`).join('') || `<div class="empty">لا حركات على هذا الحساب</div>`}
    </div>
  </div>`;
}

function savePayment(id){
  const amt = Number(($('#pay_amt')||{}).value||0);
  if(!(amt>0)){ toast('اكتب مبلغ صحيح'); return; }
  const note = (($('#pay_note')||{}).value||'').trim();
  const pid = DB.uuid();
  DB.run('INSERT INTO customer_payments(id,customer_id,amount,note,created_at,device) VALUES(?,?,?,?,?,?)',[pid,id,amt,note,DB.now(),DB.deviceId()]);
  cashIn(amt, 'دفعة عميل', note, 'cash');
  DB.run('UPDATE customers SET balance=balance-? WHERE id=?',[amt,id]);
  DB.logChange('customer', id, 'payment', { amount:amt, note });
  S.payCustomer=null;
  toast('تم تسجيل الدفعة');
  render();
}

/* ---------- more ---------- */
function currenciesHTML(){
  const list = currencies();
  return `<div class="scroll">
    <div class="screenhead"><h1>العملات</h1><button class="btn" data-act="nav" data-nav="more">رجوع</button></div>
    <div class="card">
      <div class="field"><label>عملة المتجر الأساسية</label><input id="cur_base" value="${esc(cur())}"></div>
      <div class="muted" style="margin:-4px 2px 8px">كل الأسعار والتقارير والخزنة بالعملة دي. الرمز بيتكتب زي ما هو (ج.م، ر.س، د.إ).</div>
      <button class="btn gold" style="width:100%;justify-content:center" data-act="savecurbase">حفظ العملة الأساسية</button>
    </div>
    <div class="sec-title">عملات تانية للتحصيل</div>
    <div class="card" style="padding:2px 14px">
      ${list.map((c,i)=>`<div class="row"><div class="t"><div class="n">${esc(c.code)} ${esc(c.symbol||'')}</div><div class="s">1 ${esc(c.code)} = ${fmt(c.rate)} ${cur()}</div></div><button class="btn" data-act="delcur" data-id="${i}">حذف</button></div>`).join('') || `<div class="empty">مفيش عملات مضافة</div>`}
    </div>
    <div class="card">
      <div class="field"><label>كود العملة</label><input id="cur_code" placeholder="USD" maxlength="6"></div>
      <div class="field"><label>الرمز</label><input id="cur_sym" placeholder="$" maxlength="6"></div>
      <div class="field"><label>سعرها بالعملة الأساسية</label><input id="cur_rate" type="number" inputmode="decimal" placeholder="48.50"></div>
      <button class="btn gold" style="width:100%;justify-content:center" data-act="addcur">إضافة عملة</button>
    </div>
    <div class="muted" style="margin:0 2px 12px">لما العميل يدفع بعملة تانية، التحصيل بيتحوّل للعملة الأساسية بسعرها، والفاتورة بتحتفظ بالعملة والمبلغ والسعر وقت الدفع.</div>
  </div>`;
}
function saveCurBase(){
  const v = (($('#cur_base')||{}).value || '').trim();
  if(!v){ toast('اكتب رمز العملة'); return; }
  DB.setSetting('currency', v);
  toast('العملة الأساسية بقت ' + v);
  render();
}
function addCurrency(){
  const code = (($('#cur_code')||{}).value || '').trim().toUpperCase();
  const sym = (($('#cur_sym')||{}).value || '').trim();
  const rate = Number((($('#cur_rate')||{}).value) || 0);
  if(!code){ toast('اكتب كود العملة'); return; }
  if(!(rate>0)){ toast('اكتب سعر العملة بالعملة الأساسية'); return; }
  const list = currencies().filter(c=>c.code!==code);
  list.push({ code, symbol: sym || code, rate: round2(rate) });
  saveCurrencies(list);
  toast('اتضافت ' + code);
  render();
}
function delCurrency(i){
  const list = currencies();
  const c = list[Number(i)];
  if(!c) return;
  saveCurrencies(list.filter(x=>x.code!==c.code));
  toast('اتشالت ' + c.code);
  render();
}

/* ---------- supplier price comparison ---------- */
function supplierPrices(){
  const rows = DB.all(`SELECT pi.name nm, COALESCE(p.supplier_id,'') sid, COALESCE(s.name,'بدون مورد') sname,
      MIN(pi.cost) minc, MAX(pi.cost) maxc, MAX(p.created_at) last, SUM(pi.qty) q
    FROM purchase_items pi JOIN purchases p ON p.id=pi.purchase_id LEFT JOIN suppliers s ON s.id=p.supplier_id
    WHERE COALESCE(p.kind,'sale')<>'order' AND COALESCE(pi.cost,0)>0
    GROUP BY pi.name, p.supplier_id ORDER BY pi.name, minc`);
  const byName = {};
  rows.forEach(r=>{ (byName[r.nm] = byName[r.nm] || []).push(r); });
  return Object.keys(byName).map(nm=>({ name: nm, offers: byName[nm] }))
    .sort((a,b)=> (b.offers.length - a.offers.length) || String(a.name).localeCompare(String(b.name)));
}
function supplierPricesHTML(){
  const list = supplierPrices();
  return `<div class="scroll">
    <div class="screenhead"><h1>مقارنة أسعار الموردين</h1><button class="btn" data-act="nav" data-nav="more">رجوع</button></div>
    ${list.length ? list.map(it=>{
      const o = it.offers, b = o[0];
      return `<div class="card" style="margin-bottom:10px">
        <div class="row" style="border-bottom:0"><div class="t"><div class="n">${esc(it.name)}</div><div class="s">${o.length} مورد${o.length>1?' · الأرخص '+esc(b.sname):''}</div></div>
          <div class="v" style="font-size:16px;color:var(--green)">${money(b.minc)}</div></div>
        ${o.map((x,ix)=>`<div class="row"><div class="t"><div class="n">${esc(x.sname)}</div><div class="s">آخر شراء ${dt(x.last)} · ${Number(x.q)||0} وحدة</div></div>
          <div class="v" style="color:${ix===0?'var(--green)':'var(--ink)'}">${money(x.minc)}</div></div>`).join('')}
      </div>`;
    }).join('') : `<div class="card"><div class="empty">مفيش فواتير شراء بعد — سجّل شراء من أكتر من مورد وارجع هنا تقارن</div></div>`}
    <div class="muted" style="margin:0 2px 12px">المقارنة معمولة من فواتير الشراء اللي سجلتها، والأرخص فوق بالأخضر. الأرقام دي أقل سعر شراء من كل مورد.</div>
  </div>`;
}

/* ---------- held carts (more than one customer at a time) ---------- */
function heldCarts(){ return DB.all('SELECT * FROM held_carts ORDER BY created_at DESC'); }
function heldTotal(h){ try { const items = JSON.parse(h.items||'[]'); return round2(items.reduce((s2,i)=> s2 + (Number(i.qty)||0)*(Number(i.price)||0) - (Number(i.disc)||0), 0)); } catch(e){ return 0; } }
function heldCount(h){ try { const items = JSON.parse(h.items||'[]'); return items.reduce((s2,i)=> s2 + (Number(i.qty)||0), 0); } catch(e){ return 0; } }
function holdCart(){
  if(!S.cart.length){ toast('الفاتورة فاضية'); return; }
  const n = heldCarts().length + 1;
  const id = DB.uuid();
  DB.run('INSERT INTO held_carts(id,label,items,disc,created_at,device) VALUES(?,?,?,?,?,?)',
    [id, 'فاتورة معلقة ' + n, JSON.stringify(S.cart), Number(S.disc)||0, DB.now(), DB.deviceId()]);
  DB.logChange('held', id, 'hold', { items: S.cart.length });
  S.cart = []; S.disc = 0;
  toast('الفاتورة اتعلقت — تقدر تبدأ واحدة تانية');
  render();
}
function restoreHeld(id){
  const h = DB.one('SELECT * FROM held_carts WHERE id=?',[id]);
  if(!h) return;
  if(S.cart.length){ toast('عندك فاتورة مفتوحة — علّقها الأول'); return; }
  let items = [];
  try { items = JSON.parse(h.items||'[]'); } catch(e){ items = []; }
  S.cart = items; S.disc = Number(h.disc)||0; S.held = false;
  DB.run('DELETE FROM held_carts WHERE id=?',[id]);
  toast('رجعت الفاتورة المعلقة');
  render();
}
function deleteHeld(id){
  DB.run('DELETE FROM held_carts WHERE id=?',[id]);
  toast('اتشالت الفاتورة المعلقة');
  render();
}
function heldSheetHTML(){
  const list = heldCarts();
  return `<div class="sheet"><h3>الفواتير المعلقة</h3>
    <div style="max-height:52vh;overflow:auto">
      ${list.map(h=>`<div class="row"><div class="t"><div class="n">${esc(h.label||'فاتورة معلقة')}</div><div class="s">${heldCount(h)} وحدة · ${dt(h.created_at)}</div></div>
        <div class="v">${money(heldTotal(h))}</div>
        <button class="btn gold" style="margin-inline-start:8px" data-act="restoreheld" data-id="${h.id}">استرجاع</button>
        <button class="btn" style="margin-inline-start:6px;color:var(--red)" data-act="delheld" data-id="${h.id}">حذف</button></div>`).join('') || `<div class="empty">مفيش فواتير معلقة</div>`}
    </div>
    <div class="muted" style="margin:8px 2px">لو عندك أكتر من عميل، علّق فاتورة الأول وابدأ واحدة تانية، وارجع لأي واحدة وقت ما تحب.</div>
    <button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="closesheet">رجوع</button></div>`;
}

/* ---------- customer visits ---------- */
function visitList(kind){
  if(kind==='done') return DB.all(`SELECT v.*, c.name cname FROM visits v LEFT JOIN customers c ON c.id=v.customer_id WHERE v.status='done' ORDER BY v.done_at DESC LIMIT 12`);
  return DB.all(`SELECT v.*, c.name cname, c.phone cphone FROM visits v LEFT JOIN customers c ON c.id=v.customer_id WHERE v.status='planned' ORDER BY v.due_at`);
}
function visitsToday(){ return DB.one("SELECT COUNT(*) n FROM visits WHERE status='planned' AND date(due_at)=date('now','localtime')").n; }
function visitsLate(){ return DB.one("SELECT COUNT(*) n FROM visits WHERE status='planned' AND date(due_at)<date('now','localtime')").n; }
function visitsDone(n){ return DB.one(`SELECT COUNT(*) n FROM visits WHERE status='done' AND date(done_at) >= date('now','localtime','-${n-1} days')`).n; }
function nextVisit(customerId){
  return DB.one("SELECT * FROM visits WHERE status='planned' AND customer_id=? ORDER BY due_at LIMIT 1",[customerId]);
}
function visitsHTML(){
  const plan = visitList('plan'), done = visitList('done');
  const today = new Date(); const iso = today.toISOString().slice(0,10);
  const row = v => {
    const late = String(v.due_at||'').slice(0,10) < iso;
    return `<div class="row"><div class="t"><div class="n">${esc(v.cname||'بدون عميل')}</div>
      <div class="s">${esc(String(v.due_at||'').slice(0,10))}${late?' · متأخرة':''}${v.note?' · '+esc(v.note):''}</div></div>
      <button class="btn" data-act="donevisit" data-id="${v.id}">تم</button>
      <button class="btn" style="margin-inline-start:6px;color:var(--red)" data-act="delvisit" data-id="${v.id}">حذف</button></div>`;
  };
  return `<div class="scroll">
    <div class="screenhead"><h1>زيارات العملاء</h1><button class="btn gold" data-act="newvisit">+ زيارة</button></div>
    <div class="stat">
      <div class="card"><div class="k">زيارات النهاردة</div><div class="num">${visitsToday()}</div></div>
      <div class="card"><div class="k">متأخرة</div><div class="num" style="color:${visitsLate()?'var(--red)':'var(--ink)'}">${visitsLate()}</div></div>
      <div class="card"><div class="k">تمّت في ٣٠ يوم</div><div class="num" style="color:var(--green)">${visitsDone(30)}</div></div>
    </div>
    <div class="sec-title">زيارات مخططة</div>
    <div class="card" style="padding:2px 14px">${plan.map(row).join('') || `<div class="empty">مفيش زيارات مخططة — اعمل واحدة بزر + زيارة</div>`}</div>
    <div class="sec-title">آخر الزيارات اللي تمت</div>
    <div class="card" style="padding:2px 14px">${done.map(v=>`<div class="row"><div class="t"><div class="n">${esc(v.cname||'بدون عميل')}</div><div class="s">${esc(String(v.done_at||'').slice(0,10))}${v.outcome?' · '+esc(v.outcome):''}</div></div><div class="v" style="color:var(--green)">تمت</div></div>`).join('') || `<div class="empty">مفيش زيارات تمت بعد</div>`}</div>
    <div class="muted" style="margin:0 2px 12px">الزيارة بتتسجل على العميل، وبتفضل مخططة لحد ما تضغط «تم». التذكير بيظهر في المزيد وعداد النهاردة هنا.</div>
  </div>`;
}
function visitFormHTML(){
  const f = S.visitForm || {};
  const custs = DB.all('SELECT id,name FROM customers ORDER BY name');
  const today = new Date(); const iso = new Date(today.getTime() - today.getTimezoneOffset()*60000).toISOString().slice(0,10);
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="visits">رجوع</button><h1>زيارة جديدة</h1></div>
    <div class="card">
      <div class="field"><label>العميل</label><select id="v_cust">${custs.map(c=>`<option value="${c.id}" ${f.customer_id===c.id?'selected':''}>${esc(c.name)}</option>`).join('') || '<option value="">مفيش عملاء — ضيف عميل الأول</option>'}</select></div>
      <div class="field"><label>تاريخ الزيارة</label><input id="v_due" type="date" value="${esc(f.due_at||iso)}"></div>
      <div class="field"><label>ملاحظة (اختياري)</label><input id="v_note" value="${esc(f.note||'')}" placeholder="مثال: تحصيل حساب أو عرض أصناف جديدة"></div>
    </div>
    <button class="paybtn" data-act="savevisit">حفظ الزيارة</button>
  </div>`;
}
function saveVisit(){
  const cid = (($('#v_cust')||{}).value || '');
  const due = (($('#v_due')||{}).value || '').trim();
  const note = (($('#v_note')||{}).value || '').trim();
  if(!cid){ toast('ضيف عميل الأول'); return; }
  if(!due){ toast('اختار تاريخ الزيارة'); return; }
  const id = DB.uuid();
  DB.run("INSERT INTO visits(id,customer_id,due_at,note,status,created_at,device) VALUES(?,?,?,?, 'planned', ?, ?)",[id, cid, due, note, DB.now(), DB.deviceId()]);
  DB.logChange('visit', id, 'create', { customer: cid, due });
  S.visitForm = null; S.tab = 'visits';
  toast('اتسجلت الزيارة');
  render();
}
function doneVisit(id){
  const v = DB.one('SELECT * FROM visits WHERE id=?',[id]); if(!v) return;
  DB.run("UPDATE visits SET status='done', done_at=? WHERE id=?",[DB.now(), id]);
  DB.logChange('visit', id, 'done', { customer: v.customer_id });
  toast('الزيارة اتسجلت تمت');
  render();
}
function delVisit(id){
  DB.run('DELETE FROM visits WHERE id=?',[id]);
  toast('اتشالت الزيارة');
  render();
}

function moreHTML(){
  const plan = Plan.plan();
  return `<div class="scroll">
    <div class="screenhead"><h1>المزيد</h1></div>
    <div class="card">
      <div class="row"><div class="t"><div class="n">سند — المخزون ونقطة البيع</div><div class="s">نسخة ${(window.SandNative&&window.SandNative.version)?window.SandNative.version():APP_VERSION}</div></div><button class="btn" data-act="checkupdate">تحديث</button></div>
      <div class="row" data-act="plans"><div class="t"><div class="n">الخطة</div><div class="s">${esc(plan.name)} — كل الميزات مفتوحة</div></div><div class="v" style="color:var(--green)">مجاناً</div></div>
      <div class="row"><div class="t"><div class="n">البيانات</div><div class="s">محفوظة على الجهاز، تعمل بدون إنترنت</div></div></div>
      <div class="row" data-act="nav" data-nav="report"><div class="t"><div class="n">تنبيهات المخزون</div><div class="s">${lowStockCount()?lowStockCount()+' صنف تحت حد التنبيه':'كل الأصناف فوق حد التنبيه'}</div></div><div class="v" style="color:${lowStockCount()?'var(--red)':'var(--green)'}">${lowStockCount()?'تنبيه':'سليم'}</div></div>
      ${hideProfit()?'':`<div class="row" data-act="nav" data-nav="expenses"><div class="t"><div class="n">المصروفات</div><div class="s">إيجار، كهرباء، مرتبات — تُخصم من الربح</div></div><div class="v">فتح</div></div>
      <div class="row" data-act="nav" data-nav="incomes"><div class="t"><div class="n">إيرادات أخرى</div><div class="s">توصيل وخدمات — تزيد صافي الربح</div></div><div class="v">فتح</div></div>`}
      <div class="row" data-act="nav" data-nav="stocktake"><div class="t"><div class="n">الجرد الفعلي</div><div class="s">عدّ الأصناف وسجّل الفرق كتسوية</div></div><div class="v">فتح</div></div>
      <div class="row" data-act="nav" data-nav="warehouses"><div class="t"><div class="n">المخازن</div><div class="s">مخازن متعددة وتحويل بينها</div></div><div class="v">${warehouses().length}</div></div>
      <div class="row" data-act="nav" data-nav="accounts"><div class="t"><div class="n">الصندوق والحسابات</div><div class="s">خزائن وحسابات بنكية وتحويل بينها</div></div><div class="v">${money(accountsTotal())}</div></div>
      <div class="row" data-act="nav" data-nav="supplierprices"><div class="t"><div class="n">مقارنة أسعار الموردين</div><div class="s">${supplierPrices().length?supplierPrices().length+' صنف اتشرى من موردين':'لسه مفيش مشتريات'}</div></div><div class="v">فتح</div></div>
      <div class="row" data-act="nav" data-nav="visits"><div class="t"><div class="n">زيارات العملاء</div><div class="s">${visitsToday()?visitsToday()+' زيارة النهاردة':'مفيش زيارات النهاردة'}${visitsLate()?' · '+visitsLate()+' متأخرة':''}</div></div><div class="v" style="color:${visitsLate()?'var(--red)':'var(--muted)'}">${visitList('plan').length} مخططة</div></div>
      <div class="row" data-act="nav" data-nav="currencies"><div class="t"><div class="n">العملات</div><div class="s">${currencies().length?cur()+ ' + '+currencies().map(c=>c.code).join(', '):'عملة واحدة — '+cur()}</div></div><div class="v">${currencies().length} إضافية</div></div>
      <div class="row" data-act="taxset"><div class="t"><div class="n">الضريبة</div><div class="s">${taxRate()>0?'ضريبة '+taxRate()+'% على كل فاتورة':'مفيش ضريبة'}</div></div><div class="v">${taxRate()>0?taxRate()+'%':'تغيير'}</div></div>
      <div class="row" data-act="printers"><div class="t"><div class="n">الطابعة الحرارية</div><div class="s">${esc(DB.setting('printer_address','') ? (DB.setting('printer_name','')||'طابعة مختارة') : 'لم يتم اختيار طابعة')}</div></div><div class="v">تغيير</div></div>
    </div>
    <div class="sec-title">قفل التطبيق</div>
    <div class="card">
      ${pinSet()?`<div class="row"><div class="t"><div class="n">${isOwner()?'وضع المالك':'وضع الموظف'}</div><div class="s">${isOwner()?'الأرباح والمصروفات ظاهرة':'الأرباح مخفية — الرمز يفتحها للمالك'}</div></div><div class="v" style="color:${isOwner()?'var(--green)':'var(--muted)'}">${isOwner()?'مفتوح':'مقفول'}</div></div>
      ${isOwner()?`<button class="btn" style="width:100%;justify-content:center;margin:8px 0" data-act="locknow">قفل الآن</button>
      <div style="display:flex;gap:10px"><button class="btn" style="flex:1;justify-content:center" data-act="changepin">تغيير الرمز</button><button class="btn" style="flex:1;justify-content:center;color:var(--red)" data-act="offpin">إلغاء القفل</button></div>`
      :`<button class="btn gold" style="width:100%;justify-content:center;margin:8px 0" data-act="unlockpin">دخول المالك</button>`}`
      :`<div class="row"><div class="t"><div class="n">رمز المالك</div><div class="s">٤ أرقام — يخفي الأرباح والمصروفات عن الموظفين</div></div></div>
      <button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="setpin">تعيين رمز</button>`}
    </div>

    <div class="sec-title">نسخة احتياطية</div>
    <div style="display:flex;gap:10px">
      <button class="btn" style="flex:1;justify-content:center" data-act="backup">تنزيل نسخة</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="restore">استعادة</button>
    </div>
    <div class="sec-title">الشاشات القادمة</div>
    <div class="card"><div class="muted">الذكاء الاصطناعي، تطبيق الأدمن، الخطط والاشتراك.</div></div>
  </div>`;
}

/* ---------- render ---------- */
const SCREENS = { sale:saleHTML, products:inventoryHTML, inventory:inventoryHTML, productform:productFormHTML, purchaseform:purchaseFormHTML, purchase:()=>purchaseHTML(S.purchaseId), supplierform:supplierFormHTML, invoices:financeHTML, finance:financeHTML, customers:financeHTML, credit:financeHTML, labels:labelsHTML, plans:plansHTML, printers:printersHTML, customerform:customerFormHTML, customer:()=>customerHTML(S.customerId), invoice:()=>invoiceHTML(S.invoiceId), returnform:returnHTML, invoiceedit:invoiceEditHTML, expenses:expensesHTML, expenseform:expenseFormHTML, report:reportHTML, more:moreHTML, receipt:receiptHTML, accounts:accountsHTML, account:()=>accountHTML(S.accId), warehouses:warehousesHTML, warehouse:()=>warehouseHTML(S.whId), stocktake:stocktakeHTML, incomes:incomesHTML, incomeform:incomeFormHTML, quote:()=>quoteHTML(S.quoteId), purchaseorder:()=>purchaseOrderHTML(S.poId), currencies:currenciesHTML, visits:visitsHTML, visitform:visitFormHTML, supplierprices:supplierPricesHTML };
function render(){
  if(hideProfit() && ['expenses','expenseform','incomes','incomeform'].includes(S.tab)){ S.tab='more'; toast('الإيرادات والمصروفات للمالك فقط'); }
  const tab = S.tab;
  document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('on', b.dataset.nav===tab || (tab==='receipt'&&b.dataset.nav==='sale') || (tab==='productform'&&b.dataset.nav==='products') || (tab==='invoice'&&b.dataset.nav==='invoices') || (['customers','credit','customerform','customer'].includes(tab)&&b.dataset.nav==='invoices')));
  $('#view').innerHTML = (SCREENS[tab]||saleHTML)();
  const pillName = $('#storeName'); if(pillName){ const aw = activeWarehouse(); pillName.textContent = aw ? aw.name : DB.setting('store_name','المخزن الرئيسي'); }
  const badge = $('#cartBadge'); const c = cartCount();
  badge.hidden = c===0; badge.textContent = c;
  renderSheet();
}

document.addEventListener('input', e=>{
  try{
    if(!S.editInv) return;
    const q=e.target.dataset.eiq, pr=e.target.dataset.eip;
    if(q!==undefined) S.editInv.qty[q]=Number(e.target.value)||0;
    if(pr!==undefined) S.editInv.price[pr]=Number(e.target.value)||0;
    const el=document.getElementById('editTotal');
    if(el) el.innerHTML=money(editNewTotal());
    const pd=document.getElementById('editPaid');
    if(pd){ const inv=DB.one('SELECT paid FROM invoices WHERE id=?',[S.editInv.invoiceId]);
      pd.textContent='المدفوع '+fmt(Math.min(Number(inv&&inv.paid||0), editNewTotal()))+' '+cur(); }
  }catch(err){ jsError('input: '+err.message); }
});
document.addEventListener('click', e=>{
  const b = e.target.closest('[data-act],[data-nav]'); if(!b) return;
  if(b.dataset.nav){ S.acc=null; S.wh=null; S.tab = b.dataset.nav; S.q=''; if(S.tab!=='productform') S.form=null; if(S.tab==='inventory') S.tab='products'; if(S.tab==='invoices') S.tab='finance'; if(S.tab==='finance') S.finSub='invoices'; render(); return; }
  const act = b.dataset.act, id = b.dataset.id;
  switch(act){
    case 'cat': S.cat=id; render(); break;
    case 'add': addToCart(id); break;
    case 'inc': changeQty(id, 1); break;
    case 'dec': changeQty(id, -1); break;
    case 'pay': openPay(); break;
    case 'method': S.method=id; S.payCur=''; S.payRecv=''; renderSheet(); break;
    case 'paycur': S.payCur = id||''; S.payRecv=''; renderSheet(); break;
    case 'newvisit': S.visitForm=null; S.tab='visitform'; render(); break;
    case 'newvisitfor': S.visitForm={customer_id:id}; S.tab='visitform'; render(); break;
    case 'savevisit': saveVisit(); break;
    case 'donevisit': doneVisit(id); break;
    case 'delvisit': delVisit(id); break;
    case 'savecurbase': saveCurBase(); break;
    case 'addcur': addCurrency(); break;
    case 'delcur': delCurrency(id); break;
    case 'confirmpay': doPay(); break;
    case 'closesheet': S.payOpen=false; S.edit=null; S.acc=null; S.wh=null; S.tax=false; S.held=false; stopScan(); renderSheet(); break;
    case 'taxset': S.tax=true; renderSheet(); break;
    case 'savetax': { const v=Number(($('#tx_rate')||{}).value)||0; DB.setSetting('tax_rate', Math.max(0,Math.min(100,v))); S.tax=false; renderSheet(); toast('تم حفظ نسبة الضريبة'); render(); break; }
    case 'account': S.accId=id; S.tab='account'; render(); break;
    case 'newacc': openAccSheet('new'); break;
    case 'accdep': openAccSheet('deposit', id); break;
    case 'accwd': openAccSheet('withdraw', id); break;
    case 'acctx': openAccSheet('transfer', id); break;
    case 'saveacc': saveAccount(); break;
    case 'accmove': saveAccMove(); break;
    case 'acctransfer': saveAccTransfer(); break;
    case 'store': openWhSheet('pick'); break;
    case 'setwh': DB.setSetting('active_warehouse', id); S.wh=null; toast('المخزن النشط اتغير'); render(); break;
    case 'newwh': openWhSheet('new'); break;
    case 'savewh': saveWarehouse(); break;
    case 'whtransfer': openWhSheet('transfer', id); break;
    case 'savewhtransfer': saveWarehouseTransfer(); break;
    case 'warehouse': S.whId=id; S.tab='warehouse'; render(); break;
    case 'savestocktake': saveStocktake(); break;
    case 'newincome': S.incForm=null; S.tab='incomeform'; render(); break;
    case 'saveincome': saveIncome(); break;
    case 'delincome': { DB.run('DELETE FROM incomes WHERE id=?',[id]); toast('حُذف الإيراد'); render(); break; }
    case 'shareinvoice': shareInvoice(id); break;
    case 'savequote': saveQuote(); break;
    case 'quote': S.quoteId=id; S.tab='quote'; render(); break;
    case 'usequote': useQuote(id); break;
    case 'sharequote': shareQuote(id); break;
    case 'delquote': { DB.run("DELETE FROM invoice_items WHERE invoice_id=?",[id]); DB.run("DELETE FROM invoices WHERE id=? AND kind='quote'",[id]); toast('اتحذف العرض'); S.tab='finance'; S.finSub='quotes'; render(); break; }
    case 'pin': pinPress(id); break;
    case 'pindel': pinDel(); break;
    case 'pincancel': pinCancel(); break;
    case 'setpin': openPin('set','new'); break;
    case 'unlockpin': openPin('unlock','check'); break;
    case 'changepin': openPin('change','old'); break;
    case 'offpin': openPin('off','old'); break;
    case 'locknow': S.owner=false; S.tab='more'; toast('اتقفل — الأرباح مخفية'); render(); break;
    case 'openreturn': openReturn(id); break;
    case 'newexpense': S.expForm=null; S.tab='expenseform'; render(); break;
    case 'saveexpense': saveExpense(); break;
    case 'delexpense': { DB.run('DELETE FROM expenses WHERE id=?',[id]); toast('حُذف المصروف'); render(); break; }
    case 'openinvoice': S.invoiceId=id; S.tab='invoice'; render(); break;
    case 'retinc': { const l=retLines().find(x=>x.name===id); if(!l) break; const q=(Number(S.ret.qty[id])||0); if(q < l.max){ S.ret.qty[id]=q+1; } render(); break; }
    case 'retdec': { const q=(Number(S.ret.qty[id])||0); if(q>0){ S.ret.qty[id]=q-1; } render(); break; }
    case 'retmethod': S.ret.method=id; render(); break;
    case 'savereturn': doReturn(); break;
    case 'editinvoice': openEditInvoice(id); break;
    case 'saveinvoiceedit': saveInvoiceEdit(); break;
    case 'askcancel': S.edit={kind:'cancel', invId:id}; renderSheet(); break;
    case 'docancel': cancelInvoice(id); S.edit=null; renderSheet(); break;
    case 'editline': S.edit={kind:'line', ix:Number(id)}; renderSheet(); break;
    case 'addsvc': S.edit={kind:'svc'}; renderSheet(); break;
    case 'editinv': S.edit={kind:'inv'}; renderSheet(); break;
    case 'saveline': {
      const i = S.cart[Number(id)]; if(!i) break;
      const q = Number(($('#ed_qty')||{}).value), pr = Number(($('#ed_price')||{}).value), dc = Number(($('#ed_disc')||{}).value);
      if(q>0) i.qty = q;
      if(pr>=0) i.price = pr;
      i.disc = Math.max(0, Math.min(round2(q*i.price), Number(dc)||0));
      S.edit = null; render();
      break; }
    case 'delline': S.cart.splice(Number(id),1); S.edit=null; render(); break;
    case 'savesvc': {
      const nm = (($('#sv_name')||{}).value||'').trim() || 'خدمة';
      const pv = Number(($('#sv_price')||{}).value) || 0;
      S.cart.push({ product_id:'', name:nm, unit:'', price:pv, cost:0, qty:1, disc:0, is_service:1 });
      S.edit = null; render();
      break; }
    case 'saveinv': {
      const v = Number(($('#iv_disc')||{}).value) || 0;
      S.disc = Math.max(0, Math.min(cartSub(), round2(v)));
      S.edit = null; render();
      break; }
    case 'newsale': S.tab='sale'; S.q=''; render(); break;
    case 'hold': holdCart(); break;
    case 'openheld': S.held=true; renderSheet(); break;
    case 'restoreheld': restoreHeld(id); break;
    case 'delheld': deleteHeld(id); break;
    case 'voice': toast('البيع بالصوت يأتي في الخطوة التالية'); break;
    case 'scan': S.scan=true; renderSheet(); break;
    case 'print': printInvoice(); break;
    case 'closeprint': closePrint(); break;
    case 'invsub': S.invSub=id; S.q=''; render(); break;
    case 'newpurchase': S.pform={ supplier_id:'', paid:true, lines:[] }; S.tab='purchaseform'; render(); break;
    case 'addline': addPurchaseLine(); break;
    case 'removeline': S.pform.lines.splice(Number(id),1); render(); break;
    case 'savepurchase': savePurchase(); break;
    case 'savepo': savePurchaseOrder(); break;
    case 'purchaseorder': S.poId=id; S.tab='purchaseorder'; render(); break;
    case 'usepo': usePurchaseOrder(id); break;
    case 'delpo': { DB.run('DELETE FROM purchase_items WHERE purchase_id=?',[id]); DB.run("DELETE FROM purchases WHERE id=? AND kind='order'",[id]); toast('اتحذف الأمر'); S.tab='inventory'; S.invSub='orders'; render(); break; }
    case 'purchase': S.purchaseId=id; S.tab='purchase'; render(); break;
    case 'newsupplier': S.sform={}; S.tab='supplierform'; render(); break;
    case 'editsupplier': S.sform = DB.one('SELECT * FROM suppliers WHERE id=?',[id]); S.tab='supplierform'; render(); break;
    case 'savesupplier': saveSupplier(id||''); break;
    case 'newproduct': S.form={}; S.tab='productform'; render(); break;
    case 'editproduct': S.form = DB.one('SELECT * FROM products WHERE id=?',[id]); S.tab='productform'; render(); break;
    case 'saveproduct': saveProduct(id||''); break;
    case 'invoice': S.invoiceId=id; S.tab='invoice'; render(); break;
    case 'repperiod': S.rep=id; render(); break;
    case 'labels': S.tab='labels'; render(); break;
    case 'plans': S.tab='plans'; render(); break;
    case 'paymob-off': toast('Paymob غير مفعّل بعد — يحتاج حساب تاجر وموافقة على الشروط'); break;
    case 'printers': S.tab='printers'; render(); break;
    case 'pickprinter': DB.setSetting('printer_address', id); DB.setSetting('printer_name', b.dataset.name||''); toast('تم اختيار الطابعة'); render(); break;
    case 'unpickprinter': DB.setSetting('printer_address',''); DB.setSetting('printer_name',''); render(); break;
    case 'testprint': {
      const addr2 = DB.setting('printer_address','');
      if(window.SandNative && window.SandNative.printRaw && addr2){
        testCanvas().then(cv => sendRaster(cv, 'الاختبار'));
        break;
      }
      if(window.SandNative && window.SandNative.printText && addr2){
        window.SandNative.printText(addr2, DB.setting('shop_name','متجر سند') + '\nاختبار الطباعة\n' + new Date().toLocaleString('ar-EG'), 'r');
      } else { showPrint('<div class="rcp"><div class="rcp-shop">'+esc(DB.setting('shop_name','متجر سند'))+'</div><div class="rcp-sub">اختبار الطباعة</div></div>'); }
      break; }
    case 'lblplus': S.labelQty[id]=(S.labelQty[id]||0)+1; render(); break;
    case 'lblminus': S.labelQty[id]=Math.max(0,(S.labelQty[id]||0)-1); render(); break;
    case 'labelclear': S.labelQty={}; render(); break;
    case 'labelpreview': {
      const a3 = DB.setting('printer_address','');
      if(window.SandNative && window.SandNative.printRaw && a3 && Object.values(S.labelQty).some(v=>v>0)){
        labelsCanvas().then(cv => sendRaster(cv, 'الملصقات'));
        break;
      }
      if(window.SandNative && window.SandNative.printText && a3){
        const prods2 = DB.all('SELECT * FROM products ORDER BY name').filter(pr2=>(S.labelQty[pr2.id]||0)>0);
        const lines=[]; prods2.forEach(pr2=>{ for(let i=0;i<(S.labelQty[pr2.id]||0);i++){ lines.push(pr2.name); lines.push(fmt(pr2.price)+' '+cur()); lines.push(pr2.barcode||''); lines.push(' '); } });
        window.SandNative.printText(a3, lines.join('\n'), 'r');
      } else showPrint(labelSheetHTML());
      break; }
    case 'genbarcode': {
      const v = newBarcode(); const inp=document.getElementById('f_barcode'); if(inp) inp.value=v;
      const prev=document.getElementById('f_bcprev'); if(prev) prev.innerHTML=barcodeSVG(v,{height:46});
      break; }
    case 'finsub': S.finSub=id; S.tab = id==='invoices'?'finance':(id==='customers'?'customers':'credit'); render(); break;
    case 'newcustomer': S.custForm={}; S.tab='customerform'; render(); break;
    case 'editcustomer': S.custForm = DB.one('SELECT * FROM customers WHERE id=?',[id]); S.tab='customerform'; render(); break;
    case 'savecustomer': saveCustomer(id||''); break;
    case 'customer': S.customerId=id; S.payCustomer=null; S.tab='customer'; render(); break;
    case 'openpay': S.payCustomer=id; render(); break;
    case 'savepayment': savePayment(id); break;
    case 'backup': downloadBackup(); break;
    case 'restore': pickRestore(); break;
    case 'do-update':
      if(window.SandNative && window.SandNative.install) window.SandNative.install(S.update.url);
      else window.open(S.update.url, '_blank');
      break;
    case 'checkupdate':
      if(window.SandNative && window.SandNative.checkNow) { window.SandNative.checkNow(); toast('جارٍ التحقق من التحديثات'); }
      else toast('التحقق من التحديثات يعمل داخل التطبيق');
      break;
  }
});
document.addEventListener('change', e=>{
  if(e.target.id==='cr_customer'){ S.creditId = e.target.value; renderSheet(); }
  if(e.target.id==='pf_product'){ const p=DB.one('SELECT * FROM products WHERE id=?',[e.target.value]); if(p){ const c=document.getElementById('pf_cost'); if(c) c.value=p.cost; } }
});
document.addEventListener('input', e=>{
  if(e.target.id==='cr_paid'){ S.payNow = e.target.value; }
  if(e.target.id==='pc_recv'){ S.payRecv = e.target.value; const fx=$('#fxPreview'); if(fx) fx.innerHTML = fxPreviewHTML(); }
  if(e.target.id==='f_barcode'){ const prev=document.getElementById('f_bcprev'); if(prev) prev.innerHTML = e.target.value ? barcodeSVG(e.target.value,{height:46}) : ''; }
  if(e.target.id==='q'){ S.q = e.target.value; const g=$('#grid'); if(g) g.innerHTML = gridHTML(); }
  if(e.target.id==='pq'){ S.q = e.target.value; render(); const el=document.getElementById('pq'); if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length);} }
});

function downloadBackup(){
  const bytes = DB.exportBytes();
  const blob = new Blob([bytes], {type:'application/x-sqlite3'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'sand-pos-'+new Date().toISOString().slice(0,10)+'.sqlite'; a.click();
  toast('تم تنزيل نسخة من قاعدة البيانات');
}
function pickRestore(){
  const inp = document.createElement('input'); inp.type='file'; inp.accept='.sqlite,.db,application/x-sqlite3';
  inp.onchange = async () => { const f = inp.files[0]; if(!f) return; const buf = await f.arrayBuffer(); await DB.importBytes(buf); toast('تمت الاستعادة'); render(); };
  inp.click();
}


/* ---------- low stock alerts ---------- */
function lowStockCount(){
  const r = DB.one('SELECT COUNT(*) c FROM products WHERE stock <= min_stock');
  return r ? Number(r.c) : 0;
}
function maybeNotifyLowStock(){
  const n = lowStockCount();
  if(!n) return;
  const today = new Date().toISOString().slice(0,10);
  if(DB.setting('last_stock_alert','') === today) return;
  DB.setSetting('last_stock_alert', today);
  const names = DB.all('SELECT name, stock FROM products WHERE stock <= min_stock ORDER BY stock LIMIT 4').map(p2=>p2.name).join('، ');
  const title = n===1 ? 'صنف واحد يحتاج طلب' : n+' أصناف تحتاج طلب';
  const body = names + (n>4 ? ' وغيرها' : '');
  if(window.SandNative && window.SandNative.notify){ window.SandNative.notify(title, body); }
  else toast(title);
}

/* ---------- update banner (filled by the Android shell) ---------- */
window.SAND_UPDATE = function(info){
  if(!info || !info.url) return;
  S.update = info; renderBanner();
};
function renderBanner(){
  let el = document.getElementById('updbar');
  if(!S.update){ if(el) el.remove(); return; }
  if(!el){ el = document.createElement('div'); el.id='updbar'; el.className='updbar'; document.querySelector('.app').insertBefore(el, document.querySelector('.nav')); }
  el.innerHTML = `<div class="u-txt"><b>نسخة جديدة ${esc(S.update.version||'')}</b><span>متاحة الآن — حدّث لتصل لك آخر الإصلاحات</span></div>
    <button class="u-btn" data-act="do-update">تحديث</button>`;
}

/* ---------- boot ---------- */
(async function boot(){
  try {
  await DB.init();
  $('#shopName').textContent = DB.setting('shop_name','متجر سند');
  $('#storeName').textContent = DB.setting('store_name','المخزن الرئيسي');
  const hash = (location.hash||'').replace('#','');
  if(SCREENS[hash]) S.tab = hash;
  setTimeout(()=>{ try{ maybeNotifyLowStock(); }catch(e){} }, 1200);
  const demo = new URLSearchParams(location.search).get('demo');
  render();
  if(demo==='pay' || demo==='receipt' || demo==='cart'){
    const ps = products().slice(0,3);
    ps.forEach(p=>S.cart.push({ product_id:p.id, name:p.name, unit:p.unit, price:Number(p.price), cost:Number(p.cost), qty: p.name.includes('عسل')?1:2 }));
    if(demo==='pay'){ openPay(); render(); }
    else if(demo==='cart'){ render(); }
    else { doPay(); }
  }
  } catch(e){ sandFatal('بدء التشغيل: ' + (e && e.message ? e.message : e)); throw e; }
})();
