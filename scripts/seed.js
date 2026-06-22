const db = require("../src/db");

console.log("========== 炼钢合炉排产系统 - 数据初始化 ==========\n");

const basesExist = db.prepare("SELECT COUNT(*) as c FROM bases").get().c;
const rulesExist = db
  .prepare("SELECT COUNT(*) as c FROM incompatibility_rules")
  .get().c;
const ordersExist = db.prepare("SELECT COUNT(*) as c FROM orders").get().c;

const tx = db.transaction(() => {
  if (basesExist === 0) {
    const bases = [
      {
        name: "第一炼钢厂",
        location: "宝山基地",
        capacity_ton: 300,
        min_tap_ton: 150,
        max_tap_ton: 320,
      },
      {
        name: "第二炼钢厂",
        location: "湛江基地",
        capacity_ton: 260,
        min_tap_ton: 120,
        max_tap_ton: 280,
      },
      {
        name: "第三炼钢厂",
        location: "青山基地",
        capacity_ton: 200,
        min_tap_ton: 100,
        max_tap_ton: 220,
      },
    ];

    const insertBase = db.prepare(
      `INSERT INTO bases (name, location, capacity_ton, min_tap_ton, max_tap_ton, status)
       VALUES (?, ?, ?, ?, ?, 'active')`,
    );

    bases.forEach((b) => {
      insertBase.run(
        b.name,
        b.location,
        b.capacity_ton,
        b.min_tap_ton,
        b.max_tap_ton,
      );
    });

    console.log("[基地] 已插入 3 个基地");
  } else {
    console.log(`[基地] 已有 ${basesExist} 条，跳过`);
  }

  if (rulesExist === 0) {
    const rules = [
      {
        rule_type: "steel_grade",
        steel_grade_a: "304不锈钢",
        steel_grade_b: "GCr15轴承钢",
        description:
          "奥氏体不锈钢与高碳铬轴承钢成分跨度极大，Cr区间不重叠，C区间无交集",
      },
      {
        rule_type: "steel_grade",
        steel_grade_a: "316L不锈钢",
        steel_grade_b: "GCr15轴承钢",
        description: "含Mo不锈钢与高碳轴承钢成分互斥，C/Cr/Mo三者均无交集",
      },
      {
        rule_type: "steel_grade",
        steel_grade_a: "304不锈钢",
        steel_grade_b: "60Si2Mn弹簧钢",
        description: "304含Ni与弹簧钢高C不兼容，C/Ni/Cr区间互斥",
      },
      {
        rule_type: "steel_grade",
        steel_grade_a: "316L不锈钢",
        steel_grade_b: "H13模具钢",
        description: "316L超低碳与H13中碳完全不兼容",
      },
      {
        rule_type: "steel_grade",
        steel_grade_a: "GCr15轴承钢",
        steel_grade_b: "Q345低合金钢",
        description: "轴承钢高碳与低合金钢低碳区间无交集",
      },
      {
        rule_type: "steel_grade",
        steel_grade_a: "W18Cr4V高速钢",
        steel_grade_b: "42CrMo合金钢",
        description: "高速钢含W 17.5-19%与合金钢无W，成分体系完全不同",
      },
      {
        rule_type: "steel_grade",
        steel_grade_a: "Cr12MoV模具钢",
        steel_grade_b: "304不锈钢",
        description: "Cr12MoV高碳高Cr与304超低碳高Cr不兼容",
      },
      {
        rule_type: "steel_grade",
        steel_grade_a: "H13模具钢",
        steel_grade_b: "60Si2Mn弹簧钢",
        description: "热作模具钢与弹簧钢Si含量差距大",
      },
    ];

    const insertRule = db.prepare(
      `INSERT INTO incompatibility_rules (rule_type, steel_grade_a, steel_grade_b, description)
       VALUES (?, ?, ?, ?)`,
    );

    rules.forEach((r) => {
      insertRule.run(
        r.rule_type,
        r.steel_grade_a,
        r.steel_grade_b,
        r.description,
      );
    });

    console.log("[禁配规则] 已插入 8 条钢种互斥规则");
  } else {
    console.log(`[禁配规则] 已有 ${rulesExist} 条，跳过`);
  }

  if (ordersExist === 0) {
    const orders = [
      {
        order_no: "SS202606001",
        steel_grade: "304不锈钢",
        weight: 85,
        thickness: 12,
        delivery_date: "2026-07-10",
        customer_name: "东方化工设备",
        customer_priority: 5,
        rolling_route: "常规热轧",
        heat_treatment: "固溶处理",
        base_id: 1,
        compositions: [
          { element: "C", min_val: 0, max_val: 0.08 },
          { element: "Si", min_val: 0.3, max_val: 1 },
          { element: "Mn", min_val: 1, max_val: 2 },
          { element: "Cr", min_val: 18, max_val: 20 },
          { element: "Ni", min_val: 8, max_val: 11 },
        ],
      },
      {
        order_no: "SS202606002",
        steel_grade: "304不锈钢",
        weight: 65,
        thickness: 8,
        delivery_date: "2026-07-12",
        customer_name: "食品机械厂",
        customer_priority: 3,
        rolling_route: "常规热轧",
        heat_treatment: "固溶处理",
        base_id: 1,
        compositions: [
          { element: "C", min_val: 0, max_val: 0.08 },
          { element: "Si", min_val: 0.3, max_val: 1 },
          { element: "Mn", min_val: 1, max_val: 2 },
          { element: "Cr", min_val: 18, max_val: 20 },
          { element: "Ni", min_val: 8, max_val: 11 },
        ],
      },
      {
        order_no: "SS202606003",
        steel_grade: "304不锈钢",
        weight: 55,
        thickness: 6,
        delivery_date: "2026-07-15",
        customer_name: "精密仪器",
        customer_priority: 2,
        rolling_route: "常规热轧",
        heat_treatment: "固溶处理",
        base_id: 1,
        compositions: [
          { element: "C", min_val: 0, max_val: 0.08 },
          { element: "Si", min_val: 0.3, max_val: 1 },
          { element: "Mn", min_val: 1, max_val: 2 },
          { element: "Cr", min_val: 18, max_val: 20 },
          { element: "Ni", min_val: 8, max_val: 11 },
        ],
      },
      {
        order_no: "SS202606004",
        steel_grade: "Q345低合金钢",
        weight: 95,
        thickness: 20,
        delivery_date: "2026-07-08",
        customer_name: "中建钢构",
        customer_priority: 5,
        rolling_route: "常规热轧",
        heat_treatment: "正火",
        base_id: 1,
        compositions: [
          { element: "C", min_val: 0, max_val: 0.2 },
          { element: "Si", min_val: 0.2, max_val: 0.55 },
          { element: "Mn", min_val: 1, max_val: 1.6 },
          { element: "V", min_val: 0, max_val: 0.15 },
        ],
      },
      {
        order_no: "SS202606005",
        steel_grade: "Q345低合金钢",
        weight: 75,
        thickness: 16,
        delivery_date: "2026-07-10",
        customer_name: "路桥集团",
        customer_priority: 4,
        rolling_route: "常规热轧",
        heat_treatment: "正火",
        base_id: 1,
        compositions: [
          { element: "C", min_val: 0, max_val: 0.2 },
          { element: "Si", min_val: 0.2, max_val: 0.55 },
          { element: "Mn", min_val: 1, max_val: 1.6 },
          { element: "V", min_val: 0, max_val: 0.15 },
        ],
      },
      {
        order_no: "SS202606006",
        steel_grade: "42CrMo合金钢",
        weight: 95,
        thickness: 60,
        delivery_date: "2026-07-20",
        customer_name: "重型机械",
        customer_priority: 5,
        rolling_route: "常规热轧",
        heat_treatment: "调质",
        base_id: 2,
        compositions: [
          { element: "C", min_val: 0.38, max_val: 0.45 },
          { element: "Si", min_val: 0.17, max_val: 0.37 },
          { element: "Mn", min_val: 0.5, max_val: 0.8 },
          { element: "Cr", min_val: 0.9, max_val: 1.2 },
          { element: "Mo", min_val: 0.15, max_val: 0.25 },
        ],
      },
      {
        order_no: "SS202606007",
        steel_grade: "42CrMo合金钢",
        weight: 55,
        thickness: 40,
        delivery_date: "2026-07-22",
        customer_name: "石油钻采",
        customer_priority: 4,
        rolling_route: "常规热轧",
        heat_treatment: "调质",
        base_id: 2,
        compositions: [
          { element: "C", min_val: 0.38, max_val: 0.45 },
          { element: "Si", min_val: 0.17, max_val: 0.37 },
          { element: "Mn", min_val: 0.5, max_val: 0.8 },
          { element: "Cr", min_val: 0.9, max_val: 1.2 },
          { element: "Mo", min_val: 0.15, max_val: 0.25 },
        ],
      },
      {
        order_no: "SS202606008",
        steel_grade: "H13模具钢",
        weight: 48,
        thickness: 80,
        delivery_date: "2026-07-25",
        customer_name: "精密模具",
        customer_priority: 4,
        rolling_route: "锻造开坯",
        heat_treatment: "退火",
        base_id: 2,
        compositions: [
          { element: "C", min_val: 0.35, max_val: 0.42 },
          { element: "Si", min_val: 0.8, max_val: 1.2 },
          { element: "Mn", min_val: 0.2, max_val: 0.5 },
          { element: "Cr", min_val: 4.75, max_val: 5.5 },
          { element: "Mo", min_val: 1.2, max_val: 1.75 },
          { element: "V", min_val: 0.8, max_val: 1.2 },
        ],
      },
      {
        order_no: "SS202606009",
        steel_grade: "P20模具钢",
        weight: 55,
        thickness: 50,
        delivery_date: "2026-07-18",
        customer_name: "注塑模具厂",
        customer_priority: 3,
        rolling_route: "锻造开坯",
        heat_treatment: "预硬",
        base_id: 2,
        compositions: [
          { element: "C", min_val: 0.28, max_val: 0.4 },
          { element: "Si", min_val: 0.2, max_val: 0.8 },
          { element: "Mn", min_val: 0.6, max_val: 1 },
          { element: "Cr", min_val: 1.4, max_val: 2 },
          { element: "Mo", min_val: 0.3, max_val: 0.55 },
        ],
      },
      {
        order_no: "SS202606010",
        steel_grade: "GCr15轴承钢",
        weight: 65,
        thickness: 25,
        delivery_date: "2026-07-28",
        customer_name: "哈轴集团",
        customer_priority: 5,
        rolling_route: "精密轧制",
        heat_treatment: "球化退火",
        base_id: 3,
        compositions: [
          { element: "C", min_val: 0.95, max_val: 1.05 },
          { element: "Si", min_val: 0.15, max_val: 0.35 },
          { element: "Mn", min_val: 0.25, max_val: 0.45 },
          { element: "Cr", min_val: 1.4, max_val: 1.65 },
        ],
      },
      {
        order_no: "SS202606011",
        steel_grade: "GCr15轴承钢",
        weight: 45,
        thickness: 18,
        delivery_date: "2026-07-25",
        customer_name: "人本轴承",
        customer_priority: 3,
        rolling_route: "精密轧制",
        heat_treatment: "球化退火",
        base_id: 3,
        compositions: [
          { element: "C", min_val: 0.95, max_val: 1.05 },
          { element: "Si", min_val: 0.15, max_val: 0.35 },
          { element: "Mn", min_val: 0.25, max_val: 0.45 },
          { element: "Cr", min_val: 1.4, max_val: 1.65 },
        ],
      },
      {
        order_no: "SS202606012",
        steel_grade: "60Si2Mn弹簧钢",
        weight: 55,
        thickness: 10,
        delivery_date: "2026-07-15",
        customer_name: "汽车弹簧厂",
        customer_priority: 4,
        rolling_route: "常规热轧",
        heat_treatment: "淬火回火",
        base_id: 3,
        compositions: [
          { element: "C", min_val: 0.56, max_val: 0.64 },
          { element: "Si", min_val: 1.5, max_val: 2 },
          { element: "Mn", min_val: 0.6, max_val: 0.9 },
          { element: "Cr", min_val: 0, max_val: 0.35 },
        ],
      },
      {
        order_no: "SS202606013",
        steel_grade: "316L不锈钢",
        weight: 48,
        thickness: 8,
        delivery_date: "2026-07-20",
        customer_name: "制药装备",
        customer_priority: 5,
        rolling_route: "精密冷轧",
        heat_treatment: "固溶+酸洗",
        base_id: 3,
        compositions: [
          { element: "C", min_val: 0, max_val: 0.03 },
          { element: "Si", min_val: 0.3, max_val: 0.8 },
          { element: "Mn", min_val: 1, max_val: 2 },
          { element: "Cr", min_val: 16, max_val: 18.5 },
          { element: "Ni", min_val: 12, max_val: 15 },
          { element: "Mo", min_val: 2, max_val: 3 },
        ],
      },
      {
        order_no: "SS202606014",
        steel_grade: "W18Cr4V高速钢",
        weight: 25,
        thickness: 20,
        delivery_date: "2026-08-05",
        customer_name: "刀具制造",
        customer_priority: 5,
        rolling_route: "锻造开坯",
        heat_treatment: "退火",
        base_id: 3,
        compositions: [
          { element: "C", min_val: 0.7, max_val: 0.8 },
          { element: "W", min_val: 17.5, max_val: 19 },
          { element: "Cr", min_val: 3.8, max_val: 4.4 },
          { element: "V", min_val: 1, max_val: 1.4 },
        ],
      },
      {
        order_no: "SS202606015",
        steel_grade: "Cr12MoV模具钢",
        weight: 35,
        thickness: 60,
        delivery_date: "2026-07-30",
        customer_name: "冷冲模具厂",
        customer_priority: 4,
        rolling_route: "锻造开坯",
        heat_treatment: "球化退火",
        base_id: 2,
        compositions: [
          { element: "C", min_val: 1.45, max_val: 1.7 },
          { element: "Si", min_val: 0, max_val: 0.4 },
          { element: "Mn", min_val: 0, max_val: 0.4 },
          { element: "Cr", min_val: 11, max_val: 12.5 },
          { element: "Mo", min_val: 0.4, max_val: 0.6 },
          { element: "V", min_val: 0.15, max_val: 0.3 },
        ],
      },
    ];

    const insertOrder = db.prepare(
      `INSERT INTO orders (order_no, steel_grade, weight, thickness, delivery_date,
        customer_name, customer_priority, rolling_route, heat_treatment, base_id, status, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '初始演示数据')`,
    );

    const insertComp = db.prepare(
      `INSERT INTO composition_specs (order_id, element, min_val, max_val)
       VALUES (?, ?, ?, ?)`,
    );

    let orderCount = 0;
    orders.forEach((o) => {
      const info = insertOrder.run(
        o.order_no,
        o.steel_grade,
        o.weight,
        o.thickness,
        o.delivery_date,
        o.customer_name,
        o.customer_priority,
        o.rolling_route,
        o.heat_treatment,
        o.base_id,
      );
      const orderId = info.lastInsertRowid;
      o.compositions.forEach((c) => {
        insertComp.run(orderId, c.element, c.min_val, c.max_val);
      });
      orderCount++;
    });

    console.log(`[订单] 已插入 ${orderCount} 个订单（含成分规格）`);
  } else {
    console.log(`[订单] 已有 ${ordersExist} 条，跳过`);
  }
});

tx();

const baseCount = db.prepare("SELECT COUNT(*) as c FROM bases").get().c;
const ruleCount = db
  .prepare("SELECT COUNT(*) as c FROM incompatibility_rules")
  .get().c;
const orderCount = db.prepare("SELECT COUNT(*) as c FROM orders").get().c;
const compCount = db
  .prepare("SELECT COUNT(*) as c FROM composition_specs")
  .get().c;

console.log("\n---------- 数据汇总 ----------");
console.log(`  基地: ${baseCount}`);
console.log(`  禁配规则: ${ruleCount}`);
console.log(`  订单: ${orderCount}`);
console.log(`  成分规格: ${compCount}`);
console.log("========================================");
