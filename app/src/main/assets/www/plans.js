/* Plan flags. Every feature asks Plan.on(flag). Nothing is written as always-on.
   Default plan for every shop: everything open, free (the owner's standing decision),
   so gating is inert until a paid plan exists. Paymob stays switched off. */
const PLAN_FLAGS = [
  'sales.basic','sales.credit','sales.voice','sales.hold',
  'barcode.scan','barcode.labels',
  'printing.thermal','printing.bluetooth',
  'inventory.basic','inventory.multi_shop','inventory.expiry','inventory.stock_count',
  'invoices.basic','invoices.returns','invoices.whatsapp','invoices.scan',
  'reports.profit','reports.advanced',
  'export.excel','backup.local','backup.cloud',
  'ai.assistant','users.multi','shops.multi','payments.gateway'
];
const PLANS = {
  free: { id:'free', name:'الكل مفتوح', price:0, note:'الخطة الحالية لكل متجر — كل الميزات مفتوحة مجاناً', flags: PLAN_FLAGS.slice() },
  plus: { id:'plus', name:'سند بلس', price:99, note:'للمتاجر الصغيرة — كل الأساسيات', flags: [
    'sales.basic','sales.credit','inventory.basic','invoices.basic','reports.profit','barcode.labels','backup.local'
  ]},
  pro: { id:'pro', name:'سند برو', price:199, note:'كل شيء بلا حدود', flags: PLAN_FLAGS.filter(f=>f!=='payments.gateway') }
};
const PlanState = { plan:'free' };
window.Plan = {
  on(flag){ const p = PLANS[PlanState.plan]; return !!(p && p.flags.includes(flag)); },
  plan(){ return PLANS[PlanState.plan]; },
  flags(){ return PLAN_FLAGS.slice(); },
  require(flag){ if(!this.on(flag)) throw new Error('الميزة غير متاحة في خطتك: '+flag); return true; }
};

/* Arabic labels for the plan flags, shown on the plans screen. */
const FEATURE_LABELS = {
  'sales.basic':'بيع سريع', 'sales.credit':'بيع آجل', 'sales.voice':'بيع بالصوت', 'sales.hold':'تعليق الفواتير',
  'barcode.scan':'مسح الباركود', 'barcode.labels':'ملصقات الأسعار',
  'printing.thermal':'طباعة حرارية', 'printing.bluetooth':'طابعة بلوتوث',
  'inventory.basic':'إدارة المخزون', 'inventory.multi_shop':'أكثر من فرع', 'inventory.expiry':'تواريخ الانتهاء', 'inventory.stock_count':'جرد المخزون',
  'invoices.basic':'الفواتير', 'invoices.returns':'المرتجعات', 'invoices.whatsapp':'إرسال الفاتورة واتساب', 'invoices.scan':'مسح الفاتورة',
  'reports.profit':'تقارير الأرباح', 'reports.advanced':'تقارير متقدمة',
  'export.excel':'تصدير Excel', 'backup.local':'نسخة احتياطية', 'backup.cloud':'نسخة سحابية',
  'ai.assistant':'المساعد الذكي', 'users.multi':'مستخدمون متعددون', 'shops.multi':'متاجر متعددة', 'payments.gateway':'بوابة دفع'
};
const featureName = f => FEATURE_LABELS[f] || f;
