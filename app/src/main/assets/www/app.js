/* SAND POS — first working version.
   Screens: sale, products (+form), invoices (+detail), one report, more.
   All data local (SQLite in IndexedDB). Features gated through Plan.on(flag). */

const S = { tab:'sale', cart:[], cat:'all', q:'', form:null, invoiceId:null, lastInvoice:null, payOpen:false, method:'cash' };
const $ = s => document.querySelector(s);
const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => (Math.round((Number(n)||0)*100)/100).toFixed(2);
const money = n => `<span class="amt">${fmt(n)}</span><span class="cur">ج.م</span>`;
const cur = () => DB.setting('currency','ج.م');
const dt = iso => { const d=new Date(iso); const p=n=>String(n).padStart(2,'0'); return `${p(d.getDate())}/${p(d.getMonth()+1)} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const METHODS = { cash:'نقدي', card:'بطاقة', wallet:'محفظة', bank:'بنك' };
const ICON_BOX = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5 12 3l9 4.5v9L12 21 3 16.5v-9Z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>`;
const ICON_SEARCH = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
const ICON_MIC = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
const ICON_SCAN = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16"/></svg>`;
const ICON_CHECK = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9.5 18 20 6.5"/></svg>`;

function toast(msg){ let t=document.querySelector('.toast'); if(!t){ t=document.createElement('div'); t.className='toast'; document.body.appendChild(t);} t.textContent=msg; t.classList.add('on'); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove('on'),1800); }

/* ---------- data helpers ---------- */
function products(){ return DB.all('SELECT * FROM products ORDER BY name'); }
function categories(){ return DB.all('SELECT * FROM categories ORDER BY sort'); }
function cartTotal(){ return S.cart.reduce((s,i)=>s+i.qty*i.price,0); }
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
      <button class="iconbtn" data-act="voice">${ICON_MIC}</button>
      <button class="iconbtn gold" data-act="scan">${ICON_SCAN}</button>
    </div>
    <div class="chips">${chips}</div>
    <div class="grid" id="grid">${gridHTML()}</div>
  </div>
  ${S.cart.length ? cartHTML() : ''}`;
}

function cartHTML(){
  const lines = S.cart.map(i=>`<div class="cline">
      <div class="cname">${esc(i.name)}</div>
      <div class="qty"><button data-act="dec" data-id="${i.product_id}">−</button><span>${i.qty}</span><button data-act="inc" data-id="${i.product_id}">+</button></div>
      <div class="cline-total">${fmt(i.qty*i.price)}</div>
    </div>`).join('');
  return `<div class="bottombar"><div class="cartpanel">
    <div class="cp-head"><div class="cp-title">الفاتورة الحالية</div><div class="cp-count">${cartCount()} أصناف</div><button class="cp-hold" data-act="hold">تعليق مؤقت</button></div>
    <div class="cp-lines">${lines}</div>
    <div class="cp-total"><div class="lbl">الإجمالي</div><div class="val">${fmt(cartTotal())}</div><span class="cur">${cur()}</span></div>
    <button class="paybtn" data-act="pay">تحصيل ${fmt(cartTotal())}</button>
  </div></div>`;
}

function addToCart(id){
  const p = DB.one('SELECT * FROM products WHERE id=?',[id]); if(!p) return;
  const line = S.cart.find(l=>l.product_id===id);
  if(line){ line.qty++; } else { S.cart.push({ product_id:id, name:p.name, unit:p.unit, price:Number(p.price), cost:Number(p.cost), qty:1 }); }
  render();
}
function changeQty(id, d){
  const line = S.cart.find(l=>l.product_id===id); if(!line) return;
  line.qty += d;
  if(line.qty<=0) S.cart = S.cart.filter(l=>l.product_id!==id);
  render();
}

function openPay(){ if(!S.cart.length){ toast('الفاتورة فاضية'); return; } S.payOpen=true; renderSheet(); }
function renderSheet(){
  const el = $('#sheet');
  if(!S.payOpen){ el.hidden=true; el.innerHTML=''; return; }
  el.hidden=false;
  el.innerHTML = `<div class="sheet">
    <h3>اختر طريقة الدفع ثم أكد</h3>
    <div class="paytotal"><div class="val">${fmt(cartTotal())}</div><span class="cur">${cur()}</span></div>
    <div class="methods">${Object.entries(METHODS).map(([k,v])=>`<button class="method ${S.method===k?'on':''}" data-act="method" data-id="${k}">${v}</button>`).join('')}</div>
    <button class="paybtn" data-act="confirmpay">تأكيد الدفع</button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:8px" data-act="closesheet">رجوع</button>
  </div>`;
}

function doPay(){
  const total = cartTotal();
  const num = Number(DB.setting('invoice_seq','1'));
  const id = DB.uuid(), at = DB.now();
  DB.run('INSERT INTO invoices(id,number,kind,total,paid,pay_method,status,created_at,device) VALUES(?,?,?,?,?,?,?,?,?)',
    [id, num, 'sale', total, total, S.method, 'paid', at, DB.deviceId()]);
  S.cart.forEach(i=>{
    DB.run('INSERT INTO invoice_items(id,invoice_id,product_id,name,qty,price,cost,total) VALUES(?,?,?,?,?,?,?,?)',
      [DB.uuid(), id, i.product_id, i.name, i.qty, i.price, i.cost, i.qty*i.price]);
    DB.run('UPDATE products SET stock=stock-?, updated_at=? WHERE id=?', [i.qty, at, i.product_id]);
    DB.logChange('product', i.product_id, 'stock_out', { qty:i.qty, invoice:num });
  });
  DB.setSetting('invoice_seq', num+1);
  DB.logChange('invoice', id, 'create', { number:num, total, method:S.method });
  S.cart = []; S.payOpen = false; S.lastInvoice = id; S.tab='receipt';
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
      <div class="r-tot"><span>الإجمالي</span><span>${fmt(inv.total)} ${cur()}</span></div>
      <div class="r-line" style="color:#846c4c"><span>${METHODS[inv.pay_method]||''}</span><span>مدفوع</span></div>
      <div class="barcode"></div>
      <div class="center muted" style="font-size:10px">شكراً لتعاملكم معنا</div>
    </div>
    <div style="display:flex;gap:10px;margin-top:12px">
      <button class="btn gold" style="flex:1;justify-content:center" data-act="newsale">فاتورة جديدة</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="print">طباعة</button>
    </div>
  </div>`;
}

/* ---------- products ---------- */
function productsHTML(){
  const q = S.q.trim();
  let list = products();
  if(q) list = list.filter(p=>(p.name||'').includes(q)||(p.barcode||'').includes(q));
  const rows = list.map(p=>`<div class="row" data-act="editproduct" data-id="${p.id}">
      <div class="t"><div class="n">${esc(p.name)}</div><div class="s">${esc(p.barcode||'')} · ${Number(p.stock)} ${esc(p.unit||'')}</div></div>
      <div class="v">${money(p.price)}</div>
    </div>`).join('') || `<div class="empty">لا يوجد صنف</div>`;
  return `<div class="scroll">
    <div class="screenhead"><h1>المخزون</h1><button class="btn gold" data-act="newproduct">+ صنف جديد</button></div>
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
      <div class="field"><label>الباركود</label><input id="f_barcode" value="${esc(f.barcode||'')}" placeholder="امسحه أو اكتبه"></div>
      <div class="f2">
        <div class="field"><label>الفئة</label><select id="f_cat">${cats.map(c=>`<option value="${c.id}" ${f.category_id===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label>الوحدة</label><input id="f_unit" value="${esc(f.unit||'')}" placeholder="قطعة / كجم / لتر"></div>
      </div>
      <div class="f2">
        <div class="field"><label>سعر البيع</label><input id="f_price" type="number" inputmode="decimal" value="${f.price!=null?f.price:''}"></div>
        <div class="field"><label>سعر التكلفة</label><input id="f_cost" type="number" inputmode="decimal" value="${f.cost!=null?f.cost:''}"></div>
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
  const rec = { name, barcode:g('f_barcode'), category_id:g('f_cat'), unit:g('f_unit'),
    price:Number(g('f_price')||0), cost:Number(g('f_cost')||0), stock:Number(g('f_stock')||0), min_stock:Number(g('f_min')||0) };
  if(id){
    DB.run('UPDATE products SET name=?,barcode=?,category_id=?,unit=?,price=?,cost=?,stock=?,min_stock=?,updated_at=? WHERE id=?',
      [rec.name,rec.barcode,rec.category_id,rec.unit,rec.price,rec.cost,rec.stock,rec.min_stock,DB.now(),id]);
    DB.logChange('product', id, 'update', rec);
  } else {
    const nid = DB.uuid();
    DB.run('INSERT INTO products(id,name,barcode,category_id,unit,price,cost,stock,min_stock,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      [nid,rec.name,rec.barcode,rec.category_id,rec.unit,rec.price,rec.cost,rec.stock,rec.min_stock,DB.now(),DB.now()]);
    DB.logChange('product', nid, 'create', rec);
  }
  S.form = null; S.tab='products'; render(); toast('تم الحفظ');
}

/* ---------- invoices ---------- */
function invoicesHTML(){
  const list = DB.all('SELECT * FROM invoices ORDER BY created_at DESC LIMIT 50');
  const rows = list.map(i=>`<div class="row" data-act="invoice" data-id="${i.id}">
      <div class="t"><div class="n">فاتورة #${i.number}</div><div class="s">${dt(i.created_at)} · ${METHODS[i.pay_method]||''}</div></div>
      <div class="v">${money(i.total)}</div>
    </div>`).join('') || `<div class="empty">لا توجد فواتير بعد</div>`;
  return `<div class="scroll">
    <div class="screenhead"><h1>الفواتير</h1></div>
    <div class="card" style="padding:2px 14px">${rows}</div>
  </div>`;
}

function invoiceHTML(id){
  const inv = DB.one('SELECT * FROM invoices WHERE id=?',[id]);
  if(!inv) return invoicesHTML();
  const items = DB.all('SELECT * FROM invoice_items WHERE invoice_id=?',[id]);
  return `<div class="scroll">
    <div class="screenhead"><button class="btn" data-act="nav" data-nav="invoices">رجوع</button><h1>فاتورة #${inv.number}</h1></div>
    <div class="card">
      ${items.map(it=>`<div class="row"><div class="t"><div class="n">${esc(it.name)}</div><div class="s">${it.qty} × ${fmt(it.price)}</div></div><div class="v">${money(it.total)}</div></div>`).join('')}
      <div class="row" style="border-top:1px solid var(--line)"><div class="t"><div class="n">الإجمالي</div></div><div class="v" style="font-size:16px">${money(inv.total)}</div></div>
      <div class="row"><div class="t"><div class="n">طريقة الدفع</div></div><div class="v">${METHODS[inv.pay_method]||''}</div></div>
    </div>
    <button class="btn" style="width:100%;justify-content:center;margin-top:10px" data-act="print">طباعة الفاتورة</button>
  </div>`;
}

/* ---------- report ---------- */
function reportHTML(){
  const day = DB.one(`SELECT COUNT(*) n, COALESCE(SUM(total),0) t FROM invoices WHERE date(created_at)=date('now','localtime')`);
  const prof = DB.one(`SELECT COALESCE(SUM(ii.qty*(ii.price-ii.cost)),0) p FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE date(i.created_at)=date('now','localtime')`);
  const top = DB.all(`SELECT name, SUM(qty) q, SUM(total) t FROM invoice_items GROUP BY name ORDER BY q DESC LIMIT 5`);
  const low = DB.all(`SELECT * FROM products WHERE stock <= min_stock ORDER BY stock LIMIT 6`);
  return `<div class="scroll">
    <div class="screenhead"><h1>تقارير اليوم</h1></div>
    <div class="stat">
      <div class="card"><div class="k">عدد الفواتير</div><div class="num">${day.n}</div></div>
      <div class="card"><div class="k">إجمالي المبيعات</div><div class="num">${fmt(day.t)}<span class="cur">${cur()}</span></div></div>
    </div>
    ${Plan.on('reports.profit') ? `<div class="card"><div class="k" style="font-size:11px;color:var(--muted)">ربح اليوم</div><div class="num" style="font-size:22px;font-weight:800;display:flex;gap:4px;align-items:baseline">${fmt(prof.p)}<span class="cur">${cur()}</span></div></div>` : ''}
    <div class="sec-title">الأكثر بيعاً</div>
    <div class="card" style="padding:2px 14px">${top.map(t=>`<div class="row"><div class="t"><div class="n">${esc(t.name)}</div><div class="s">${Number(t.q)} وحدة</div></div><div class="v">${money(t.t)}</div></div>`).join('') || `<div class="empty">لا مبيعات بعد</div>`}</div>
    <div class="sec-title">أصناف تحتاج طلب</div>
    <div class="card" style="padding:2px 14px">${low.map(p=>`<div class="row"><div class="t"><div class="n">${esc(p.name)}</div><div class="s">الحد ${Number(p.min_stock)}</div></div><div class="v" style="color:var(--red)">${Number(p.stock)}</div></div>`).join('') || `<div class="empty">كل الأصناف فوق حد التنبيه</div>`}</div>
  </div>`;
}

/* ---------- more ---------- */
function moreHTML(){
  const plan = Plan.plan();
  return `<div class="scroll">
    <div class="screenhead"><h1>المزيد</h1></div>
    <div class="card">
      <div class="row"><div class="t"><div class="n">سند — المخزون ونقطة البيع</div><div class="s">نسخة ${(window.SandNative&&window.SandNative.version)?window.SandNative.version():'0.1.0'}</div></div><button class="btn" data-act="checkupdate">تحديث</button></div>
      <div class="row"><div class="t"><div class="n">الخطة</div><div class="s">${esc(plan.name)} — كل الميزات مفتوحة</div></div><div class="v" style="color:var(--green)">مجاناً</div></div>
      <div class="row"><div class="t"><div class="n">البيانات</div><div class="s">محفوظة على الجهاز، تعمل بدون إنترنت</div></div></div>
    </div>
    <div class="sec-title">نسخة احتياطية</div>
    <div style="display:flex;gap:10px">
      <button class="btn" style="flex:1;justify-content:center" data-act="backup">تنزيل نسخة</button>
      <button class="btn" style="flex:1;justify-content:center" data-act="restore">استعادة</button>
    </div>
    <div class="sec-title">الشاشات القادمة</div>
    <div class="card"><div class="muted">المشتريات، العملاء، الآجل، التقارير المتقدمة، الباركود والملصقات، الطباعة الحرارية، الذكاء الاصطناعي، الخطط والاشتراك.</div></div>
  </div>`;
}

/* ---------- render ---------- */
const SCREENS = { sale:saleHTML, products:productsHTML, productform:productFormHTML, invoices:invoicesHTML, invoice:()=>invoiceHTML(S.invoiceId), report:reportHTML, more:moreHTML, receipt:receiptHTML };
function render(){
  const tab = S.tab;
  document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('on', b.dataset.nav===tab || (tab==='receipt'&&b.dataset.nav==='sale') || (tab==='productform'&&b.dataset.nav==='products') || (tab==='invoice'&&b.dataset.nav==='invoices')));
  $('#view').innerHTML = (SCREENS[tab]||saleHTML)();
  const badge = $('#cartBadge'); const c = cartCount();
  badge.hidden = c===0; badge.textContent = c;
  renderSheet();
}

document.addEventListener('click', e=>{
  const b = e.target.closest('[data-act],[data-nav]'); if(!b) return;
  if(b.dataset.nav){ S.tab = b.dataset.nav; S.q=''; if(S.tab!=='productform') S.form=null; render(); return; }
  const act = b.dataset.act, id = b.dataset.id;
  switch(act){
    case 'cat': S.cat=id; render(); break;
    case 'add': addToCart(id); break;
    case 'inc': changeQty(id, 1); break;
    case 'dec': changeQty(id, -1); break;
    case 'pay': openPay(); break;
    case 'method': S.method=id; renderSheet(); break;
    case 'confirmpay': doPay(); break;
    case 'closesheet': S.payOpen=false; renderSheet(); break;
    case 'newsale': S.tab='sale'; S.q=''; render(); break;
    case 'hold': toast('تعليق الفواتير يأتي في الخطوة التالية'); break;
    case 'voice': toast('البيع بالصوت يأتي في الخطوة التالية'); break;
    case 'scan': toast('الماسح الضوئي يأتي في الخطوة التالية'); break;
    case 'print': window.print(); break;
    case 'newproduct': S.form={}; S.tab='productform'; render(); break;
    case 'editproduct': S.form = DB.one('SELECT * FROM products WHERE id=?',[id]); S.tab='productform'; render(); break;
    case 'saveproduct': saveProduct(id||''); break;
    case 'invoice': S.invoiceId=id; S.tab='invoice'; render(); break;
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
document.addEventListener('input', e=>{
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
  await DB.init();
  $('#shopName').textContent = DB.setting('shop_name','متجر سند');
  $('#storeName').textContent = DB.setting('store_name','المخزن الرئيسي');
  const hash = (location.hash||'').replace('#','');
  if(SCREENS[hash]) S.tab = hash;
  const demo = new URLSearchParams(location.search).get('demo');
  render();
  if(demo==='pay' || demo==='receipt' || demo==='cart'){
    const ps = products().slice(0,3);
    ps.forEach(p=>S.cart.push({ product_id:p.id, name:p.name, unit:p.unit, price:Number(p.price), cost:Number(p.cost), qty: p.name.includes('عسل')?1:2 }));
    if(demo==='pay'){ openPay(); render(); }
    else if(demo==='cart'){ render(); }
    else { doPay(); }
  }
})();
