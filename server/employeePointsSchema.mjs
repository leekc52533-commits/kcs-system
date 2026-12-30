// Additive and repeatable. No operational/payroll records are rewritten.
export function ensureEmployeePointsSchema(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS employee_points_events(
  id INTEGER PRIMARY KEY AUTOINCREMENT, source_key TEXT NOT NULL UNIQUE,
  event_date TEXT NOT NULL, reason TEXT NOT NULL, evidence_json TEXT NOT NULL,
  request_json TEXT NOT NULL, request_key TEXT NOT NULL UNIQUE,
  actor_id INTEGER REFERENCES employees(id), created_at TEXT NOT NULL,
  policy_version TEXT NOT NULL DEFAULT '2027-v1', task_id INTEGER
 );
 CREATE TABLE IF NOT EXISTS employee_points_entries(
  id INTEGER PRIMARY KEY AUTOINCREMENT,event_id INTEGER NOT NULL REFERENCES employee_points_events(id),
  employee_id INTEGER NOT NULL REFERENCES employees(id),rule_code TEXT NOT NULL,points INTEGER NOT NULL,
  notified_at TEXT NOT NULL, UNIQUE(event_id,employee_id,rule_code)
 );
 CREATE INDEX IF NOT EXISTS employee_points_employee ON employee_points_entries(employee_id,event_id);
 CREATE TABLE IF NOT EXISTS employee_points_voids(
  entry_id INTEGER PRIMARY KEY REFERENCES employee_points_entries(id),reason TEXT NOT NULL,
  actor_id INTEGER NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS employee_points_appeals(
  id INTEGER PRIMARY KEY AUTOINCREMENT,entry_id INTEGER NOT NULL UNIQUE REFERENCES employee_points_entries(id),
  employee_id INTEGER NOT NULL REFERENCES employees(id),reason TEXT NOT NULL,photos_json TEXT NOT NULL,
  request_key TEXT NOT NULL UNIQUE,created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS employee_points_appeal_reviews(
  appeal_id INTEGER PRIMARY KEY REFERENCES employee_points_appeals(id),decision TEXT NOT NULL CHECK(decision IN ('upheld','overturned')),
  reason TEXT NOT NULL,actor_id INTEGER NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS employee_points_tasks(
  id INTEGER PRIMARY KEY AUTOINCREMENT,source_key TEXT NOT NULL UNIQUE,
  employee_id INTEGER NOT NULL REFERENCES employees(id),kind TEXT NOT NULL CHECK(kind IN ('bill','cleaning','message')),
  rule_code TEXT NOT NULL,description TEXT NOT NULL,received_at TEXT, due_at TEXT NOT NULL,
  evidence_json TEXT NOT NULL,created_by INTEGER NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL,
  request_key TEXT NOT NULL UNIQUE,request_json TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1
 );
 CREATE TABLE IF NOT EXISTS employee_points_task_changes(
  id INTEGER PRIMARY KEY AUTOINCREMENT,task_id INTEGER NOT NULL REFERENCES employee_points_tasks(id),
  before_due TEXT NOT NULL,after_due TEXT NOT NULL,reason TEXT NOT NULL,
  actor_id INTEGER NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS employee_points_task_cancellations(
  task_id INTEGER PRIMARY KEY REFERENCES employee_points_tasks(id),reason TEXT NOT NULL,
  actor_id INTEGER NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS employee_points_submissions(
  task_id INTEGER PRIMARY KEY REFERENCES employee_points_tasks(id),employee_id INTEGER NOT NULL REFERENCES employees(id),
  note TEXT NOT NULL,photos_json TEXT NOT NULL,created_at TEXT NOT NULL,request_key TEXT NOT NULL UNIQUE
 );
 CREATE TABLE IF NOT EXISTS employee_points_month_reviews(
  id INTEGER PRIMARY KEY AUTOINCREMENT,employee_id INTEGER NOT NULL REFERENCES employees(id),month TEXT NOT NULL,
  complete INTEGER NOT NULL CHECK(complete IN (0,1)),reason TEXT NOT NULL,revision TEXT NOT NULL,
  actor_id INTEGER NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS employee_points_reads(
  entry_id INTEGER PRIMARY KEY REFERENCES employee_points_entries(id),employee_id INTEGER NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS employee_points_awards(
  year INTEGER PRIMARY KEY CHECK(year=2027),snapshot_json TEXT NOT NULL,
  actor_id INTEGER NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL,request_key TEXT NOT NULL UNIQUE
 );
 `)
 for(const table of ['employee_points_events','employee_points_entries','employee_points_voids','employee_points_appeals','employee_points_appeal_reviews','employee_points_task_changes','employee_points_task_cancellations','employee_points_submissions','employee_points_month_reviews','employee_points_awards','employee_points_reads']){
  db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_immutable_update BEFORE UPDATE ON ${table} BEGIN SELECT RAISE(ABORT,'Points history is immutable'); END;
   CREATE TRIGGER IF NOT EXISTS ${table}_immutable_delete BEFORE DELETE ON ${table} BEGIN SELECT RAISE(ABORT,'Points history is immutable'); END;`)
 }
}
