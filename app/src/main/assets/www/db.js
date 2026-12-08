/* Local database: SQLite in the app, stored as a single file in IndexedDB.
   Every read and write is local. Nothing here touches the network.
   Rows use UUIDs and every write appends to changelog, so a sync layer can be added later. */
const DB = (function(){
  let db = null, saveTimer = null, ready = false;
  const DBNAME='sandpos', STORE='files', KEY='db.sqlite';

  const idb = () => new Promise((res,rej)=>{ const r=indexedDB.open(DBNAME,1); r.onupgradeneeded=()=>r.result.createObjectStore(STORE); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); });
  const loadBytes = async () => { const d=await idb(); return new Promise((res,rej)=>{ const q=d.transaction(STORE,'readonly').objectStore(STORE).get(KEY); q.onsuccess=()=>res(q.result||null); q.onerror=()=>rej(q.error); }); };
  const saveBytes = async (u8) => { const d=await idb(); return new Promise((res,rej)=>{ const tx=d.transaction(STORE,'readwrite'); tx.objectStore(STORE).put(u8,KEY); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); };

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-'+Date.now()+'-'+Math.random().toString(16).slice(2));
  const now = () => new Date().toISOString();

  function all(sql, p=[]){ const st=db.prepare(sql); st.bind(p); const out=[]; while(st.step()) out.push(st.getAsObject()); st.free(); return out; }
  function one(sql, p=[]){ return all(sql,p)[0] || null; }
  function run(sql, p=[]){ db.run(sql,p); scheduleSave(); }
  function scheduleSave(){ clearTimeout(saveTimer); saveTimer = setTimeout(()=>{ saveBytes(db.export()).catch(e=>console.error('save failed',e)); }, 200); }

  function logChange(entity, entityId, op, payload){
    run('INSERT INTO changelog(id,entity,entity_id,op,at,device,payload) VALUES(?,?,?,?,?,?,?)',
      [uuid(), entity, entityId||'', op, now(), deviceId(), JSON.stringify(payload||{})]);
  }
  function deviceId(){ const r = one("SELECT value FROM settings WHERE key='device_id'"); return r ? r.value : 'device'; }
  function setting(key, fallback){ const r = one('SELECT value FROM settings WHERE key=?', [key]); return r ? r.value : fallback; }
  function setSetting(key, value){ run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, String(value)]); }

  const SCHEMA = `
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS changelog(id TEXT PRIMARY KEY, entity TEXT, entity_id TEXT, op TEXT, at TEXT, device TEXT, payload TEXT);
  CREATE TABLE IF NOT EXISTS categories(id TEXT PRIMARY KEY, name TEXT, sort INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, name TEXT, barcode TEXT, category_id TEXT, unit TEXT,
    price REAL DEFAULT 0, cost REAL DEFAULT 0, stock REAL DEFAULT 0, min_stock REAL DEFAULT 0,
    created_at TEXT, updated_at TEXT);
  CREATE TABLE IF NOT EXISTS customers(id TEXT PRIMARY KEY, name TEXT, phone TEXT, balance REAL DEFAULT 0, note TEXT, created_at TEXT);
  CREATE TABLE IF NOT EXISTS invoices(id TEXT PRIMARY KEY, number INTEGER, kind TEXT DEFAULT 'sale', customer_id TEXT,
    total REAL DEFAULT 0, paid REAL DEFAULT 0, pay_method TEXT, status TEXT DEFAULT 'paid', discount REAL DEFAULT 0,
    note TEXT, created_at TEXT, device TEXT);
  CREATE TABLE IF NOT EXISTS invoice_items(id TEXT PRIMARY KEY, invoice_id TEXT, product_id TEXT, name TEXT,
    qty REAL, price REAL, cost REAL, total REAL, disc REAL DEFAULT 0, is_service INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS customer_payments(id TEXT PRIMARY KEY, customer_id TEXT, amount REAL DEFAULT 0,
    note TEXT, created_at TEXT, device TEXT);
  CREATE TABLE IF NOT EXISTS suppliers(id TEXT PRIMARY KEY, name TEXT, phone TEXT, note TEXT, balance REAL DEFAULT 0, created_at TEXT);
  CREATE TABLE IF NOT EXISTS purchases(id TEXT PRIMARY KEY, number INTEGER, supplier_id TEXT, total REAL DEFAULT 0,
    paid REAL DEFAULT 0, status TEXT DEFAULT 'paid', note TEXT, created_at TEXT, device TEXT);
  CREATE TABLE IF NOT EXISTS purchase_items(id TEXT PRIMARY KEY, purchase_id TEXT, product_id TEXT, name TEXT,
    qty REAL, cost REAL, total REAL);
  CREATE INDEX IF NOT EXISTS ix_items_inv ON invoice_items(invoice_id);
  CREATE INDEX IF NOT EXISTS ix_inv_created ON invoices(created_at);
  CREATE INDEX IF NOT EXISTS ix_pitems ON purchase_items(purchase_id);
  CREATE INDEX IF NOT EXISTS ix_pur_created ON purchases(created_at);
  CREATE INDEX IF NOT EXISTS ix_cpay_cust ON customer_payments(customer_id);
  CREATE INDEX IF NOT EXISTS ix_inv_cust ON invoices(customer_id);
  CREATE TABLE IF NOT EXISTS expenses(id TEXT PRIMARY KEY, category TEXT, amount REAL DEFAULT 0,
    note TEXT, created_at TEXT, device TEXT);
  CREATE INDEX IF NOT EXISTS ix_exp_created ON expenses(created_at);
  CREATE TABLE IF NOT EXISTS invoice_returns(id TEXT PRIMARY KEY, invoice_id TEXT, number INTEGER,
    total REAL DEFAULT 0, method TEXT, note TEXT, created_at TEXT, device TEXT);
  CREATE TABLE IF NOT EXISTS return_items(id TEXT PRIMARY KEY, return_id TEXT, product_id TEXT, name TEXT,
    qty REAL, price REAL, cost REAL DEFAULT 0, total REAL);
  CREATE INDEX IF NOT EXISTS ix_ret_inv ON invoice_returns(invoice_id);
  CREATE INDEX IF NOT EXISTS ix_ritems ON return_items(return_id);
  CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, name TEXT, kind TEXT DEFAULT 'cash', opening REAL DEFAULT 0, note TEXT, sort INTEGER DEFAULT 0, created_at TEXT);
  CREATE TABLE IF NOT EXISTS account_moves(id TEXT PRIMARY KEY, account_id TEXT, kind TEXT, amount REAL DEFAULT 0, ref TEXT, note TEXT, created_at TEXT, device TEXT);
  CREATE INDEX IF NOT EXISTS ix_moves_acc ON account_moves(account_id);
  CREATE TABLE IF NOT EXISTS warehouses(id TEXT PRIMARY KEY, name TEXT, note TEXT, sort INTEGER DEFAULT 0, created_at TEXT);
  CREATE TABLE IF NOT EXISTS warehouse_stock(warehouse_id TEXT, product_id TEXT, qty REAL DEFAULT 0, PRIMARY KEY(warehouse_id, product_id));
  CREATE TABLE IF NOT EXISTS stock_moves(id TEXT PRIMARY KEY, product_id TEXT, from_wh TEXT, to_wh TEXT, qty REAL DEFAULT 0,
    kind TEXT, ref TEXT, note TEXT, created_at TEXT, device TEXT);
  CREATE INDEX IF NOT EXISTS ix_stock_moves ON stock_moves(product_id, created_at);
  CREATE TABLE IF NOT EXISTS stocktakes(id TEXT PRIMARY KEY, number INTEGER, warehouse_id TEXT, note TEXT, diff_value REAL DEFAULT 0, created_at TEXT, device TEXT);
  CREATE TABLE IF NOT EXISTS stocktake_items(id TEXT PRIMARY KEY, stocktake_id TEXT, product_id TEXT, name TEXT, expected REAL, counted REAL, diff REAL, cost REAL);
  CREATE INDEX IF NOT EXISTS ix_st_items ON stocktake_items(stocktake_id);
  CREATE TABLE IF NOT EXISTS incomes(id TEXT PRIMARY KEY, source TEXT, amount REAL DEFAULT 0, note TEXT, created_at TEXT, device TEXT);
  CREATE TABLE IF NOT EXISTS held_carts(id TEXT PRIMARY KEY, label TEXT, items TEXT, disc REAL DEFAULT 0, created_at TEXT, device TEXT);
  CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, customer_id TEXT, due_at TEXT, note TEXT, status TEXT DEFAULT 'planned', done_at TEXT, outcome TEXT, created_at TEXT, device TEXT);
  `;

  /* Old installs already have these tables without the newer columns; add them once. */
  function ensureColumn(table, col, decl){
    try { const cols = all('PRAGMA table_info('+table+')').map(c=>c.name); if(!cols.includes(col)) run('ALTER TABLE '+table+' ADD COLUMN '+col+' '+decl); }
    catch(e){ console.error('migrate', table, col, e); }
  }

  function seed(){
    const cats = [['بقالة','grocery'],['مشروبات','drinks'],['عناية','care'],['منزل','home']];
    const catIds = {};
    cats.forEach(([name,key],i)=>{ const id=uuid(); catIds[key]=id; run('INSERT INTO categories(id,name,sort) VALUES(?,?,?)',[id,name,i]); });
    const products = [
      ['قهوة عربية 250 جم','coffee',145,95,24,'جم','drinks','6281000110011'],
      ['عسل نحل 500 جم','honey',480,330,6,'جم','grocery','6281000110028'],
      ['زيت زيتون 1 لتر','olive',320,240,12,'لتر','grocery','6281000110035'],
      ['مياه معدنية 600 مل','water',12,6,140,'مل','drinks','6281000110042'],
      ['شاي أسود 200 جم','tea',68,44,32,'جم','drinks','6281000110059'],
      ['صابون سائل 1 لتر','soap',55,33,18,'لتر','care','6281000110066'],
      ['أرز مصري 1 كجم','rice',38,26,50,'كجم','grocery','6281000110073'],
      ['مناديل ورقية 200','tissue',25,15,9,'علبة','home','6281000110080']
    ];
    products.forEach(([name,key,price,cost,stock,unit,cat,barcode])=>{
      run('INSERT INTO products(id,name,barcode,category_id,unit,price,cost,stock,min_stock,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        [uuid(),name,barcode,catIds[cat],unit,price,cost,stock,10,now(),now()]);
    });
    setSetting('shop_name','متجر سند');
    setSetting('store_name','المخزن الرئيسي');
    setSetting('invoice_seq','1');
    setSetting('device_id', uuid());
    setSetting('currency','ج.م');
    const sup1 = uuid(), sup2 = uuid();
    run('INSERT INTO suppliers(id,name,phone,note,balance,created_at) VALUES(?,?,?,?,?,?)',[sup1,'مورد الجملة - العتبة','01000000001','مواد غذائية',0,now()]);
    run('INSERT INTO suppliers(id,name,phone,note,balance,created_at) VALUES(?,?,?,?,?,?)',[sup2,'شركة المشروبات','01000000002','مشروبات وعصائر',0,now()]);
    setSetting('purchase_seq','1');
    seedCustomers();
  }

  function seedCustomers(){
    const rows = [['أحمد فتحي','01011112222'],['منى سعيد','01033334444'],['بقالة النور','01055556666']];
    rows.forEach(([name,phone])=>{
      run('INSERT INTO customers(id,name,phone,balance,note,created_at) VALUES(?,?,?,?,?,?)',[uuid(),name,phone,0,'',now()]);
    });
  }

  async function init(){
    if(ready) return true;
    const SQL = await initSqlJs({ locateFile: f => 'vendor/' + f });
    const bytes = await loadBytes();
    db = bytes ? new SQL.Database(new Uint8Array(bytes)) : new SQL.Database();
    db.exec(SCHEMA);
    ensureColumn('customers','note','TEXT');
    ensureColumn('customers','created_at','TEXT');
    ensureColumn('invoices','due','REAL DEFAULT 0');
    ensureColumn('invoices','discount','REAL DEFAULT 0');
    ensureColumn('invoice_items','disc','REAL DEFAULT 0');
    ensureColumn('invoice_items','is_service','INTEGER DEFAULT 0');
    ensureColumn('purchases','kind',"TEXT DEFAULT 'sale'");
    ensureColumn('invoices','tax','REAL DEFAULT 0');
    ensureColumn('invoices','fx_code','TEXT');
    ensureColumn('invoices','fx_amount','REAL DEFAULT 0');
    ensureColumn('invoices','fx_rate','REAL DEFAULT 0');
    ensureColumn('invoice_returns','tax','REAL DEFAULT 0');
    const seeded = one('SELECT COUNT(*) c FROM products');
    if(!bytes || !seeded || !seeded.c){ seed(); }
    else { const cc = one('SELECT COUNT(*) c FROM customers'); if(!cc || !cc.c) seedCustomers(); }
    const accs = one('SELECT COUNT(*) c FROM accounts');
    if(!accs || !accs.c){
      /* Upgrading installs already have history: open the cash box with the net cash it should hold,
         so the box is not a lie on the first day after the update. */
      const q = (sql) => { try { const r = one(sql); return Number((r && r.v) || 0); } catch(e){ return 0; } };
      const open = Math.round(100 * (
        q("SELECT COALESCE(SUM(paid),0) v FROM invoices") +
        q("SELECT COALESCE(SUM(amount),0) v FROM customer_payments") -
        q("SELECT COALESCE(SUM(amount),0) v FROM expenses") -
        q("SELECT COALESCE(SUM(paid),0) v FROM purchases") -
        q("SELECT COALESCE(SUM(total),0) v FROM invoice_returns WHERE method<>'credit'")
      )) / 100;
      run('INSERT INTO accounts(id,name,kind,opening,note,sort,created_at) VALUES(?,?,?,?,?,?,?)',
        [uuid(),'الخزنة الرئيسية','cash',open, open ? 'رصيد افتتاحي محسوب من الحركة السابقة' : '', 0, now()]);
    }
    /* One warehouse on old installs: every existing stock figure moves into it, so nothing is lost
       and products.stock keeps meaning "total across warehouses". */
    const whs = one('SELECT COUNT(*) c FROM warehouses');
    if(!whs || !whs.c){
      const wid = uuid();
      run('INSERT INTO warehouses(id,name,note,sort,created_at) VALUES(?,?,?,?,?)',
        [wid, setting('store_name','المخزن الرئيسي') || 'المخزن الرئيسي', '', 0, now()]);
      const prods = all('SELECT id, stock FROM products');
      prods.forEach(pr => { run('INSERT OR REPLACE INTO warehouse_stock(warehouse_id,product_id,qty) VALUES(?,?,?)', [wid, pr.id, Number(pr.stock)||0]); });
      setSetting('active_warehouse', wid);
    }
    await saveBytes(db.export());
    ready = true;
    return true;
  }

  return { init, all, one, run, uuid, now, logChange, setting, setSetting, deviceId,
    exportBytes: ()=>db.export(),
    async importBytes(u8){ db = new (await initSqlJs({locateFile:f=>'vendor/'+f})).Database(new Uint8Array(u8)); await saveBytes(db.export()); },
    async saveNow(){ await saveBytes(db.export()); } };
})();
