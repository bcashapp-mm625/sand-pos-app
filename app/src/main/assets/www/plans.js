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
  free: { id:'free', name:'الكل مفتوح', price:0, flags: PLAN_FLAGS.slice() }
};
const PlanState = { plan:'free' };
window.Plan = {
  on(flag){ const p = PLANS[PlanState.plan]; return !!(p && p.flags.includes(flag)); },
  plan(){ return PLANS[PlanState.plan]; },
  flags(){ return PLAN_FLAGS.slice(); },
  require(flag){ if(!this.on(flag)) throw new Error('الميزة غير متاحة في خطتك: '+flag); return true; }
};
