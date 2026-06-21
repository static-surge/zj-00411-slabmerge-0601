const db = require('../src/db');

const extraOrders = [
  {
    order_no: 'SS202606011',
    steel_grade: '304不锈钢',
    weight: 72,
    thickness: 14,
    delivery_date: '2026-07-22',
    customer_name: '环球食品机械',
    customer_priority: 4,
    rolling_route: '常规热轧',
    heat_treatment: '固溶处理',
    base_id: 1,
    compositions: [
      { element: 'C', min_val: 0, max_val: 0.07 },
      { element: 'Si', min_val: 0.4, max_val: 0.9 },
      { element: 'Mn', min_val: 1.2, max_val: 1.8 },
      { element: 'P', min_val: 0, max_val: 0.04 },
      { element: 'S', min_val: 0, max_val: 0.025 },
      { element: 'Cr', min_val: 18.5, max_val: 19.5 },
      { element: 'Ni', min_val: 8.5, max_val: 10.5 }
    ]
  },
  {
    order_no: 'SS202606012',
    steel_grade: '304不锈钢',
    weight: 45,
    thickness: 6,
    delivery_date: '2026-07-12',
    customer_name: '厨房设备厂',
    customer_priority: 3,
    rolling_route: '常规热轧',
    heat_treatment: '固溶处理',
    base_id: 1,
    compositions: [
      { element: 'C', min_val: 0, max_val: 0.08 },
      { element: 'Si', min_val: 0.3, max_val: 1 },
      { element: 'Mn', min_val: 1, max_val: 2 },
      { element: 'P', min_val: 0, max_val: 0.045 },
      { element: 'S', min_val: 0, max_val: 0.03 },
      { element: 'Cr', min_val: 18, max_val: 20 },
      { element: 'Ni', min_val: 8, max_val: 11 }
    ]
  },
  {
    order_no: 'SS202606013',
    steel_grade: 'H13模具钢',
    weight: 88,
    thickness: 90,
    delivery_date: '2026-07-15',
    customer_name: '华丰压铸模具',
    customer_priority: 5,
    rolling_route: '锻造开坯',
    heat_treatment: '退火',
    base_id: 2,
    compositions: [
      { element: 'C', min_val: 0.35, max_val: 0.42 },
      { element: 'Si', min_val: 0.8, max_val: 1.2 },
      { element: 'Mn', min_val: 0.2, max_val: 0.5 },
      { element: 'Cr', min_val: 4.75, max_val: 5.5 },
      { element: 'Mo', min_val: 1.2, max_val: 1.75 },
      { element: 'V', min_val: 0.8, max_val: 1.2 }
    ]
  },
  {
    order_no: 'SS202606014',
    steel_grade: 'GCr15轴承钢',
    weight: 92,
    thickness: 30,
    delivery_date: '2026-07-30',
    customer_name: '万向轴承',
    customer_priority: 4,
    rolling_route: '精密轧制',
    heat_treatment: '球化退火',
    base_id: 3,
    compositions: [
      { element: 'C', min_val: 0.95, max_val: 1.05 },
      { element: 'Si', min_val: 0.15, max_val: 0.35 },
      { element: 'Mn', min_val: 0.25, max_val: 0.45 },
      { element: 'P', min_val: 0, max_val: 0.025 },
      { element: 'S', min_val: 0, max_val: 0.02 },
      { element: 'Cr', min_val: 1.4, max_val: 1.65 }
    ]
  },
  {
    order_no: 'SS202606015',
    steel_grade: '42CrMo合金钢',
    weight: 135,
    thickness: 50,
    delivery_date: '2026-07-25',
    customer_name: '风电装备',
    customer_priority: 5,
    rolling_route: '常规热轧',
    heat_treatment: '调质',
    base_id: 2,
    compositions: [
      { element: 'C', min_val: 0.38, max_val: 0.45 },
      { element: 'Si', min_val: 0.17, max_val: 0.37 },
      { element: 'Mn', min_val: 0.5, max_val: 0.8 },
      { element: 'Cr', min_val: 0.9, max_val: 1.2 },
      { element: 'Mo', min_val: 0.15, max_val: 0.25 },
      { element: 'P', min_val: 0, max_val: 0.035 },
      { element: 'S', min_val: 0, max_val: 0.035 }
    ]
  },
  {
    order_no: 'SS202606016',
    steel_grade: 'P20模具钢',
    weight: 58,
    thickness: 45,
    delivery_date: '2026-07-18',
    customer_name: '亿达塑胶模具',
    customer_priority: 3,
    rolling_route: '锻造开坯',
    heat_treatment: '预硬',
    base_id: 2,
    compositions: [
      { element: 'C', min_val: 0.28, max_val: 0.4 },
      { element: 'Si', min_val: 0.2, max_val: 0.8 },
      { element: 'Mn', min_val: 0.6, max_val: 1 },
      { element: 'Cr', min_val: 1.4, max_val: 2 },
      { element: 'Mo', min_val: 0.3, max_val: 0.55 },
      { element: 'P', min_val: 0, max_val: 0.03 },
      { element: 'S', min_val: 0, max_val: 0.03 }
    ]
  },
  {
    order_no: 'SS202606017',
    steel_grade: 'Q345低合金钢',
    weight: 160,
    thickness: 25,
    delivery_date: '2026-07-10',
    customer_name: '跨海大桥项目部',
    customer_priority: 4,
    rolling_route: '常规热轧',
    heat_treatment: '正火',
    base_id: 1,
    compositions: [
      { element: 'C', min_val: 0, max_val: 0.2 },
      { element: 'Si', min_val: 0.2, max_val: 0.55 },
      { element: 'Mn', min_val: 1, max_val: 1.6 },
      { element: 'P', min_val: 0, max_val: 0.035 },
      { element: 'S', min_val: 0, max_val: 0.035 },
      { element: 'V', min_val: 0, max_val: 0.15 },
      { element: 'Nb', min_val: 0, max_val: 0.07 }
    ]
  },
  {
    order_no: 'SS202606018',
    steel_grade: '60Si2Mn弹簧钢',
    weight: 78,
    thickness: 12,
    delivery_date: '2026-07-12',
    customer_name: '汽车零部件厂',
    customer_priority: 4,
    rolling_route: '常规热轧',
    heat_treatment: '淬火回火',
    base_id: 3,
    compositions: [
      { element: 'C', min_val: 0.56, max_val: 0.64 },
      { element: 'Si', min_val: 1.5, max_val: 2 },
      { element: 'Mn', min_val: 0.6, max_val: 0.9 },
      { element: 'P', min_val: 0, max_val: 0.03 },
      { element: 'S', min_val: 0, max_val: 0.03 },
      { element: 'Cr', min_val: 0, max_val: 0.35 }
    ]
  },
  {
    order_no: 'SS202606019',
    steel_grade: '316L不锈钢',
    weight: 62,
    thickness: 10,
    delivery_date: '2026-07-25',
    customer_name: '制药设备',
    customer_priority: 5,
    rolling_route: '精密冷轧',
    heat_treatment: '固溶+酸洗',
    base_id: 3,
    compositions: [
      { element: 'C', min_val: 0, max_val: 0.03 },
      { element: 'Si', min_val: 0.3, max_val: 0.8 },
      { element: 'Mn', min_val: 1, max_val: 2 },
      { element: 'P', min_val: 0, max_val: 0.04 },
      { element: 'S', min_val: 0, max_val: 0.03 },
      { element: 'Cr', min_val: 16, max_val: 18.5 },
      { element: 'Ni', min_val: 12, max_val: 15 },
      { element: 'Mo', min_val: 2, max_val: 3 }
    ]
  },
  {
    order_no: 'SS202606020',
    steel_grade: '42CrMo合金钢',
    weight: 42,
    thickness: 35,
    delivery_date: '2026-07-28',
    customer_name: '矿山机械配件',
    customer_priority: 2,
    rolling_route: '常规热轧',
    heat_treatment: '调质',
    base_id: 2,
    compositions: [
      { element: 'C', min_val: 0.38, max_val: 0.45 },
      { element: 'Si', min_val: 0.17, max_val: 0.37 },
      { element: 'Mn', min_val: 0.5, max_val: 0.8 },
      { element: 'Cr', min_val: 0.9, max_val: 1.2 },
      { element: 'Mo', min_val: 0.15, max_val: 0.25 }
    ]
  },
  {
    order_no: 'SS202606021',
    steel_grade: 'Cr12MoV模具钢',
    weight: 70,
    thickness: 75,
    delivery_date: '2026-08-05',
    customer_name: '冷冲模具厂',
    customer_priority: 4,
    rolling_route: '锻造开坯',
    heat_treatment: '球化退火',
    base_id: 2,
    compositions: [
      { element: 'C', min_val: 1.45, max_val: 1.7 },
      { element: 'Si', min_val: 0, max_val: 0.4 },
      { element: 'Mn', min_val: 0, max_val: 0.4 },
      { element: 'Cr', min_val: 11, max_val: 12.5 },
      { element: 'Mo', min_val: 0.4, max_val: 0.6 },
      { element: 'V', min_val: 0.15, max_val: 0.3 },
      { element: 'P', min_val: 0, max_val: 0.03 },
      { element: 'S', min_val: 0, max_val: 0.03 }
    ]
  },
  {
    order_no: 'SS202606022',
    steel_grade: '304不锈钢',
    weight: 30,
    thickness: 4,
    delivery_date: '2026-07-08',
    customer_name: '五金制品厂',
    customer_priority: 2,
    rolling_route: '常规热轧',
    heat_treatment: '固溶处理',
    base_id: 1,
    compositions: [
      { element: 'C', min_val: 0, max_val: 0.08 },
      { element: 'Si', min_val: 0.3, max_val: 1 },
      { element: 'Mn', min_val: 1, max_val: 2 },
      { element: 'Cr', min_val: 18, max_val: 20 },
      { element: 'Ni', min_val: 8, max_val: 11 }
    ]
  },
  {
    order_no: 'SS202606023',
    steel_grade: 'W18Cr4V高速钢',
    weight: 25,
    thickness: 20,
    delivery_date: '2026-08-10',
    customer_name: '刀具制造',
    customer_priority: 5,
    rolling_route: '锻造开坯',
    heat_treatment: '退火',
    base_id: 3,
    compositions: [
      { element: 'C', min_val: 0.7, max_val: 0.8 },
      { element: 'W', min_val: 17.5, max_val: 19 },
      { element: 'Cr', min_val: 3.8, max_val: 4.4 },
      { element: 'V', min_val: 1, max_val: 1.4 },
      { element: 'Mo', min_val: 0, max_val: 0.3 },
      { element: 'Si', min_val: 0, max_val: 0.4 },
      { element: 'Mn', min_val: 0, max_val: 0.4 }
    ]
  },
  {
    order_no: 'SS202606024',
    steel_grade: 'GCr15轴承钢',
    weight: 38,
    thickness: 15,
    delivery_date: '2026-07-20',
    customer_name: '微特电机',
    customer_priority: 3,
    rolling_route: '精密轧制',
    heat_treatment: '球化退火',
    base_id: 3,
    compositions: [
      { element: 'C', min_val: 0.95, max_val: 1.05 },
      { element: 'Si', min_val: 0.15, max_val: 0.35 },
      { element: 'Mn', min_val: 0.25, max_val: 0.45 },
      { element: 'Cr', min_val: 1.4, max_val: 1.65 }
    ]
  },
  {
    order_no: 'SS202606025',
    steel_grade: 'Q345低合金钢',
    weight: 90,
    thickness: 16,
    delivery_date: '2026-07-15',
    customer_name: '船舶重工',
    customer_priority: 3,
    rolling_route: '常规热轧',
    heat_treatment: '正火',
    base_id: 1,
    compositions: [
      { element: 'C', min_val: 0, max_val: 0.2 },
      { element: 'Si', min_val: 0.2, max_val: 0.55 },
      { element: 'Mn', min_val: 1, max_val: 1.6 },
      { element: 'V', min_val: 0, max_val: 0.15 }
    ]
  }
];

const tx = db.transaction(() => {
  extraOrders.forEach(order => {
    const existing = db.prepare('SELECT id FROM orders WHERE order_no = ?').get(order.order_no);
    if (existing) {
      console.log(`订单 ${order.order_no} 已存在，跳过`);
      return;
    }
    
    const info = db.prepare(
      `INSERT INTO orders (order_no, steel_grade, weight, thickness, delivery_date,
        customer_name, customer_priority, rolling_route, heat_treatment, base_id, status, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '补充演示数据')`
    ).run(
      order.order_no, order.steel_grade, order.weight, order.thickness,
      order.delivery_date, order.customer_name, order.customer_priority,
      order.rolling_route, order.heat_treatment, order.base_id
    );
    
    const orderId = info.lastInsertRowid;
    
    order.compositions.forEach(c => {
      db.prepare(
        `INSERT INTO composition_specs (order_id, element, min_val, max_val)
         VALUES (?, ?, ?, ?)`
      ).run(orderId, c.element, c.min_val, c.max_val);
    });
    
    console.log(`✓ 已创建订单 ${order.order_no} - ${order.steel_grade} ${order.weight}吨`);
  });
});

tx();

const count = db.prepare('SELECT COUNT(*) as c FROM orders').get().c;
console.log(`\n当前订单总数: ${count}`);
