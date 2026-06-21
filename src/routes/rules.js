const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', (req, res) => {
  const { rule_type } = req.query;
  
  let where = [];
  let params = [];
  
  if (rule_type) { where.push('rule_type = ?'); params.push(rule_type); }
  
  const whereSql = where.length > 0 ? 'WHERE ' + where.join(' AND ') : '';
  
  const rules = db.prepare(
    `SELECT * FROM incompatibility_rules ${whereSql} ORDER BY id DESC`
  ).all(...params);
  
  res.json(rules);
});

router.post('/', (req, res) => {
  const { rule_type, steel_grade_a, steel_grade_b, description } = req.body;
  
  if (!rule_type) return res.status(400).json({ error: '规则类型必填' });
  
  const info = db.prepare(
    `INSERT INTO incompatibility_rules (rule_type, steel_grade_a, steel_grade_b, description)
     VALUES (?, ?, ?, ?)`
  ).run(
    rule_type,
    steel_grade_a || null,
    steel_grade_b || null,
    description || ''
  );
  
  res.status(201).json({ id: info.lastInsertRowid, message: '禁配规则创建成功' });
});

router.delete('/:id', (req, res) => {
  const rule = db.prepare('SELECT * FROM incompatibility_rules WHERE id = ?').get(req.params.id);
  if (!rule) return res.status(404).json({ error: '规则不存在' });
  
  db.prepare('DELETE FROM incompatibility_rules WHERE id = ?').run(req.params.id);
  res.json({ message: '规则已删除' });
});

module.exports = router;
