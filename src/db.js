const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const dataDir = path.join(__dirname, "..", "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, "slabmerge.db");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function initializeSchema() {
  const tableCount = db
    .prepare(
      "SELECT COUNT(*) as c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    )
    .get().c;

  if (tableCount > 0) return false;

  db.exec(`
    CREATE TABLE IF NOT EXISTS bases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      location TEXT DEFAULT '',
      capacity_ton REAL DEFAULT 300,
      min_tap_ton REAL DEFAULT 240,
      max_tap_ton REAL DEFAULT 320,
      status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT NOT NULL UNIQUE,
      steel_grade TEXT NOT NULL,
      weight REAL NOT NULL,
      thickness REAL DEFAULT 0,
      delivery_date TEXT NOT NULL,
      customer_name TEXT DEFAULT '',
      customer_priority INTEGER DEFAULT 3,
      rolling_route TEXT DEFAULT '常规热轧',
      heat_treatment TEXT,
      base_id INTEGER,
      status TEXT DEFAULT 'pending',
      remark TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (base_id) REFERENCES bases(id)
    );

    CREATE TABLE IF NOT EXISTS composition_specs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      element TEXT NOT NULL,
      min_val REAL DEFAULT 0,
      max_val REAL DEFAULT 0,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS incompatibility_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_type TEXT NOT NULL,
      steel_grade_a TEXT,
      steel_grade_b TEXT,
      description TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS heats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      heat_no TEXT NOT NULL,
      base_id INTEGER NOT NULL,
      steel_grade TEXT,
      target_weight REAL DEFAULT 0,
      estimated_cost REAL DEFAULT 0,
      cost_per_ton REAL DEFAULT 0,
      risk_level TEXT DEFAULT 'low',
      risk_description TEXT DEFAULT '',
      status TEXT DEFAULT 'candidate',
      locked_by TEXT,
      locked_at TEXT,
      rejected_by TEXT,
      rejected_reason TEXT,
      reject_category TEXT,
      rejected_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (base_id) REFERENCES bases(id)
    );

    CREATE TABLE IF NOT EXISTS heat_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      heat_id INTEGER NOT NULL,
      order_id INTEGER NOT NULL,
      allocated_weight REAL NOT NULL,
      FOREIGN KEY (heat_id) REFERENCES heats(id),
      FOREIGN KEY (order_id) REFERENCES orders(id)
    );

    CREATE TABLE IF NOT EXISTS merge_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER,
      heat_id INTEGER,
      attempt_type TEXT,
      rejected INTEGER DEFAULT 0,
      reject_reason TEXT,
      reject_detail TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id),
      FOREIGN KEY (heat_id) REFERENCES heats(id)
    );

    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_orders_base_id ON orders(base_id);
    CREATE INDEX IF NOT EXISTS idx_orders_steel_grade ON orders(steel_grade);
    CREATE INDEX IF NOT EXISTS idx_composition_specs_order_id ON composition_specs(order_id);
    CREATE INDEX IF NOT EXISTS idx_incompatibility_rules_type ON incompatibility_rules(rule_type);
    CREATE INDEX IF NOT EXISTS idx_heats_status ON heats(status);
    CREATE INDEX IF NOT EXISTS idx_heats_base_id ON heats(base_id);
    CREATE INDEX IF NOT EXISTS idx_heat_orders_heat_id ON heat_orders(heat_id);
    CREATE INDEX IF NOT EXISTS idx_merge_attempts_order_id ON merge_attempts(order_id);
    CREATE INDEX IF NOT EXISTS idx_merge_attempts_rejected ON merge_attempts(rejected);
  `);

  return true;
}

function runMigrations() {
  const tableNames = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    )
    .all()
    .map((r) => r.name);

  if (!tableNames.includes("combination_rejections")) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS combination_rejections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        heat_id INTEGER,
        order_ids TEXT NOT NULL,
        reject_category TEXT NOT NULL,
        reject_reason TEXT,
        rejected_by TEXT,
        rejected_at TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (heat_id) REFERENCES heats(id)
      );
      CREATE INDEX IF NOT EXISTS idx_combination_rejections_order_ids ON combination_rejections(order_ids);
      CREATE INDEX IF NOT EXISTS idx_combination_rejections_category ON combination_rejections(reject_category);
    `);
    console.log("[数据库] 已创建 combination_rejections 表");
  }

  const mergeAttemptsCols = db
    .prepare("PRAGMA table_info(merge_attempts)")
    .all()
    .map((c) => c.name);

  if (!mergeAttemptsCols.includes("reject_category")) {
    db.exec("ALTER TABLE merge_attempts ADD COLUMN reject_category TEXT");
    console.log("[数据库] 已为 merge_attempts 添加 reject_category 字段");
  }

  const heatsCols = db
    .prepare("PRAGMA table_info(heats)")
    .all()
    .map((c) => c.name);

  if (!heatsCols.includes("reject_category")) {
    db.exec("ALTER TABLE heats ADD COLUMN reject_category TEXT");
    console.log("[数据库] 已为 heats 添加 reject_category 字段");
  }
}

const wasCreated = initializeSchema();
if (wasCreated) {
  console.log("[数据库] 已创建所有表结构");
} else {
  runMigrations();
}

module.exports = db;
