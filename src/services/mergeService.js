const db = require("../db");

const ELEMENTS = [
  "C",
  "Si",
  "Mn",
  "P",
  "S",
  "Cr",
  "Ni",
  "Mo",
  "V",
  "W",
  "Al",
  "Ti",
  "Nb",
  "B",
  "Cu",
];

const REJECT_CATEGORIES = {
  MANUAL_REJECT: "manual_reject",
  SYSTEM_INCOMPATIBILITY: "system_incompatibility",
  DELIVERY_CONFLICT: "delivery_conflict",
};

function classifyRejectReason(reasonType) {
  if (reasonType === "delivery_window")
    return REJECT_CATEGORIES.DELIVERY_CONFLICT;
  if (
    [
      "composition",
      "steel_grade",
      "rolling_route",
      "heat_treatment",
      "base",
    ].includes(reasonType)
  ) {
    return REJECT_CATEGORIES.SYSTEM_INCOMPATIBILITY;
  }
  return REJECT_CATEGORIES.SYSTEM_INCOMPATIBILITY;
}

function recordCombinationRejection(
  heatId,
  orderIds,
  category,
  reason,
  operator,
) {
  const sortedIds = [...orderIds].sort((a, b) => a - b);
  db.prepare(
    `INSERT INTO combination_rejections (heat_id, order_ids, reject_category, reject_reason, rejected_by)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    heatId,
    sortedIds.join(","),
    category,
    reason || "",
    operator || "system",
  );
}

function isCombinationRejected(orderIds, baseId) {
  const sortedIds = [...orderIds].sort((a, b) => a - b);
  const key = sortedIds.join(",");

  const exact = db
    .prepare(
      "SELECT id FROM combination_rejections WHERE order_ids = ? LIMIT 1",
    )
    .get(key);
  if (exact) return true;

  const subsets = db
    .prepare("SELECT order_ids FROM combination_rejections")
    .all();

  for (const row of subsets) {
    const rejectedIds = row.order_ids.split(",").map(Number);
    if (
      rejectedIds.length >= 2 &&
      rejectedIds.every((id) => sortedIds.includes(id))
    ) {
      return true;
    }
  }

  return false;
}

function getOrderCompositions(orderIds) {
  const placeholders = orderIds.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT order_id, element, min_val, max_val FROM composition_specs 
     WHERE order_id IN (${placeholders})`,
    )
    .all(...orderIds);

  const map = {};
  rows.forEach((r) => {
    if (!map[r.order_id]) map[r.order_id] = {};
    map[r.order_id][r.element] = { min: r.min_val, max: r.max_val };
  });
  return map;
}

function getIncompatibilityRules() {
  return db.prepare("SELECT * FROM incompatibility_rules").all();
}

function checkCompositionCompatibility(orderIds) {
  const compMap = getOrderCompositions(orderIds);
  const allElements = new Set();
  Object.values(compMap).forEach((comp) => {
    Object.keys(comp).forEach((e) => allElements.add(e));
  });

  const overlaps = {};
  const conflicts = [];

  allElements.forEach((elem) => {
    let globalMin = -Infinity;
    let globalMax = Infinity;

    orderIds.forEach((oid) => {
      const c = compMap[oid];
      if (c && c[elem]) {
        if (c[elem].min > globalMin) globalMin = c[elem].min;
        if (c[elem].max < globalMax) globalMax = c[elem].max;
      }
    });

    if (globalMin > globalMax) {
      conflicts.push({
        element: elem,
        reason: `成分区间无交集：下限${globalMin}% > 上限${globalMax}%`,
        details: orderIds.map((oid) => {
          const c = compMap[oid]?.[elem];
          return { order_id: oid, range: c ? `${c.min}~${c.max}%` : "未限定" };
        }),
      });
    } else {
      overlaps[elem] = { min: globalMin, max: globalMax };
    }
  });

  return { compatible: conflicts.length === 0, conflicts, overlaps };
}

function checkSteelGradeIncompatibility(orders) {
  const rules = getIncompatibilityRules();
  const steelGrades = [...new Set(orders.map((o) => o.steel_grade))];
  const conflicts = [];

  if (steelGrades.length <= 1) return { compatible: true, conflicts };

  rules
    .filter((r) => r.rule_type === "steel_grade")
    .forEach((rule) => {
      const hasA = orders.some((o) => o.steel_grade === rule.steel_grade_a);
      const hasB = orders.some((o) => o.steel_grade === rule.steel_grade_b);
      if (hasA && hasB) {
        conflicts.push({
          type: "steel_grade",
          grade_a: rule.steel_grade_a,
          grade_b: rule.steel_grade_b,
          description: rule.description,
        });
      }
    });

  return { compatible: conflicts.length === 0, conflicts };
}

function checkRollingRoute(orders) {
  const routes = [
    ...new Set(orders.map((o) => o.rolling_route).filter(Boolean)),
  ];
  return {
    compatible: routes.length <= 1,
    routes,
    conflict:
      routes.length > 1
        ? `存在${routes.length}种轧制路径：${routes.join("、")}`
        : null,
  };
}

function checkHeatTreatment(orders) {
  const treatments = [
    ...new Set(orders.map((o) => o.heat_treatment).filter(Boolean)),
  ];
  return {
    compatible: treatments.length <= 1,
    treatments,
    conflict:
      treatments.length > 1
        ? `存在${treatments.length}种热处理要求：${treatments.join("、")}`
        : null,
  };
}

function checkDeliveryWindow(orders, maxSpanDays = 30) {
  const dates = orders
    .map((o) => new Date(o.delivery_date).getTime())
    .sort((a, b) => a - b);
  const spanDays = (dates[dates.length - 1] - dates[0]) / (1000 * 60 * 60 * 24);
  return {
    compatible: spanDays <= maxSpanDays,
    earliestDate: new Date(dates[0]).toISOString().split("T")[0],
    latestDate: new Date(dates[dates.length - 1]).toISOString().split("T")[0],
    spanDays: Math.round(spanDays),
    maxAllowed: maxSpanDays,
    conflict:
      spanDays > maxSpanDays
        ? `交期跨度${Math.round(spanDays)}天超过${maxSpanDays}天限制`
        : null,
  };
}

function checkBaseCompatibility(orders) {
  const baseIds = [...new Set(orders.map((o) => o.base_id).filter(Boolean))];
  return {
    compatible: baseIds.length <= 1,
    base_ids: baseIds,
    conflict: baseIds.length > 1 ? "订单分属不同基地" : null,
  };
}

function calculateCost(orders, base, overlaps) {
  const totalWeight = orders.reduce((s, o) => s + o.weight, 0);
  const baseCostPerTon = 4500;
  const alloyCost = calculateAlloyCost(overlaps);
  const premium = calculateGradePremium(orders);
  const costPerTon = baseCostPerTon + alloyCost + premium;
  const estimatedCost = totalWeight * costPerTon;
  const surplus = base.max_tap_ton - totalWeight;
  const utilization = totalWeight / base.capacity_ton;

  return {
    totalWeight,
    estimatedCost: Math.round(estimatedCost),
    costPerTon: Math.round(costPerTon),
    surplus: Math.round(surplus * 10) / 10,
    utilization: Math.round(utilization * 1000) / 10,
  };
}

function calculateAlloyCost(overlaps) {
  const prices = {
    Cr: 120,
    Ni: 180,
    Mo: 350,
    V: 280,
    W: 320,
    Ti: 150,
    Nb: 260,
    B: 80,
    Cu: 60,
    Si: 25,
    Mn: 30,
  };
  let cost = 0;
  Object.entries(overlaps).forEach(([elem, range]) => {
    if (prices[elem] && isFinite(range.max)) {
      cost += range.max * prices[elem];
    }
  });
  return cost;
}

function calculateGradePremium(orders) {
  const grades = new Set(orders.map((o) => o.steel_grade));
  let premium = 0;
  grades.forEach((g) => {
    if (g.includes("不锈钢")) premium += 800;
    if (g.includes("模具钢")) premium += 600;
    if (g.includes("轴承钢")) premium += 500;
    if (g.includes("弹簧钢")) premium += 300;
    if (g.includes("合金钢")) premium += 400;
  });
  return premium;
}

function assessRisk(checks, costInfo) {
  const risks = [];
  let level = "low";

  if (costInfo.surplus > 50) {
    risks.push(`余量较大（${costInfo.surplus}吨），成材率偏低`);
    level = "medium";
  }

  if (checks.delivery.spanDays > 20) {
    risks.push(`交期跨度达${checks.delivery.spanDays}天，需平衡生产节奏`);
    if (level === "low") level = "medium";
  }

  const gradeCount = new Set(checks.orders?.map((o) => o.steel_grade)).size;
  if (gradeCount > 1) {
    risks.push(`涉及${gradeCount}个钢种合炼，成分控制难度增加`);
    level = "medium";
  }

  if (costInfo.utilization < 80) {
    risks.push(`炉容利用率仅${costInfo.utilization}%，经济性不佳`);
    if (level === "low") level = "medium";
  }

  if (risks.length >= 3) level = "high";

  return { level, description: risks.join("；") || "风险较低" };
}

function generateCandidates(baseId) {
  const base = db.prepare("SELECT * FROM bases WHERE id = ?").get(baseId);
  if (!base) throw new Error("基地不存在");

  const pendingOrders = db
    .prepare(
      `SELECT * FROM orders 
     WHERE status = 'pending' AND (base_id = ? OR base_id IS NULL)
     ORDER BY customer_priority DESC, delivery_date ASC`,
    )
    .all(baseId);

  if (pendingOrders.length === 0) return [];

  const candidates = [];
  const used = new Set();

  const greedyOrder = [...pendingOrders].sort((a, b) => b.weight - a.weight);

  greedyOrder.forEach((order) => {
    if (used.has(order.id)) return;

    let currentBatch = [order];
    let currentWeight = order.weight;

    const others = pendingOrders.filter(
      (o) => o.id !== order.id && !used.has(o.id),
    );

    others.forEach((candidate) => {
      const testBatch = [...currentBatch, candidate];
      const testWeight = currentWeight + candidate.weight;

      if (testWeight > base.max_tap_ton) return;
      if (testWeight < base.min_tap_ton && testBatch.length > 3) return;

      const testIds = testBatch.map((o) => o.id);
      if (isCombinationRejected(testIds, baseId)) return;

      const checks = runCompatibilityChecks(testBatch, base);

      if (checks.overall.compatible && testWeight <= base.max_tap_ton) {
        currentBatch.push(candidate);
        currentWeight = testWeight;
      } else if (!checks.overall.compatible) {
        const category = classifyRejectReason(
          checks.overall.reasons[0]?.type || "unknown",
        );
        db.prepare(
          `INSERT INTO merge_attempts (order_id, heat_id, attempt_type, rejected, reject_reason, reject_detail, reject_category)
           VALUES (?, NULL, 'candidate_build', 1, ?, ?, ?)`,
        ).run(
          candidate.id,
          checks.overall.reasons[0]?.type || "unknown",
          JSON.stringify(checks.overall.reasons[0] || {}),
          category,
        );
      }
    });

    if (currentWeight >= base.min_tap_ton * 0.9) {
      const checks = runCompatibilityChecks(currentBatch, base);
      const costInfo = calculateCost(
        currentBatch,
        base,
        checks.composition.overlaps,
      );
      const risk = assessRisk(
        { ...checks, orders: currentBatch, delivery: checks.delivery },
        costInfo,
      );

      const totalWeight = currentBatch.reduce((s, o) => s + o.weight, 0);
      const steelGrade =
        currentBatch.length === 1
          ? currentBatch[0].steel_grade
          : `混合(${[...new Set(currentBatch.map((o) => o.steel_grade))].join("/")})`;

      candidates.push({
        orders: currentBatch,
        totalWeight,
        steelGrade,
        base_id: baseId,
        base_name: base.name,
        cost_estimate: costInfo,
        risk,
        compatibility: checks,
        unmatched_reasons: [],
      });

      currentBatch.forEach((o) => used.add(o.id));
    }
  });

  const leftoverOrders = pendingOrders.filter((o) => !used.has(o.id));
  if (leftoverOrders.length > 0) {
    const leftoverInfo = leftoverOrders.map((o) => ({
      order: o,
      reasons: analyzeUnmatched(o, pendingOrders, base),
    }));

    if (leftoverInfo.length > 0 && candidates.length > 0) {
      candidates[0].unmatched_reasons = leftoverInfo;
    } else if (leftoverInfo.length > 0) {
      candidates.push({
        orders: [],
        totalWeight: 0,
        steelGrade: null,
        base_id: baseId,
        base_name: base.name,
        cost_estimate: null,
        risk: null,
        compatibility: null,
        unmatched_reasons: leftoverInfo,
      });
    }
  }

  return candidates;
}

function analyzeUnmatched(order, allOrders, base) {
  const reasons = [];

  if (order.weight > base.max_tap_ton) {
    reasons.push({
      type: "oversize",
      detail: `单重${order.weight}吨超过炉次上限${base.max_tap_ton}吨`,
    });
  }

  if (order.weight < base.min_tap_ton * 0.3) {
    reasons.push({
      type: "too_small",
      detail: `单重${order.weight}吨过小，难以凑整炉`,
    });
  }

  const sameGrade = allOrders.filter(
    (o) =>
      o.id !== order.id &&
      o.steel_grade === order.steel_grade &&
      o.rolling_route === order.rolling_route,
  );
  const sameGradeTotal =
    sameGrade.reduce((s, o) => s + o.weight, 0) + order.weight;

  if (sameGradeTotal < base.min_tap_ton) {
    reasons.push({
      type: "insufficient_volume",
      detail: `同钢种同工艺订单总量仅${sameGradeTotal}吨，不足最低出钢量${base.min_tap_ton}吨`,
    });
  }

  const incompatible = allOrders.filter((o) => {
    if (o.id === order.id) return false;
    const checks = runCompatibilityChecks([order, o], base);
    return !checks.overall.compatible;
  });

  if (incompatible.length >= allOrders.length * 0.7) {
    reasons.push({
      type: "high_incompatibility",
      detail: `与${incompatible.length}/${allOrders.length}个订单存在兼容性问题`,
    });
  }

  if (reasons.length === 0) {
    reasons.push({ type: "pending", detail: "有待进一步评估组合方案" });
  }

  return reasons;
}

function runCompatibilityChecks(orders, base) {
  const orderIds = orders.map((o) => o.id);
  const composition = checkCompositionCompatibility(orderIds);
  const steelGrade = checkSteelGradeIncompatibility(orders);
  const rolling = checkRollingRoute(orders);
  const heatTreatment = checkHeatTreatment(orders);
  const delivery = checkDeliveryWindow(orders);
  const baseCheck = checkBaseCompatibility(orders);

  const reasons = [];

  if (!composition.compatible) {
    composition.conflicts.forEach((c) =>
      reasons.push({
        type: "composition",
        detail: c.element + ": " + c.reason,
      }),
    );
  }
  if (!steelGrade.compatible) {
    steelGrade.conflicts.forEach((c) =>
      reasons.push({
        type: "steel_grade",
        detail: c.description,
      }),
    );
  }
  if (!rolling.compatible) {
    reasons.push({ type: "rolling_route", detail: rolling.conflict });
  }
  if (!heatTreatment.compatible) {
    reasons.push({ type: "heat_treatment", detail: heatTreatment.conflict });
  }
  if (!delivery.compatible) {
    reasons.push({ type: "delivery_window", detail: delivery.conflict });
  }
  if (!baseCheck.compatible) {
    reasons.push({ type: "base", detail: baseCheck.conflict });
  }

  return {
    overall: { compatible: reasons.length === 0, reasons },
    composition,
    steel_grade: steelGrade,
    rolling_route: rolling,
    heat_treatment: heatTreatment,
    delivery,
    base: baseCheck,
  };
}

function createHeatFromCandidate(candidate, operator) {
  const tx = db.transaction(() => {
    const heatNo =
      "HL" + Date.now().toString().slice(-8) + Math.floor(Math.random() * 100);

    const info = db
      .prepare(
        `INSERT INTO heats (heat_no, base_id, steel_grade, target_weight, 
        estimated_cost, cost_per_ton, risk_level, risk_description, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'candidate')`,
      )
      .run(
        heatNo,
        candidate.base_id,
        candidate.steelGrade || "混合",
        candidate.totalWeight,
        candidate.cost_estimate?.estimatedCost || 0,
        candidate.cost_estimate?.costPerTon || 0,
        candidate.risk?.level || "low",
        candidate.risk?.description || "",
      );

    const heatId = info.lastInsertRowid;

    candidate.orders.forEach((order) => {
      db.prepare(
        `INSERT INTO heat_orders (heat_id, order_id, allocated_weight)
         VALUES (?, ?, ?)`,
      ).run(heatId, order.id, order.weight);

      db.prepare(
        `UPDATE orders SET status = 'scheduled', updated_at = datetime('now')
         WHERE id = ?`,
      ).run(order.id);
    });

    return heatId;
  });

  return tx();
}

function generateCandidatesForOrders(base, orders) {
  if (!orders || orders.length === 0) return { candidates: [], unmatched: [] };

  const candidates = [];
  const used = new Set();

  const greedyOrder = [...orders].sort((a, b) => b.weight - a.weight);

  greedyOrder.forEach((order) => {
    if (used.has(order.id)) return;

    let currentBatch = [order];
    let currentWeight = order.weight;

    const others = orders.filter((o) => o.id !== order.id && !used.has(o.id));

    others.forEach((candidate) => {
      const testBatch = [...currentBatch, candidate];
      const testWeight = currentWeight + candidate.weight;

      if (testWeight > base.max_tap_ton) return;
      if (testWeight < base.min_tap_ton && testBatch.length > 3) return;

      const testIds = testBatch.map((o) => o.id);
      if (isCombinationRejected(testIds, base.id)) return;

      const checks = runCompatibilityChecks(testBatch, base);

      if (checks.overall.compatible && testWeight <= base.max_tap_ton) {
        currentBatch.push(candidate);
        currentWeight = testWeight;
      }
    });

    if (currentWeight >= base.min_tap_ton * 0.9) {
      const checks = runCompatibilityChecks(currentBatch, base);
      const costInfo = calculateCost(
        currentBatch,
        base,
        checks.composition.overlaps,
      );
      const risk = assessRisk(
        { ...checks, orders: currentBatch, delivery: checks.delivery },
        costInfo,
      );

      const totalWeight = currentBatch.reduce((s, o) => s + o.weight, 0);
      const steelGrade =
        currentBatch.length === 1
          ? currentBatch[0].steel_grade
          : `混合(${[...new Set(currentBatch.map((o) => o.steel_grade))].join("/")})`;

      candidates.push({
        orders: currentBatch,
        order_ids: currentBatch.map((o) => o.id),
        totalWeight,
        steelGrade,
        cost_estimate: costInfo,
        risk,
        compatibility: checks,
      });

      currentBatch.forEach((o) => used.add(o.id));
    }
  });

  const unmatchedOrders = orders.filter((o) => !used.has(o.id));
  const unmatched = unmatchedOrders.map((o) => ({
    order: o,
    reasons: analyzeUnmatched(o, orders, base),
  }));

  return { candidates, unmatched };
}

function summarizeBaseTrial(base, orders, trialResult) {
  const { candidates, unmatched } = trialResult;

  const totalOrderWeight = orders.reduce((s, o) => s + o.weight, 0);
  const totalAllocatedWeight = candidates.reduce(
    (s, c) => s + c.totalWeight,
    0,
  );
  const allocatedOrderCount = candidates.reduce(
    (s, c) => s + c.orders.length,
    0,
  );

  const utilization =
    totalOrderWeight > 0
      ? Math.round((totalAllocatedWeight / totalOrderWeight) * 1000) / 10
      : 0;

  const avgHeatUtilization =
    candidates.length > 0
      ? Math.round(
          (candidates.reduce(
            (s, c) => s + (c.totalWeight / base.capacity_ton) * 100,
            0,
          ) /
            candidates.length) *
            10,
        ) / 10
      : 0;

  const totalSurplus = candidates.reduce(
    (s, c) => s + (base.max_tap_ton - c.totalWeight),
    0,
  );
  const avgSurplus =
    candidates.length > 0
      ? Math.round((totalSurplus / candidates.length) * 10) / 10
      : 0;

  const risks = [];
  candidates.forEach((c) => {
    if (c.risk && c.risk.level !== "low") {
      risks.push({
        heat_steel_grade: c.steelGrade,
        level: c.risk.level,
        desc: c.risk.description,
      });
    }
  });

  const unmatchedList = unmatched.map((u) => ({
    order_id: u.order.id,
    order_no: u.order.order_no,
    steel_grade: u.order.steel_grade,
    weight: u.order.weight,
    reasons: u.reasons,
  }));

  const orderMergeRate =
    orders.length > 0
      ? Math.round((allocatedOrderCount / orders.length) * 1000) / 10
      : 0;

  const smallBatchOrders = orders.filter((o) => o.weight < 100);
  const smallBatchAllocated = smallBatchOrders.filter((o) =>
    candidates.some((c) => c.order_ids.includes(o.id)),
  );
  const smallBatchMergeRate =
    smallBatchOrders.length > 0
      ? Math.round(
          (smallBatchAllocated.length / smallBatchOrders.length) * 1000,
        ) / 10
      : 0;

  return {
    base_id: base.id,
    base_name: base.name,
    base_capacity: {
      capacity_ton: base.capacity_ton,
      min_tap_ton: base.min_tap_ton,
      max_tap_ton: base.max_tap_ton,
    },
    input_summary: {
      order_count: orders.length,
      total_weight: Math.round(totalOrderWeight),
      small_batch_count: smallBatchOrders.length,
    },
    result_summary: {
      candidate_heat_count: candidates.length,
      allocated_order_count: allocatedOrderCount,
      allocated_weight: Math.round(totalAllocatedWeight),
      order_merge_rate: orderMergeRate,
      weight_utilization: utilization,
      avg_heat_utilization_pct: avgHeatUtilization,
      avg_surplus_ton: avgSurplus,
      total_surplus_ton: Math.round(totalSurplus * 10) / 10,
      small_batch_merge_rate: smallBatchMergeRate,
    },
    major_risks: risks,
    unmatched_orders: unmatchedList,
    candidates: candidates.map((c) => ({
      steel_grade: c.steelGrade,
      total_weight: c.totalWeight,
      order_count: c.orders.length,
      order_ids: c.order_ids,
      surplus: Math.round((base.max_tap_ton - c.totalWeight) * 10) / 10,
      utilization_pct: c.cost_estimate?.utilization || 0,
      cost_per_ton: c.cost_estimate?.costPerTon || 0,
      risk: c.risk,
    })),
  };
}

function crossBaseTrial(orderIds, baseIds) {
  if (!orderIds || orderIds.length === 0) {
    throw new Error("请提供要试算的订单ID列表");
  }

  const placeholders = orderIds.map(() => "?").join(",");
  const orders = db
    .prepare(`SELECT * FROM orders WHERE id IN (${placeholders})`)
    .all(...orderIds);

  if (orders.length !== orderIds.length) {
    const missing = orderIds.filter((id) => !orders.some((o) => o.id === id));
    throw new Error(`部分订单不存在: ${missing.join(", ")}`);
  }

  let bases;
  if (baseIds && baseIds.length > 0) {
    const bp = baseIds.map(() => "?").join(",");
    bases = db
      .prepare(`SELECT * FROM bases WHERE id IN (${bp}) AND status = 'active'`)
      .all(...baseIds);
  } else {
    bases = db.prepare("SELECT * FROM bases WHERE status = 'active'").all();
  }

  if (bases.length === 0) {
    throw new Error("没有可用的基地");
  }

  const baseResults = bases.map((base) => {
    const trialOrders = orders.map((o) => ({ ...o }));
    const trialResult = generateCandidatesForOrders(base, trialOrders);
    return summarizeBaseTrial(base, trialOrders, trialResult);
  });

  baseResults.sort((a, b) => {
    const scoreA =
      a.result_summary.weight_utilization + a.result_summary.order_merge_rate;
    const scoreB =
      b.result_summary.weight_utilization + b.result_summary.order_merge_rate;
    return scoreB - scoreA;
  });

  return {
    trial_orders: orders.map((o) => ({
      id: o.id,
      order_no: o.order_no,
      steel_grade: o.steel_grade,
      weight: o.weight,
      delivery_date: o.delivery_date,
      customer_priority: o.customer_priority,
    })),
    base_count: bases.length,
    base_results: baseResults,
    recommendation: {
      best_base_id: baseResults[0]?.base_id || null,
      best_base_name: baseResults[0]?.base_name || null,
      reason: baseResults[0]
        ? `综合利用率${baseResults[0].result_summary.weight_utilization}%，成炉率${baseResults[0].result_summary.order_merge_rate}%`
        : "",
    },
  };
}

module.exports = {
  REJECT_CATEGORIES,
  getOrderCompositions,
  checkCompositionCompatibility,
  checkSteelGradeIncompatibility,
  checkRollingRoute,
  checkHeatTreatment,
  checkDeliveryWindow,
  checkBaseCompatibility,
  runCompatibilityChecks,
  calculateCost,
  generateCandidates,
  createHeatFromCandidate,
  analyzeUnmatched,
  crossBaseTrial,
  generateCandidatesForOrders,
  recordCombinationRejection,
  isCombinationRejected,
  classifyRejectReason,
};
