const express = require("express");
const router = express.Router();
const db = require("../db");

router.get("/", (req, res) => {
  const { status, base_id, steel_grade, page = 1, page_size = 20 } = req.query;

  let where = [];
  let params = [];

  if (status) {
    where.push("status = ?");
    params.push(status);
  }
  if (base_id) {
    where.push("base_id = ?");
    params.push(Number(base_id));
  }
  if (steel_grade) {
    where.push("steel_grade LIKE ?");
    params.push("%" + steel_grade + "%");
  }

  const whereSql = where.length > 0 ? "WHERE " + where.join(" AND ") : "";

  const total = db
    .prepare(`SELECT COUNT(*) as c FROM orders ${whereSql}`)
    .get(...params).c;

  const offset = (page - 1) * page_size;
  const orders = db
    .prepare(
      `SELECT o.*, b.name as base_name FROM orders o 
     LEFT JOIN bases b ON o.base_id = b.id
     ${whereSql}
     ORDER BY o.created_at DESC
     LIMIT ? OFFSET ?`,
    )
    .all(...params, Number(page_size), offset);

  orders.forEach((o) => {
    o.compositions = db
      .prepare(
        "SELECT element, min_val, max_val FROM composition_specs WHERE order_id = ?",
      )
      .all(o.id);
  });

  res.json({
    total,
    page: Number(page),
    page_size: Number(page_size),
    data: orders,
  });
});

router.get("/:id", (req, res) => {
  const order = db
    .prepare(
      `SELECT o.*, b.name as base_name FROM orders o
     LEFT JOIN bases b ON o.base_id = b.id
     WHERE o.id = ?`,
    )
    .get(req.params.id);

  if (!order) return res.status(404).json({ error: "订单不存在" });

  order.compositions = db
    .prepare(
      "SELECT element, min_val, max_val FROM composition_specs WHERE order_id = ?",
    )
    .all(order.id);

  order.incompatibilities = db
    .prepare(
      `SELECT * FROM incompatibility_rules 
     WHERE rule_type = 'steel_grade' 
       AND (steel_grade_a = ? OR steel_grade_b = ?)`,
    )
    .all(order.steel_grade, order.steel_grade);

  order.rejection_history = db
    .prepare(
      `SELECT cr.heat_id, cr.order_ids, cr.reject_category, cr.reject_reason, cr.rejected_by, cr.rejected_at,
            h.heat_no, h.status as heat_status
     FROM combination_rejections cr
     LEFT JOIN heats h ON cr.heat_id = h.id
     WHERE cr.order_ids LIKE ?
        OR cr.order_ids LIKE ?
        OR cr.order_ids LIKE ?
        OR cr.order_ids = ?
     ORDER BY cr.rejected_at DESC`,
    )
    .all(`${order.id},%`, `%,${order.id},%`, `%,${order.id}`, `${order.id}`);

  order.rejection_history.forEach((r) => {
    r.order_ids = r.order_ids.split(",").map(Number);
  });

  const categoryLabels = {
    manual_reject: "人工否决",
    system_incompatibility: "系统不兼容",
    delivery_conflict: "交期冲突",
  };
  order.rejection_history.forEach((r) => {
    r.reject_category_label =
      categoryLabels[r.reject_category] || r.reject_category;
  });

  order.merge_attempts = db
    .prepare(
      `SELECT attempt_type, reject_reason, reject_category, created_at
     FROM merge_attempts
     WHERE order_id = ? AND rejected = 1
     ORDER BY created_at DESC`,
    )
    .all(order.id);

  order.merge_attempts.forEach((m) => {
    m.reject_category_label =
      categoryLabels[m.reject_category] || m.reject_category;
  });

  res.json(order);
});

router.post("/", (req, res) => {
  const {
    order_no,
    steel_grade,
    weight,
    thickness,
    delivery_date,
    customer_name,
    customer_priority,
    rolling_route,
    heat_treatment,
    base_id,
    remark,
    compositions = [],
  } = req.body;

  if (!order_no || !steel_grade || !weight || !delivery_date) {
    return res.status(400).json({ error: "缺少必填字段" });
  }

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO orders (order_no, steel_grade, weight, thickness, delivery_date,
        customer_name, customer_priority, rolling_route, heat_treatment, base_id, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        order_no,
        steel_grade,
        weight,
        thickness || 0,
        delivery_date,
        customer_name || "",
        customer_priority || 3,
        rolling_route || "常规热轧",
        heat_treatment || null,
        base_id || null,
        remark || "",
      );

    const orderId = info.lastInsertRowid;

    compositions.forEach((c) => {
      db.prepare(
        `INSERT INTO composition_specs (order_id, element, min_val, max_val)
         VALUES (?, ?, ?, ?)`,
      ).run(orderId, c.element, c.min_val, c.max_val);
    });

    return orderId;
  });

  const orderId = tx();
  res.status(201).json({ id: orderId, message: "订单创建成功" });
});

router.put("/:id", (req, res) => {
  const {
    steel_grade,
    weight,
    thickness,
    delivery_date,
    customer_name,
    customer_priority,
    rolling_route,
    heat_treatment,
    base_id,
    remark,
    status,
    compositions,
  } = req.body;

  const order = db
    .prepare("SELECT * FROM orders WHERE id = ?")
    .get(req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE orders SET 
        steel_grade = COALESCE(?, steel_grade),
        weight = COALESCE(?, weight),
        thickness = COALESCE(?, thickness),
        delivery_date = COALESCE(?, delivery_date),
        customer_name = COALESCE(?, customer_name),
        customer_priority = COALESCE(?, customer_priority),
        rolling_route = COALESCE(?, rolling_route),
        heat_treatment = COALESCE(?, heat_treatment),
        base_id = COALESCE(?, base_id),
        remark = COALESCE(?, remark),
        status = COALESCE(?, status),
        updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      steel_grade,
      weight,
      thickness,
      delivery_date,
      customer_name,
      customer_priority,
      rolling_route,
      heat_treatment,
      base_id,
      remark,
      status,
      req.params.id,
    );

    if (compositions && Array.isArray(compositions)) {
      db.prepare("DELETE FROM composition_specs WHERE order_id = ?").run(
        req.params.id,
      );
      compositions.forEach((c) => {
        db.prepare(
          `INSERT INTO composition_specs (order_id, element, min_val, max_val)
           VALUES (?, ?, ?, ?)`,
        ).run(req.params.id, c.element, c.min_val, c.max_val);
      });
    }
  });

  tx();
  res.json({ message: "订单更新成功" });
});

router.delete("/:id", (req, res) => {
  const order = db
    .prepare("SELECT * FROM orders WHERE id = ?")
    .get(req.params.id);
  if (!order) return res.status(404).json({ error: "订单不存在" });

  if (order.status !== "pending") {
    return res.status(400).json({ error: "非待排产状态的订单不能删除" });
  }

  const tx = db.transaction(() => {
    db.prepare("DELETE FROM composition_specs WHERE order_id = ?").run(
      req.params.id,
    );
    db.prepare("DELETE FROM merge_attempts WHERE order_id = ?").run(
      req.params.id,
    );
    db.prepare("DELETE FROM orders WHERE id = ?").run(req.params.id);
  });

  tx();
  res.json({ message: "订单删除成功" });
});

router.get("/:id/compatibility/:otherId", (req, res) => {
  const { runCompatibilityChecks } = require("../services/mergeService");

  const orders = db
    .prepare("SELECT * FROM orders WHERE id IN (?, ?)")
    .all(req.params.id, req.params.otherId);

  if (orders.length < 2) return res.status(404).json({ error: "订单不存在" });

  const base = db
    .prepare("SELECT * FROM bases WHERE id = ?")
    .get(orders[0].base_id || 1);
  const result = runCompatibilityChecks(orders, base);

  res.json(result);
});

module.exports = router;
