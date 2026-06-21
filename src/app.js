const express = require('express');
const cors = require('cors');
const path = require('path');

const ordersRouter = require('./routes/orders');
const heatsRouter = require('./routes/heats');
const statsRouter = require('./routes/stats');
const basesRouter = require('./routes/bases');
const rulesRouter = require('./routes/rules');

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'slabmerge-scheduler', version: '1.0.0' });
});

app.use('/api/orders', ordersRouter);
app.use('/api/heats', heatsRouter);
app.use('/api/stats', statsRouter);
app.use('/api/bases', basesRouter);
app.use('/api/rules', rulesRouter);

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: '服务器内部错误', detail: err.message });
});

app.use((req, res) => {
  res.status(404).json({ error: '接口不存在' });
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`
  ============================================
  炼钢合炉排产系统服务已启动
  端口: ${PORT}
  健康检查: http://localhost:${PORT}/api/health
  ============================================
  
  可用API:
  - GET  /api/orders              订单列表
  - GET  /api/orders/:id          订单详情
  - POST /api/orders              创建订单
  - PUT  /api/orders/:id          更新订单
  - DELETE /api/orders/:id        删除订单
  - GET  /api/orders/:id/compatibility/:otherId  两订单兼容性检查
  
  - GET  /api/heats/candidates    生成候选炉次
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
  - GET  /api/stats/surplus       余量统计
  - GET  /api/stats/reject-reasons 被拒原因分布
  - GET  /api/stats/base-pressure 基地承接压力
  - GET  /api/stats/steel-grade-distribution 钢种分布
  
  - GET  /api/bases               基地列表
  - GET  /api/bases/:id           基地详情
  
  - GET  /api/rules               禁配规则列表
  - POST /api/rules               创建禁配规则
  `);
});

module.exports = app;
