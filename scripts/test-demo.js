const db = require('../src/db');
const { generateCandidates, createHeatFromCandidate } = require('../src/services/mergeService');

console.log('========== 炼钢合炉排产系统演示 ==========\n');

console.log('【1. 订单概况】');
const total = db.prepare('SELECT COUNT(*) as c, COALESCE(SUM(weight),0) as w FROM orders').get();
const pending = db.prepare("SELECT COUNT(*) as c, COALESCE(SUM(weight),0) as w FROM orders WHERE status='pending'").get();
console.log(`  总订单: ${total.c}单 / ${Math.round(total.w)}吨`);
console.log(`  待排产: ${pending.c}单 / ${Math.round(pending.w)}吨\n`);

console.log('【2. 基地承接压力】');
const bases = db.prepare("SELECT * FROM bases WHERE status='active'").all();
bases.forEach(b => {
  const p = db.prepare("SELECT COUNT(*) as c, COALESCE(SUM(weight),0) as w FROM orders WHERE status='pending' AND base_id=?").get(b.id);
  const score = Math.round(p.w / b.capacity_ton * 100) / 100;
  const level = score > 3 ? '高' : score > 1.5 ? '中' : '低';
  console.log(`  ${b.name}(${b.location}): ${p.c}单/${Math.round(p.w)}吨, 压力${level}(${score})`);
});
console.log('');

console.log('【3. 第一炼钢厂候选炉次】');
const c1 = generateCandidates(1);
const valid1 = c1.filter(c => c.orders.length > 0);
console.log(`  生成 ${valid1.length} 个候选方案`);
valid1.forEach((c, i) => {
  console.log(`  方案${i+1}: ${c.steelGrade}`);
  console.log(`    订单: ${c.orders.length}单 | 总重: ${c.totalWeight}吨 | 余量: ${c.cost_estimate.surplus}吨`);
  console.log(`    成本: ${c.cost_estimate.estimatedCost}元 (${c.cost_estimate.costPerTon}元/吨)`);
  console.log(`    风险: ${c.risk.level} - ${c.risk.description.slice(0, 50)}...`);
  console.log(`    利用率: ${c.cost_estimate.utilization}%`);
});
console.log('');

console.log('【4. 验证禁配规则 - 304 vs 316L】');
const o1 = db.prepare('SELECT * FROM orders WHERE id=1').get();
const o2 = db.prepare('SELECT * FROM orders WHERE id=2').get();
const { runCompatibilityChecks } = require('../src/services/mergeService');
const base1 = db.prepare('SELECT * FROM bases WHERE id=1').get();
const check = runCompatibilityChecks([o1, o2], base1);
console.log(`  ${o1.steel_grade} + ${o2.steel_grade}`);
console.log(`  兼容: ${check.overall.compatible ? '是' : '否'}`);
if (!check.overall.compatible) {
  check.overall.reasons.forEach(r => console.log(`    原因: ${r.type} - ${r.detail.slice(0,60)}`));
}
console.log('');

console.log('【5. 未合炉订单及原因分析 (第一炼钢厂)】');
const unmatched = c1.find(c => c.unmatched_reasons?.length > 0)?.unmatched_reasons || [];
if (unmatched.length > 0) {
  console.log(`  共 ${unmatched.length} 个订单暂无法合炉`);
  unmatched.slice(0, 3).forEach(u => {
    console.log(`  - ${u.order.order_no} ${u.order.steel_grade} ${u.order.weight}吨`);
    u.reasons.slice(0, 2).forEach(r => console.log(`    ${r.type}: ${r.detail.slice(0, 45)}`));
  });
}
console.log('');

console.log('【6. 模拟确认一个炉次并锁定】');
if (valid1.length > 0) {
  const heatId = createHeatFromCandidate(valid1[0], 'demo-engineer');
  console.log(`  已创建炉次 ID: ${heatId}`);
  
  db.prepare("UPDATE heats SET status='locked', locked_by='demo-engineer', locked_at=datetime('now') WHERE id=?").run(heatId);
  console.log('  工程师已锁定该炉次，准备生产');
  
  const heat = db.prepare('SELECT * FROM heats WHERE id=?').get(heatId);
  const orderCount = db.prepare('SELECT COUNT(*) as c FROM heat_orders WHERE heat_id=?').get(heatId).c;
  console.log(`  炉号: ${heat.heat_no} | 状态: ${heat.status} | ${orderCount}个订单`);
}
console.log('');

console.log('【7. 统计指标】');
const stats = db.prepare("SELECT COUNT(*) as total_heats, COALESCE(SUM(target_weight),0) as total_weight FROM heats WHERE status!='rejected'").get();
const avgSurplus = stats.total_heats > 0 
  ? Math.round(bases[0].max_tap_ton - stats.total_weight / stats.total_heats) 
  : 0;
console.log(`  已生成炉次: ${stats.total_heats}炉`);
console.log(`  总出钢量: ${Math.round(stats.total_weight)}吨`);
console.log(`  平均余量: ~${avgSurplus}吨/炉`);

const smallBatch = db.prepare("SELECT COUNT(*) as c FROM orders WHERE weight < 100 AND status!='pending'").get().c;
const smallTotal = db.prepare("SELECT COUNT(*) as c FROM orders WHERE weight < 100").get().c;
const rate = smallTotal > 0 ? Math.round(smallBatch / smallTotal * 100) : 0;
console.log(`  小批量成炉率: ${smallBatch}/${smallTotal} = ${rate}%`);

console.log('\n========== 演示完成 ==========');
