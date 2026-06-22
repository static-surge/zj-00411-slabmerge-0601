const express = require("express");
const cors = require("cors");

const db = require("./db");

const orderCount = db.prepare("SELECT COUNT(*) as c FROM orders").get().c;
const baseCount = db.prepare("SELECT COUNT(*) as c FROM bases").get().c;
const ruleCount = db
  .prepare("SELECT COUNT(*) as c FROM incompatibility_rules")
  .get().c;

if (orderCount === 0 || baseCount === 0 || ruleCount === 0) {
  console.log("[初始化] 检测到空数据库，正在执行种子数据填充...");
  try {
    require("../scripts/seed");
  } catch (e) {
    console.error("[初始化] 种子数据执行失败:", e.message);
    console.error("[初始化] 请手动运行: npm run seed");
  }
}

const ordersRouter = require("./routes/orders");
const heatsRouter = require("./routes/heats");
const statsRouter = require("./routes/stats");
const basesRouter = require("./routes/bases");
const rulesRouter = require("./routes/rules");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/api/health", (req, res) => {
  const orders = db.prepare("SELECT COUNT(*) as c FROM orders").get().c;
  const bases = db.prepare("SELECT COUNT(*) as c FROM bases").get().c;
  const rules = db
    .prepare("SELECT COUNT(*) as c FROM incompatibility_rules")
    .get().c;
  const heats = db.prepare("SELECT COUNT(*) as c FROM heats").get().c;
  res.json({
    status: "ok",
    service: "slabmerge-scheduler",
    version: "1.0.0",
    data_summary: { orders, bases, rules, heats },
  });
});

app.use("/api/orders", ordersRouter);
app.use("/api/heats", heatsRouter);
app.use("/api/stats", statsRouter);
app.use("/api/bases", basesRouter);
app.use("/api/rules", rulesRouter);

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: "服务器内部错误", detail: err.message });
});

app.use((req, res) => {
  res.status(404).json({ error: "接口不存在" });
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  const orders = db.prepare("SELECT COUNT(*) as c FROM orders").get().c;
  const bases = db.prepare("SELECT COUNT(*) as c FROM bases").get().c;
  const rules = db
    .prepare("SELECT COUNT(*) as c FROM incompatibility_rules")
    .get().c;
  const pendingOrders = db
    .prepare("SELECT COUNT(*) as c FROM orders WHERE status = 'pending'")
    .get().c;

  console.log(`
  ============================================
  炼钢合炉排产系统服务已启动
  端口: ${PORT}
  健康检查: http://localhost:${PORT}/api/health
  ============================================

  数据就绪:
  - 基地: ${bases} 个
  - 订单: ${orders} 个 (待排产: ${pendingOrders})
  - 禁配规则: ${rules} 条

  快速验证:
  - 基地列表:     curl http://localhost:${PORT}/api/bases
  - 订单列表:     curl http://localhost:${PORT}/api/orders
  - 禁配规则:     curl http://localhost:${PORT}/api/rules
  - 生成候选炉次: curl "http://localhost:${PORT}/api/heats/candidates?base_id=1"
  - 跨基地试算:   curl -X POST http://localhost:${PORT}/api/heats/candidates/cross-base -H "Content-Type: application/json" -d '{"order_ids":[1,2,3,4,5]}'
  - 总览统计:     curl http://localhost:${PORT}/api/stats/overview
  - 被拒原因:     curl http://localhost:${PORT}/api/stats/reject-reasons
  - 各基地成炉率: curl http://localhost:${PORT}/api/stats/merge-rate-by-base
  - 各基地拒因:   curl http://localhost:${PORT}/api/stats/reject-reasons-by-base

  可用API:
  - GET  /api/orders              订单列表
  - GET  /api/orders/:id          订单详情
  - POST /api/orders              创建订单
  - PUT  /api/orders/:id          更新订单
  - DELETE /api/orders/:id        删除订单
  - GET  /api/orders/:id/compatibility/:otherId  两订单兼容性检查

  - GET  /api/heats/candidates    生成候选炉次
  - POST /api/heats/candidates/cross-base  跨基地试算（多基地对比）
  - POST /api/heats/candidates/confirm 确认候选炉次
  - GET  /api/heats               炉次列表
  - GET  /api/heats/:id           炉次详情
  - POST /api/heats/:id/lock      锁定炉次
  - POST /api/heats/:id/unlock    解锁炉次
  - POST /api/heats/:id/reject    否决炉次
  - POST /api/heats/:id/production 进入生产
  - POST /api/heats/:id/add-order 添加订单
  - POST /api/heats/:id/remove-order 移除订单

  - GET  /api/stats/overview      总览统计
  - GET  /api/stats/merge-rate    成炉率统计
  - GET  /api/stats/merge-rate-by-base  各基地成炉率对比
  - GET  /api/stats/surplus       余量统计
  - GET  /api/stats/reject-reasons 被拒原因分布
  - GET  /api/stats/reject-reasons-by-base  各基地拒绝原因分布
  - GET  /api/stats/base-pressure 基地承接压力
  - GET  /api/stats/steel-grade-distribution 钢种分布

  - GET  /api/bases               基地列表
  - GET  /api/bases/:id           基地详情

  - GET  /api/rules               禁配规则列表
  - POST /api/rules               创建禁配规则
  `);
});

module.exports = app;
