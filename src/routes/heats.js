const express = require("express");
const router = express.Router();
const db = require("../db");
const {
  generateCandidates,
  createHeatFromCandidate,
  runCompatibilityChecks,
  crossBaseTrial,
  recordCombinationRejection,
  REJECT_CATEGORIES,
} = require("../services/mergeService");

router.get("/candidates", (req, res) => {
  const { base_id } = req.query;

  if (!base_id) {
    return res.status(400).json({ error: "请指定基地ID" });
  }

  try {
    const candidates = generateCandidates(Number(base_id));
    res.json({
      base_id: Number(base_id),
      count: candidates.filter((c) => c.orders.length > 0).length,
      candidates,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post("/candidates/cross-base", (req, res) => {
  const { order_ids, base_ids } = req.body;

  if (!order_ids || !Array.isArray(order_ids) || order_ids.length === 0) {
    return res
      .status(400)
      .json({ error: "请提供 order_ids 数组（要试算的订单ID列表）" });
  }

  try {
    const result = crossBaseTrial(
      order_ids.map(Number),
      base_ids && Array.isArray(base_ids) ? base_ids.map(Number) : null,
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get("/candidates/check-compatibility", (req, res) => {
  const { order_ids, base_id } = req.query;

  if (!order_ids || !base_id) {
    return res.status(400).json({ error: "请提供order_ids和base_id" });
  }

  const orderIdList = order_ids.split(",").map(Number);
  const orders = db
    .prepare(
      `SELECT * FROM orders WHERE id IN (${orderIdList.map(() => "?").join(",")})`,
    )
    .all(...orderIdList);

  if (orders.length !== orderIdList.length) {
    return res.status(404).json({ error: "部分订单不存在" });
  }

  const base = db.prepare("SELECT * FROM bases WHERE id = ?").get(base_id);
  if (!base) return res.status(404).json({ error: "基地不存在" });

  const result = runCompatibilityChecks(orders, base);

  orders.forEach((o) => {
    o.compositions = db
      .prepare(
        "SELECT element, min_val, max_val FROM composition_specs WHERE order_id = ?",
      )
      .all(o.id);
  });

  res.json({
    orders,
    base,
    compatibility: result,
  });
});

router.post("/candidates/confirm", (req, res) => {
  const { candidate, operator = "system" } = req.body;

  if (!candidate || !candidate.orders || candidate.orders.length === 0) {
    return res.status(400).json({ error: "候选组合无效" });
  }

  try {
    const heatId = createHeatFromCandidate(candidate, operator);
    res.status(201).json({ heat_id: heatId, message: "炉次创建成功" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/", (req, res) => {
  const { status, base_id, page = 1, page_size = 20 } = req.query;

  let where = [];
  let params = [];

  if (status) {
    where.push("h.status = ?");
    params.push(status);
  }
  if (base_id) {
    where.push("h.base_id = ?");
    params.push(Number(base_id));
  }

  const whereSql = where.length > 0 ? "WHERE " + where.join(" AND ") : "";

  const total = db
    .prepare(`SELECT COUNT(*) as c FROM heats h ${whereSql}`)
    .get(...params).c;

  const offset = (page - 1) * page_size;
  const heats = db
    .prepare(
      `SELECT h.*, b.name as base_name, 
      (SELECT COUNT(*) FROM heat_orders ho WHERE ho.heat_id = h.id) as order_count,
      (SELECT SUM(allocated_weight) FROM heat_orders ho WHERE ho.heat_id = h.id) as total_weight
     FROM heats h
     LEFT JOIN bases b ON h.base_id = b.id
     ${whereSql}
     ORDER BY h.created_at DESC
     LIMIT ? OFFSET ?`,
    )
    .all(...params, Number(page_size), offset);

  res.json({
    total,
    page: Number(page),
    page_size: Number(page_size),
    data: heats,
  });
});

router.get("/:id", (req, res) => {
  const heat = db
    .prepare(
      `SELECT h.*, b.name as base_name, b.capacity_ton, b.min_tap_ton, b.max_tap_ton
     FROM heats h
     LEFT JOIN bases b ON h.base_id = b.id
     WHERE h.id = ?`,
    )
    .get(req.params.id);

  if (!heat) return res.status(404).json({ error: "炉次不存在" });

  heat.orders = db
    .prepare(
      `SELECT ho.allocated_weight, o.* 
     FROM heat_orders ho
     JOIN orders o ON ho.order_id = o.id
     WHERE ho.heat_id = ?
     ORDER BY o.customer_priority DESC`,
    )
    .all(req.params.id);

  heat.orders.forEach((o) => {
    o.compositions = db
      .prepare(
        "SELECT element, min_val, max_val FROM composition_specs WHERE order_id = ?",
      )
      .all(o.id);
  });

  heat.surplus = (heat.max_tap_ton - heat.target_weight).toFixed(1);
  heat.utilization =
    ((heat.target_weight / heat.capacity_ton) * 100).toFixed(1) + "%";

  const categoryLabels = {
    manual_reject: "人工否决",
    system_incompatibility: "系统不兼容",
    delivery_conflict: "交期冲突",
  };

  if (heat.status === "rejected") {
    heat.reject_category = heat.reject_category || "manual_reject";
    heat.reject_category_label =
      categoryLabels[heat.reject_category] || heat.reject_category;
  }

  heat.combination_rejections = db
    .prepare(
      `SELECT order_ids, reject_category, reject_reason, rejected_by, rejected_at
     FROM combination_rejections
     WHERE heat_id = ?
     ORDER BY rejected_at DESC`,
    )
    .all(req.params.id);

  heat.combination_rejections.forEach((r) => {
    r.order_ids = r.order_ids.split(",").map(Number);
    r.reject_category_label =
      categoryLabels[r.reject_category] || r.reject_category;
  });

  res.json(heat);
});

router.post("/:id/lock", (req, res) => {
  const { operator = "engineer" } = req.body;

  const heat = db
    .prepare("SELECT * FROM heats WHERE id = ?")
    .get(req.params.id);
  if (!heat) return res.status(404).json({ error: "炉次不存在" });

  if (heat.status === "rejected") {
    return res.status(400).json({ error: "已否决的炉次不能锁定" });
  }

  db.prepare(
    `UPDATE heats SET status = 'locked', locked_by = ?, locked_at = datetime('now')
     WHERE id = ?`,
  ).run(operator, req.params.id);

  res.json({ message: "炉次已锁定，工程师确认生产" });
});

router.post("/:id/unlock", (req, res) => {
  const heat = db
    .prepare("SELECT * FROM heats WHERE id = ?")
    .get(req.params.id);
  if (!heat) return res.status(404).json({ error: "炉次不存在" });

  if (heat.status !== "locked") {
    return res.status(400).json({ error: "只有锁定状态的炉次才能解锁" });
  }

  db.prepare(
    `UPDATE heats SET status = 'candidate', locked_by = NULL, locked_at = NULL
     WHERE id = ?`,
  ).run(req.params.id);

  res.json({ message: "炉次已解锁，返回候选状态" });
});

router.post("/:id/reject", (req, res) => {
  const { reason, category, operator = "engineer" } = req.body;

  if (!reason) return res.status(400).json({ error: "请提供否决原因" });

  const validCategories = Object.values(REJECT_CATEGORIES);
  const rejectCategory = validCategories.includes(category)
    ? category
    : REJECT_CATEGORIES.MANUAL_REJECT;

  const heat = db
    .prepare("SELECT * FROM heats WHERE id = ?")
    .get(req.params.id);
  if (!heat) return res.status(404).json({ error: "炉次不存在" });

  if (heat.status === "production") {
    return res.status(400).json({ error: "生产中的炉次不能否决" });
  }

  const heatOrders = db
    .prepare("SELECT order_id FROM heat_orders WHERE heat_id = ?")
    .all(req.params.id);
  const orderIds = heatOrders.map((ho) => ho.order_id);

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE heats SET status = 'rejected', rejected_by = ?, rejected_reason = ?, 
        reject_category = ?, rejected_at = datetime('now')
       WHERE id = ?`,
    ).run(operator, reason, rejectCategory, req.params.id);

    db.prepare(
      `UPDATE orders SET status = 'pending', updated_at = datetime('now')
       WHERE id IN (SELECT order_id FROM heat_orders WHERE heat_id = ?)`,
    ).run(req.params.id);

    if (orderIds.length >= 2) {
      recordCombinationRejection(
        req.params.id,
        orderIds,
        rejectCategory,
        reason,
        operator,
      );
    }
  });

  tx();
  res.json({
    message: "炉次已否决，订单返回待排产",
    reject_category: rejectCategory,
  });
});

router.post("/:id/production", (req, res) => {
  const heat = db
    .prepare("SELECT * FROM heats WHERE id = ?")
    .get(req.params.id);
  if (!heat) return res.status(404).json({ error: "炉次不存在" });

  if (heat.status !== "locked") {
    return res.status(400).json({ error: "只有锁定状态的炉次才能进入生产" });
  }

  db.prepare(
    `UPDATE heats SET status = 'production'
     WHERE id = ?`,
  ).run(req.params.id);

  db.prepare(
    `UPDATE orders SET status = 'production', updated_at = datetime('now')
     WHERE id IN (SELECT order_id FROM heat_orders WHERE heat_id = ?)`,
  ).run(req.params.id);

  res.json({ message: "炉次已进入生产状态" });
});

router.delete("/:id", (req, res) => {
  const heat = db
    .prepare("SELECT * FROM heats WHERE id = ?")
    .get(req.params.id);
  if (!heat) return res.status(404).json({ error: "炉次不存在" });

  if (heat.status === "production") {
    return res.status(400).json({ error: "生产中的炉次不能删除" });
  }

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE orders SET status = 'pending', updated_at = datetime('now')
       WHERE id IN (SELECT order_id FROM heat_orders WHERE heat_id = ?)`,
    ).run(req.params.id);

    db.prepare("DELETE FROM heat_orders WHERE heat_id = ?").run(req.params.id);
    db.prepare("DELETE FROM heats WHERE id = ?").run(req.params.id);
  });

  tx();
  res.json({ message: "炉次已删除" });
});

router.post("/:id/add-order", (req, res) => {
  const { order_id } = req.body;

  const heat = db
    .prepare("SELECT * FROM heats WHERE id = ?")
    .get(req.params.id);
  if (!heat) return res.status(404).json({ error: "炉次不存在" });

  if (heat.status !== "candidate") {
    return res.status(400).json({ error: "只能向候选状态的炉次添加订单" });
  }

  const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(order_id);
  if (!order) return res.status(404).json({ error: "订单不存在" });
  if (order.status !== "pending") {
    return res.status(400).json({ error: "订单不是待排产状态" });
  }

  const existingOrders = db
    .prepare(
      `SELECT o.* FROM heat_orders ho JOIN orders o ON ho.order_id = o.id WHERE ho.heat_id = ?`,
    )
    .all(req.params.id);

  const base = db.prepare("SELECT * FROM bases WHERE id = ?").get(heat.base_id);
  const allOrders = [...existingOrders, order];
  const totalWeight = allOrders.reduce((s, o) => s + o.weight, 0);

  if (totalWeight > base.max_tap_ton) {
    return res.status(400).json({
      error: "加入后总重量超出炉次上限",
      current_weight: totalWeight - order.weight,
      max_weight: base.max_tap_ton,
    });
  }

  const checks = runCompatibilityChecks(allOrders, base);
  if (!checks.overall.compatible) {
    return res.status(400).json({
      error: "兼容性检查未通过",
      reasons: checks.overall.reasons,
    });
  }

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO heat_orders (heat_id, order_id, allocated_weight) VALUES (?, ?, ?)`,
    ).run(req.params.id, order_id, order.weight);

    db.prepare(
      `UPDATE orders SET status = 'scheduled', updated_at = datetime('now') WHERE id = ?`,
    ).run(order_id);

    db.prepare(
      `UPDATE heats SET target_weight = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(totalWeight, req.params.id);
  });

  tx();
  res.json({ message: "订单已加入炉次", total_weight: totalWeight });
});

router.post("/:id/remove-order", (req, res) => {
  const { order_id } = req.body;

  const heat = db
    .prepare("SELECT * FROM heats WHERE id = ?")
    .get(req.params.id);
  if (!heat) return res.status(404).json({ error: "炉次不存在" });

  if (heat.status !== "candidate") {
    return res.status(400).json({ error: "只能从候选状态的炉次移除订单" });
  }

  const heatOrder = db
    .prepare("SELECT * FROM heat_orders WHERE heat_id = ? AND order_id = ?")
    .get(req.params.id, order_id);

  if (!heatOrder) return res.status(404).json({ error: "订单不在该炉次中" });

  const tx = db.transaction(() => {
    db.prepare(
      "DELETE FROM heat_orders WHERE heat_id = ? AND order_id = ?",
    ).run(req.params.id, order_id);

    db.prepare(
      `UPDATE orders SET status = 'pending', updated_at = datetime('now') WHERE id = ?`,
    ).run(order_id);

    const newTotal = db
      .prepare(
        "SELECT COALESCE(SUM(allocated_weight), 0) as w FROM heat_orders WHERE heat_id = ?",
      )
      .get(req.params.id).w;

    db.prepare(`UPDATE heats SET target_weight = ? WHERE id = ?`).run(
      newTotal,
      req.params.id,
    );
  });

  tx();
  res.json({ message: "订单已从炉次移除" });
});

module.exports = router;
