const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', (req, res) => {
  const { status } = req.query;
  
  let where = [];
  let params = [];
  
  if (status) { where.push('status = ?'); params.push(status); }
  
  const whereSql = where.length > 0 ? 'WHERE ' + where.join(' AND ') : '';
  
  const bases = db.prepare(
    `SELECT b.*,
      (SELECT COUNT(*) FROM orders o WHERE o.status = 'pending' AND o.base_id = b.id) as pending_orders,
      (SELECT COALESCE(SUM(weight), 0) FROM orders o WHERE o.status = 'pending' AND o.base_id = b.id) as pending_weight,
      (SELECT COUNT(*) FROM heats h WHERE h.status IN ('candidate','locked') AND h.base_id = b.id) as candidate_heats
     FROM bases b
     ${whereSql}
     ORDER BY b.id ASC`
  ).all(...params);
  
  bases.forEach(b => {
    b.pending_weight = Math.round(b.pending_weight);
  });
  
  res.json(bases);
});

router.get('/:id', (req, res) => {
  const base = db.prepare('SELECT * FROM bases WHERE id = ?').get(req.params.id);
  if (!base) return res.status(404).json({ error: '基地不存在' });
  
  const pendingOrders = db.prepare(
    `SELECT COUNT(*) as count, COALESCE(SUM(weight), 0) as weight
     FROM orders WHERE status = 'pending' AND base_id = ?`
  ).get(req.params.id);
  
  const heats = db.prepare(
    `SELECT status, COUNT(*) as count, COALESCE(SUM(target_weight), 0) as weight
     FROM heats WHERE base_id = ?
     GROUP BY status`
  ).all(req.params.id);
  
  res.json({
    ...base,
    pending_orders: pendingOrders.count,
    pending_weight: Math.round(pendingOrders.weight),
    heats_summary: heats
  });
});

router.post('/', (req, res) => {
  const { name, location, capacity_ton, min_tap_ton, max_tap_ton } = req.body;
  
  if (!name) return res.status(400).json({ error: '基地名称必填' });
  
  const info = db.prepare(
    `INSERT INTO bases (name, location, capacity_ton, min_tap_ton, max_tap_ton)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    name,
    location || '',
    capacity_ton || 300,
    min_tap_ton || 240,
    max_tap_ton || 320
  );
  
  res.status(201).json({ id: info.lastInsertRowid, message: '基地创建成功' });
});

router.put('/:id', (req, res) => {
  const base = db.prepare('SELECT * FROM bases WHERE id = ?').get(req.params.id);
  if (!base) return res.status(404).json({ error: '基地不存在' });
  
  const { name, location, capacity_ton, min_tap_ton, max_tap_ton, status } = req.body;
  
  db.prepare(
    `UPDATE bases SET
      name = COALESCE(?, name),
      location = COALESCE(?, location),
      capacity_ton = COALESCE(?, capacity_ton),
      min_tap_ton = COALESCE(?, min_tap_ton),
      max_tap_ton = COALESCE(?, max_tap_ton),
      status = COALESCE(?, status)
     WHERE id = ?`
  ).run(
    name, location, capacity_ton, min_tap_ton, max_tap_ton, status,
    req.params.id
  );
  
  res.json({ message: '基地更新成功' });
});

module.exports = router;
