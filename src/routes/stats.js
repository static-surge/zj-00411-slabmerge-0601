const express = require("express");
const router = express.Router();
const db = require("../db");

router.get("/overview", (req, res) => {
  const totalOrders = db.prepare("SELECT COUNT(*) as c FROM orders").get().c;
  const pendingOrders = db
    .prepare("SELECT COUNT(*) as c FROM orders WHERE status = 'pending'")
    .get().c;
  const scheduledOrders = db
    .prepare("SELECT COUNT(*) as c FROM orders WHERE status = 'scheduled'")
    .get().c;
  const productionOrders = db
    .prepare("SELECT COUNT(*) as c FROM orders WHERE status = 'production'")
    .get().c;

  const totalHeats = db.prepare("SELECT COUNT(*) as c FROM heats").get().c;
  const candidateHeats = db
    .prepare("SELECT COUNT(*) as c FROM heats WHERE status = 'candidate'")
    .get().c;
  const lockedHeats = db
    .prepare("SELECT COUNT(*) as c FROM heats WHERE status = 'locked'")
    .get().c;
  const productionHeats = db
    .prepare("SELECT COUNT(*) as c FROM heats WHERE status = 'production'")
    .get().c;

  const pendingWeight = db
    .prepare(
      "SELECT COALESCE(SUM(weight), 0) as w FROM orders WHERE status = 'pending'",
    )
    .get().w;

  const mergeRate =
    totalOrders > 0
      ? Math.round(((totalOrders - pendingOrders) / totalOrders) * 1000) / 10
      : 0;

  res.json({
    orders: {
      total: totalOrders,
      pending: pendingOrders,
      scheduled: scheduledOrders,
      production: productionOrders,
      pending_weight: Math.round(pendingWeight),
    },
    heats: {
      total: totalHeats,
      candidate: candidateHeats,
      locked: lockedHeats,
      production: productionHeats,
    },
    merge_rate: mergeRate,
  });
});

router.get("/merge-rate", (req, res) => {
  const { base_id, steel_grade } = req.query;

  let where = ["1=1"];
  let params = [];

  if (base_id) {
    where.push("o.base_id = ?");
    params.push(Number(base_id));
  }
  if (steel_grade) {
    where.push("o.steel_grade LIKE ?");
    params.push("%" + steel_grade + "%");
  }

  const whereSql = where.join(" AND ");

  const stats = db
    .prepare(
      `SELECT 
      COUNT(*) as total_orders,
      SUM(CASE WHEN o.status != 'pending' THEN 1 ELSE 0 END) as merged_orders,
      SUM(CASE WHEN o.status != 'pending' THEN o.weight ELSE 0 END) as merged_weight,
      SUM(o.weight) as total_weight
     FROM orders o
     WHERE ${whereSql}`,
    )
    .get(...params);

  const orderMergeRate =
    stats.total_orders > 0
      ? Math.round((stats.merged_orders / stats.total_orders) * 1000) / 10
      : 0;
  const weightMergeRate =
    stats.total_weight > 0
      ? Math.round((stats.merged_weight / stats.total_weight) * 1000) / 10
      : 0;

  const smallBatchOrders = db
    .prepare(
      `SELECT COUNT(*) as c FROM orders o 
     WHERE o.weight < 100 AND ${whereSql}`,
    )
    .get(...params).c;

  const smallBatchMerged = db
    .prepare(
      `SELECT COUNT(*) as c FROM orders o 
     WHERE o.weight < 100 AND o.status != 'pending' AND ${whereSql}`,
    )
    .get(...params).c;

  const smallBatchRate =
    smallBatchOrders > 0
      ? Math.round((smallBatchMerged / smallBatchOrders) * 1000) / 10
      : 0;

  res.json({
    total_orders: stats.total_orders,
    merged_orders: stats.merged_orders,
    total_weight: Math.round(stats.total_weight),
    merged_weight: Math.round(stats.merged_weight),
    order_merge_rate: orderMergeRate,
    weight_merge_rate: weightMergeRate,
    small_batch: {
      total: smallBatchOrders,
      merged: smallBatchMerged,
      merge_rate: smallBatchRate,
    },
  });
});

router.get("/surplus", (req, res) => {
  const { base_id } = req.query;

  let where = ["h.status != ?"];
  let params = ["rejected"];

  if (base_id) {
    where.push("h.base_id = ?");
    params.push(Number(base_id));
  }

  const whereSql = where.join(" AND ");

  const heats = db
    .prepare(
      `SELECT h.*, b.name as base_name, b.max_tap_ton, b.capacity_ton,
      (SELECT COUNT(*) FROM heat_orders ho WHERE ho.heat_id = h.id) as order_count,
      (SELECT SUM(allocated_weight) FROM heat_orders ho WHERE ho.heat_id = h.id) as total_weight
     FROM heats h
     JOIN bases b ON h.base_id = b.id
     WHERE ${whereSql}
     ORDER BY h.created_at DESC`,
    )
    .all(...params);

  const heatsWithSurplus = heats.map((h) => {
    const surplus = h.max_tap_ton - h.total_weight;
    const utilization = (h.total_weight / h.capacity_ton) * 100;
    return {
      heat_id: h.id,
      heat_no: h.heat_no,
      base_name: h.base_name,
      steel_grade: h.steel_grade,
      total_weight: Math.round(h.total_weight),
      max_tap_ton: h.max_tap_ton,
      surplus: Math.round(surplus * 10) / 10,
      utilization: Math.round(utilization * 10) / 10,
      order_count: h.order_count,
      status: h.status,
    };
  });

  const avgSurplus =
    heatsWithSurplus.length > 0
      ? Math.round(
          (heatsWithSurplus.reduce((s, h) => s + h.surplus, 0) /
            heatsWithSurplus.length) *
            10,
        ) / 10
      : 0;

  const avgUtilization =
    heatsWithSurplus.length > 0
      ? Math.round(
          (heatsWithSurplus.reduce((s, h) => s + h.utilization, 0) /
            heatsWithSurplus.length) *
            10,
        ) / 10
      : 0;

  res.json({
    total_heats: heatsWithSurplus.length,
    avg_surplus: avgSurplus,
    avg_utilization: avgUtilization,
    heats: heatsWithSurplus,
  });
});

router.get("/reject-reasons", (req, res) => {
  const { base_id } = req.query;

  const categoryLabels = {
    manual_reject: "人工否决",
    system_incompatibility: "系统不兼容",
    delivery_conflict: "交期冲突",
  };

  const reasonLabels = {
    composition: "成分区间不兼容",
    steel_grade: "钢种互斥",
    rolling_route: "轧制路径不同",
    heat_treatment: "热处理要求不同",
    delivery_window: "交期跨度超限制",
    base: "分属不同基地",
    oversize: "单重超炉次上限",
    too_small: "单重过小",
    insufficient_volume: "同钢种总量不足",
    high_incompatibility: "兼容性差",
    unknown: "其他原因",
  };

  let where = ["rejected = 1"];
  let params = [];

  if (base_id) {
    where.push(`order_id IN (SELECT id FROM orders WHERE base_id = ?)`);
    params.push(Number(base_id));
  }

  const whereSql = where.join(" AND ");

  const reasons = db
    .prepare(
      `SELECT reject_reason, reject_category, COUNT(*) as count, reject_detail
     FROM merge_attempts
     WHERE ${whereSql}
     GROUP BY reject_reason, reject_category
     ORDER BY count DESC`,
    )
    .all(...params);

  const categoryStats = {};
  Object.keys(categoryLabels).forEach((cat) => {
    categoryStats[cat] = { label: categoryLabels[cat], count: 0, reasons: [] };
  });

  const distribution = reasons.map((r) => {
    const cat = r.reject_category || "system_incompatibility";
    const entry = {
      code: r.reject_reason,
      label: reasonLabels[r.reject_reason] || r.reject_reason,
      category: cat,
      category_label: categoryLabels[cat] || cat,
      count: r.count,
    };
    if (categoryStats[cat]) {
      categoryStats[cat].count += r.count;
      categoryStats[cat].reasons.push(entry);
    }
    return entry;
  });

  const totalRejects = distribution.reduce((s, d) => s + d.count, 0);
  distribution.forEach((d) => {
    d.percentage =
      totalRejects > 0 ? Math.round((d.count / totalRejects) * 1000) / 10 : 0;
  });

  Object.keys(categoryStats).forEach((cat) => {
    const cs = categoryStats[cat];
    cs.percentage =
      totalRejects > 0 ? Math.round((cs.count / totalRejects) * 1000) / 10 : 0;
  });

  let heatWhere = ["status = 'rejected'"];
  let heatParams = [];
  if (base_id) {
    heatWhere.push("base_id = ?");
    heatParams.push(Number(base_id));
  }
  const heatWhereSql = heatWhere.join(" AND ");

  const heatRejects = db
    .prepare(
      `SELECT rejected_reason as reason, reject_category, COUNT(*) as count
     FROM heats
     WHERE ${heatWhereSql}
     GROUP BY rejected_reason, reject_category
     ORDER BY count DESC`,
    )
    .all(...heatParams);

  heatRejects.forEach((hr) => {
    hr.category_label =
      categoryLabels[hr.reject_category] || hr.reject_category || "人工否决";
  });

  const combinationRejectionStats = db
    .prepare(
      `SELECT reject_category, COUNT(*) as count
     FROM combination_rejections
     GROUP BY reject_category
     ORDER BY count DESC`,
    )
    .all();

  combinationRejectionStats.forEach((cr) => {
    cr.category_label =
      categoryLabels[cr.reject_category] || cr.reject_category;
  });

  res.json({
    total_attempts: totalRejects,
    category_summary: categoryStats,
    distribution,
    heat_rejects: heatRejects,
    combination_rejection_stats: combinationRejectionStats,
    category_labels: categoryLabels,
    reason_labels: reasonLabels,
  });
});

router.get("/base-pressure", (req, res) => {
  const bases = db.prepare("SELECT * FROM bases WHERE status = 'active'").all();

  const result = bases.map((base) => {
    const pending = db
      .prepare(
        `SELECT COUNT(*) as count, COALESCE(SUM(weight), 0) as weight 
       FROM orders WHERE status = 'pending' AND base_id = ?`,
      )
      .get(base.id);

    const scheduled = db
      .prepare(
        `SELECT COUNT(*) as count, COALESCE(SUM(target_weight), 0) as weight
       FROM heats WHERE status IN ('candidate', 'locked') AND base_id = ?`,
      )
      .get(base.id);

    const production = db
      .prepare(
        `SELECT COUNT(*) as count, COALESCE(SUM(target_weight), 0) as weight
       FROM heats WHERE status = 'production' AND base_id = ?`,
      )
      .get(base.id);

    const neededHeats =
      pending.weight > 0 ? Math.ceil(pending.weight / base.capacity_ton) : 0;

    const pressureLevel = pending.weight / base.capacity_ton;
    let pressure = "low";
    if (pressureLevel > 3) pressure = "high";
    else if (pressureLevel > 1.5) pressure = "medium";

    return {
      base_id: base.id,
      base_name: base.name,
      location: base.location,
      capacity_ton: base.capacity_ton,
      min_tap_ton: base.min_tap_ton,
      max_tap_ton: base.max_tap_ton,
      pending: {
        order_count: pending.count,
        weight: Math.round(pending.weight),
      },
      candidate_heats: {
        count: scheduled.count,
        weight: Math.round(scheduled.weight),
      },
      production_heats: {
        count: production.count,
        weight: Math.round(production.weight),
      },
      estimated_heats_needed: neededHeats,
      pressure_level: pressure,
      pressure_score: Math.round(pressureLevel * 100) / 100,
    };
  });

  res.json({
    total_bases: result.length,
    bases: result,
  });
});

router.get("/merge-rate-by-base", (req, res) => {
  const bases = db
    .prepare("SELECT * FROM bases WHERE status = 'active' ORDER BY id ASC")
    .all();

  const result = bases.map((base) => {
    const stats = db
      .prepare(
        `SELECT 
        COUNT(*) as total_orders,
        SUM(CASE WHEN o.status != 'pending' THEN 1 ELSE 0 END) as merged_orders,
        SUM(CASE WHEN o.status != 'pending' THEN o.weight ELSE 0 END) as merged_weight,
        SUM(o.weight) as total_weight
       FROM orders o
       WHERE (o.base_id = ? OR o.base_id IS NULL)
         AND o.status IN ('pending', 'scheduled', 'production')`,
      )
      .get(base.id);

    const orderMergeRate =
      stats.total_orders > 0
        ? Math.round((stats.merged_orders / stats.total_orders) * 1000) / 10
        : 0;
    const weightMergeRate =
      stats.total_weight > 0
        ? Math.round((stats.merged_weight / stats.total_weight) * 1000) / 10
        : 0;

    const smallBatchOrders = db
      .prepare(
        `SELECT COUNT(*) as c FROM orders o 
       WHERE o.weight < 100 
         AND (o.base_id = ? OR o.base_id IS NULL)
         AND o.status IN ('pending', 'scheduled', 'production')`,
      )
      .get(base.id).c;

    const smallBatchMerged = db
      .prepare(
        `SELECT COUNT(*) as c FROM orders o 
       WHERE o.weight < 100 
         AND o.status != 'pending'
         AND (o.base_id = ? OR o.base_id IS NULL)`,
      )
      .get(base.id).c;

    const smallBatchRate =
      smallBatchOrders > 0
        ? Math.round((smallBatchMerged / smallBatchOrders) * 1000) / 10
        : 0;

    const heatStats = db
      .prepare(
        `SELECT status, COUNT(*) as count
       FROM heats
       WHERE base_id = ?
       GROUP BY status`,
      )
      .all(base.id);

    const heatMap = {};
    heatStats.forEach((h) => {
      heatMap[h.status] = h.count;
    });

    return {
      base_id: base.id,
      base_name: base.name,
      capacity_ton: base.capacity_ton,
      orders: {
        total: stats.total_orders,
        merged: stats.merged_orders,
        total_weight: Math.round(stats.total_weight || 0),
        merged_weight: Math.round(stats.merged_weight || 0),
        order_merge_rate: orderMergeRate,
        weight_merge_rate: weightMergeRate,
      },
      small_batch: {
        total: smallBatchOrders,
        merged: smallBatchMerged,
        merge_rate: smallBatchRate,
      },
      heats: {
        candidate: heatMap.candidate || 0,
        locked: heatMap.locked || 0,
        production: heatMap.production || 0,
        rejected: heatMap.rejected || 0,
      },
    };
  });

  res.json({
    total_bases: result.length,
    bases: result,
  });
});

router.get("/reject-reasons-by-base", (req, res) => {
  const bases = db
    .prepare("SELECT * FROM bases WHERE status = 'active' ORDER BY id ASC")
    .all();

  const categoryLabels = {
    manual_reject: "人工否决",
    system_incompatibility: "系统不兼容",
    delivery_conflict: "交期冲突",
  };

  const reasonLabels = {
    composition: "成分区间不兼容",
    steel_grade: "钢种互斥",
    rolling_route: "轧制路径不同",
    heat_treatment: "热处理要求不同",
    delivery_window: "交期跨度超限制",
    base: "分属不同基地",
    oversize: "单重超炉次上限",
    too_small: "单重过小",
    insufficient_volume: "同钢种总量不足",
    high_incompatibility: "兼容性差",
    unknown: "其他原因",
  };

  const allReasonCodes = Object.keys(reasonLabels);

  const result = bases.map((base) => {
    const reasons = db
      .prepare(
        `SELECT reject_reason, reject_category, COUNT(*) as count
       FROM merge_attempts
       WHERE rejected = 1
         AND (order_id IN (SELECT id FROM orders WHERE base_id = ?)
              OR order_id IN (SELECT id FROM orders WHERE base_id IS NULL))
       GROUP BY reject_reason, reject_category
       ORDER BY count DESC`,
      )
      .all(base.id);

    const categoryStats = {};
    Object.keys(categoryLabels).forEach((cat) => {
      categoryStats[cat] = {
        label: categoryLabels[cat],
        count: 0,
        reasons: [],
      };
    });

    const distribution = reasons.map((r) => {
      const cat = r.reject_category || "system_incompatibility";
      const entry = {
        code: r.reject_reason,
        label: reasonLabels[r.reject_reason] || r.reject_reason,
        category: cat,
        category_label: categoryLabels[cat] || cat,
        count: r.count,
      };
      if (categoryStats[cat]) {
        categoryStats[cat].count += r.count;
        categoryStats[cat].reasons.push(entry);
      }
      return entry;
    });

    const totalRejects = reasons.reduce((s, r) => s + r.count, 0);

    Object.keys(categoryStats).forEach((cat) => {
      const cs = categoryStats[cat];
      cs.percentage =
        totalRejects > 0
          ? Math.round((cs.count / totalRejects) * 1000) / 10
          : 0;
    });

    const heatRejects = db
      .prepare(
        `SELECT rejected_reason as reason, reject_category, COUNT(*) as count
       FROM heats
       WHERE status = 'rejected' AND base_id = ?
       GROUP BY rejected_reason, reject_category
       ORDER BY count DESC`,
      )
      .all(base.id);

    heatRejects.forEach((hr) => {
      hr.category_label =
        categoryLabels[hr.reject_category] || hr.reject_category || "人工否决";
    });

    return {
      base_id: base.id,
      base_name: base.name,
      total_merge_rejects: totalRejects,
      category_summary: categoryStats,
      reason_distribution: distribution,
      heat_rejects: heatRejects,
    };
  });

  res.json({
    total_bases: result.length,
    category_labels: categoryLabels,
    reason_labels: reasonLabels,
    bases: result,
  });
});

router.get("/steel-grade-distribution", (req, res) => {
  const { status } = req.query;

  let where = ["1=1"];
  let params = [];

  if (status) {
    where.push("status = ?");
    params.push(status);
  }

  const whereSql = where.join(" AND ");

  const grades = db
    .prepare(
      `SELECT steel_grade, COUNT(*) as order_count, COALESCE(SUM(weight), 0) as total_weight
     FROM orders
     WHERE ${whereSql}
     GROUP BY steel_grade
     ORDER BY total_weight DESC`,
    )
    .all(...params);

  const totalWeight = grades.reduce((s, g) => s + g.total_weight, 0);
  const totalOrders = grades.reduce((s, g) => s + g.order_count, 0);

  grades.forEach((g) => {
    g.weight_percentage =
      totalWeight > 0
        ? Math.round((g.total_weight / totalWeight) * 1000) / 10
        : 0;
    g.order_percentage =
      totalOrders > 0
        ? Math.round((g.order_count / totalOrders) * 1000) / 10
        : 0;
    g.total_weight = Math.round(g.total_weight);
  });

  res.json({
    total_orders: totalOrders,
    total_weight: Math.round(totalWeight),
    grades,
  });
});

module.exports = router;
