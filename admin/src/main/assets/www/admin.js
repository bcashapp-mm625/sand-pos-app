/* SAND Admin — reads a shop backup file and shows the numbers. No network, no server. */
const $ = s => document.querySelector(s);
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => (Math.round((Number(n)||0)*100)/100).toFixed(2);
const money = n => `<span class="amt">${fmt(n)}</span><span class="cur">ج.م</span>`;
let DBX = null, period = 'today', fileName = '';

function all(sql, p){ const st = DBX.prepare(sql); if(p) st.bind(p); const out=[]; while(st.step()) out.push(st.getAsObject()); st.free(); return out; }
function one(sql, p){ return all(sql, p)[0] || null; }
function setting(k, d){ try { const r = one('SELECT value FROM settings WHERE key=?', [k]); return r ? r.value : d; } catch(e){ return d; } }

function showError(msg){ $('#view').innerHTML = `<div class="err">${esc(msg)}</div>`; }

async function openBackup(){
  let res = null;
  try { res = await fetch('https://appassets.androidplatform.net/backup.sqlite', { cache: 'no-store' }); } catch(e) { res = null; }
  if(!res || !res.ok){ res = await fetch('backup.sqlite', { cache: 'no-store' }); }
  if(!res.ok) throw new Error('لم يتم العثور على ملف النسخة (HTTP ' + res.status + ')');
  const buf = new Uint8Array(await res.arrayBuffer());
  const SQL = await initSqlJs({ locateFile: f => 'vendor/' + f });
  DBX = new SQL.Database(buf);
  // a quick sanity check that this is a shop database
  one('SELECT COUNT(*) c FROM invoices');
  $('#shopName').textContent = setting('shop_name', 'SAND Admin');
  $('#subLine').textContent = 'لوحة متابعة المتجر';
  render();
}

window.SAND_BACKUP_READY = function(){
  openBackup().catch(e => showError('تعذّر فتح النسخة: ' + e.message));
};

function span(){
  return period==='week' ? "date(i.created_at) >= date('now','localtime','-6 days')"
       : period==='month' ? "date(i.created_at) >= date('now','localtime','-29 days')"
       : period==='today' ? "date(i.created_at) = date('now','localtime')" : "1=1";
}

function render(){
  if(!DBX){ return; }
  const w = span();
  const k = one(`SELECT COUNT(*) n, COALESCE(SUM(i.total),0) t, COALESCE(SUM(i.paid),0) p, COALESCE(SUM(i.due),0) d FROM invoices i WHERE ${w}`);
  const prof = one(`SELECT COALESCE(SUM(ii.qty*(ii.price-ii.cost)),0) v FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE ${w}`);
  const top = all(`SELECT ii.name, SUM(ii.qty) q, SUM(ii.total) t FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE ${w} GROUP BY ii.name ORDER BY t DESC LIMIT 5`);
  const cust = all(`SELECT name, balance FROM customers WHERE balance>0 ORDER BY balance DESC LIMIT 5`);
  const low = all(`SELECT name, stock, min_stock FROM products WHERE stock <= min_stock ORDER BY stock LIMIT 5`);
  const stock = one(`SELECT COALESCE(SUM(stock*cost),0) c, COALESCE(SUM(stock*price),0) p FROM products`);
  const last = one(`SELECT MAX(created_at) at FROM invoices`);
  const periods = [['today','اليوم'],['week','٧ أيام'],['month','٣٠ يوم'],['all','الكل']];

  $('#view').innerHTML = `
    <div class="seg">${periods.map(([k2,v])=>`<button class="seg-b ${period===k2?'on':''}" data-act="period" data-id="${k2}">${v}</button>`).join('')}</div>
    <div class="stat">
      <div class="card"><div class="k">المبيعات</div><div class="num">${fmt(k.t)}<span class="cur">ج.م</span></div></div>
      <div class="card"><div class="k">عدد الفواتير</div><div class="num">${k.n}</div></div>
    </div>
    <div class="stat">
      <div class="card"><div class="k">الربح</div><div class="num">${fmt(prof.v)}<span class="cur">ج.م</span></div></div>
      <div class="card"><div class="k">آجل هذه الفترة</div><div class="num" style="color:var(--red)">${fmt(k.d)}<span class="cur">ج.م</span></div></div>
    </div>
    <div class="sec-title">أفضل الأصناف</div>
    <div class="card">${top.map(t=>`<div class="row"><div class="t"><div class="n">${esc(t.name)}</div><div class="s">${Number(t.q)} وحدة</div></div><div class="v">${money(t.t)}</div></div>`).join('') || `<div class="empty">لا مبيعات في الفترة</div>`}</div>
    <div class="sec-title">عملاء عليهم آجل</div>
    <div class="card">${cust.map(c=>`<div class="row"><div class="t"><div class="n">${esc(c.name)}</div></div><div class="v" style="color:var(--red)">${money(c.balance)}</div></div>`).join('') || `<div class="empty">لا آجل على أي عميل</div>`}</div>
    <div class="sec-title">أصناف تحتاج طلب</div>
    <div class="card">${low.map(p=>`<div class="row"><div class="t"><div class="n">${esc(p.name)}</div><div class="s">الحد ${Number(p.min_stock)}</div></div><div class="v" style="color:var(--red)">${Number(p.stock)}</div></div>`).join('') || `<div class="empty">كل الأصناف فوق حد التنبيه</div>`}</div>
    <div class="sec-title">المخزون</div>
    <div class="card">
      <div class="row"><div class="t"><div class="n">قيمة المخزون بالتكلفة</div></div><div class="v">${money(stock.c)}</div></div>
      <div class="row"><div class="t"><div class="n">قيمة المخزون بسعر البيع</div></div><div class="v">${money(stock.p)}</div></div>
      <div class="row"><div class="t"><div class="n">آخر فاتورة</div><div class="s">${last && last.at ? esc(String(last.at).slice(0,16).replace('T',' ')) : 'لا يوجد'}</div></div></div>
    </div>`;
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if(!b) return;
  if(b.dataset.act === 'period'){ period = b.dataset.id; render(); return; }
});

$('#pickBtn').addEventListener('click', () => {
  if(window.SandNative && window.SandNative.pickBackup) window.SandNative.pickBackup();
  else openBackup().catch(e => showError('تعذّر فتح النسخة: ' + e.message));
});

(function boot(){
  $('#view').innerHTML = `<div class="card"><div class="big">ابدأ بفتح نسخة من المتجر</div>
    <div class="s" style="color:var(--muted);font-size:12.5px;line-height:1.7">في تطبيق سند على جهاز الكاشير: المزيد ← تنزيل نسخة. بعدها اضغط "فتح نسخة" هنا واختر الملف.</div></div>`;
})();
