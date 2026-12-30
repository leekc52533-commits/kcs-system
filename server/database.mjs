import {ensureEmployeePointsSchema} from './employeePointsSchema.mjs'
import {sandboxMode,assertSandboxDatabase} from './sandboxConfig.mjs'
import {ensureExpensePhotoSchema} from './expensePhotoSchema.mjs'
import {ensureCargoControl} from './cargoControl.mjs'
import {ensurePurchaseBackfillSchema} from './purchaseBackfillSchema.mjs'
import {applyV86Migration} from './migrationV86.mjs'
import {repairGpsRequestLinks} from './gpsRequestLinks.mjs'
import {enableQtw2704Support} from './externalSupportVehicle.mjs'
import {ensureOccCurrentPrices,applyDueOccPrices} from './occCurrentPrices.mjs'
import {ensureCustomerDatePromiseSchema} from './customerDatePromise.mjs'
import {ensureOccSharedPrices} from './occSharedPriceMigration.mjs'
import {ensureDriverPlanSchema} from './driverPlanSchema.mjs'
import {ensureRepeatDateSchema} from './repeatDateSchema.mjs'
import {ensureGpsExceptionSchema} from './gpsExceptionSchema.mjs'
import {applyV85Migration} from './migrationV85.mjs'
import {applyV84Migration} from './migrationV84.mjs'
import {applyV83Migration} from './migrationV83.mjs'
import {applyV82Migration} from './migrationV82.mjs'
import {applyV81Migration} from './migrationV81.mjs'
import {applyV80Migration} from './migrationV80.mjs'
import {applyV79Migration} from './migrationV79.mjs'
import {applyV78Migration} from './migrationV78.mjs'
import {applyV77Migration} from './migrationV77.mjs'
import {applyV76Migration} from './migrationV76.mjs'
import {applyV75Migration} from './migrationV75.mjs'
import {applyV74Migration} from './migrationV74.mjs'
import {applyV73Migration} from './migrationV73.mjs'
import {applyV72Migration} from './migrationV72.mjs'
import {applyV71Migration} from './migrationV71.mjs'
import {applyV70Migration} from './migrationV70.mjs'
import {applyV69Migration} from './migrationV69.mjs'
import {applyV68Migration} from './migrationV68.mjs'
import {applyV67Migration} from './migrationV67.mjs'
import {applyV66Migration} from './migrationV66.mjs'
import {applyV65Migration} from './migrationV65.mjs'
import {applyV64Migration} from './migrationV64.mjs'
import {applyV63Migration} from './migrationV63.mjs'
import {applyV62Migration} from './migrationV62.mjs'
import {applyV61Migration} from './migrationV61.mjs'
import {applyV60Migration,ensureV60Schema} from './migrationV60.mjs'
import {applyV59Migration,ensureV59Schema} from './migrationV59.mjs'
import {applyV58Migration,ensureV58Schema} from './migrationV58.mjs'
import {applyV57Migration,ensureV57Schema} from './migrationV57.mjs'
import {applyV56Migration,ensureV56Schema} from './migrationV56.mjs'
import {applyV55Migration,ensureV55Schema} from './migrationV55.mjs'
import {applyV54Migration,ensureV54Schema} from './migrationV54.mjs'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import './config.mjs'
import { SCHEMA_VERSION, schemaSql } from './schema.mjs'
import { applyV17Migration } from './migrationV17.mjs'
import { applyV18Migration, syncLegacyOccPrices } from './migrationV18.mjs'
import { applyV19Migration, syncV18BranchPricesToV19 } from './migrationV19.mjs'
import { applyV20Migration } from './migrationV20.mjs'
import { applyV21Migration, seedFixedOccPriceGroups } from './migrationV21.mjs'
import { applyV22Migration, seedV22MasterData } from './migrationV22.mjs'
import { applyV23Migration } from './migrationV23.mjs'
import { applyV24Migration, seedV24Data } from './migrationV24.mjs'
import { applyV25Migration } from './migrationV25.mjs'
import { applyV26Migration, ensureV26Schema } from './migrationV26.mjs'
import {applyV45Migration,ensureV45Schema} from './migrationV45.mjs'
import {applyV46Migration,ensureV46Schema} from './migrationV46.mjs'
import {applyV47Migration,ensureV47Schema} from './migrationV47.mjs'
import {applyV48Migration,ensureV48Schema} from './migrationV48.mjs'
import {applyV49Migration,ensureV49Schema} from './migrationV49.mjs'
import {applyV50Migration,ensureV50Schema} from './migrationV50.mjs'
import {applyV51Migration,ensureV51Schema} from './migrationV51.mjs'
import {applyV52Migration,ensureV52Schema} from './migrationV52.mjs'
import {applyV53Migration,ensureV53Schema} from './migrationV53.mjs'

const serverDir = path.dirname(fileURLToPath(import.meta.url))
const projectDir = path.resolve(serverDir, '..')
export const dataDir = path.resolve(process.env.KCS_DATA_DIR || path.join(projectDir, 'data'))
export const uploadsDir = path.join(dataDir, 'uploads')
export const databasePath = path.resolve(process.env.KCS_DB_PATH || path.join(dataDir, 'kcs-dispatch.db'))

fs.mkdirSync(uploadsDir, { recursive: true })
const databaseWasPresent=fs.existsSync(databasePath)
export const db = new DatabaseSync(databasePath)
if(sandboxMode)assertSandboxDatabase(db,databaseWasPresent)
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
db.exec(schemaSql)
ensureCargoControl(db)
ensureExpensePhotoSchema(db)

function ensureColumn(table, column, definition) {
  const columns = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((item) => item.name))
  if (!columns.has(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
}
ensureColumn('branches', 'source_customer_id', 'TEXT')
ensureColumn('branches', 'source_area_id', 'TEXT')
ensureColumn('branches', 'time_restriction', 'TEXT')
ensureColumn('areas', 'zone_group_id', 'INTEGER REFERENCES zone_groups(id)')
ensureColumn('areas', 'zone_assignment_status', "TEXT NOT NULL DEFAULT 'pending_confirmation'")
ensureColumn('areas', 'confirmed_zone_group_id', 'INTEGER REFERENCES zone_groups(id)')
ensureColumn('customers', 'phone', 'TEXT')
ensureColumn('customers', 'whatsapp', 'TEXT')
ensureColumn('customers', 'legal_name', 'TEXT')
ensureColumn('customers', 'registration_number', 'TEXT')
ensureColumn('customers', 'billing_address', 'TEXT')
ensureColumn('customers', 'contact_person', 'TEXT')
ensureColumn('customers', 'email', 'TEXT')
ensureColumn('customers', 'default_payment_type', 'TEXT')
ensureColumn('customers', 'credit_terms', 'TEXT')
ensureColumn('customers', 'status', "TEXT NOT NULL DEFAULT 'active'")
ensureColumn('customers', 'notes', 'TEXT')
ensureColumn('customers', 'source_system', "TEXT NOT NULL DEFAULT 'Jodoo'")
ensureColumn('customers', 'created_by', 'TEXT')
ensureColumn('customers', 'created_at', 'TEXT')
ensureColumn('branches', 'contact_person', 'TEXT')
ensureColumn('branches', 'phone', 'TEXT')
ensureColumn('branches', 'collection_frequency', 'TEXT')
ensureColumn('branches', 'assigned_weekdays', 'TEXT')
ensureColumn('branches', 'occ_price', 'REAL')
ensureColumn('branches', 'payment_type', 'TEXT')
ensureColumn('branches', 'proof_requirements', 'TEXT')
ensureColumn('branches', 'vehicle_restriction', 'TEXT')
ensureColumn('branches', 'status', "TEXT NOT NULL DEFAULT 'active'")
ensureColumn('branches', 'notes', 'TEXT')
ensureColumn('branches', 'source_system', "TEXT NOT NULL DEFAULT 'Jodoo'")
ensureColumn('branches', 'created_by', 'TEXT')
ensureColumn('branches', 'created_at', 'TEXT')
ensureColumn('areas', 'zone_confirmed_by', 'TEXT')
ensureColumn('areas', 'zone_confirmed_at', 'TEXT')
ensureColumn('operational_locations', 'operational_type', 'TEXT')
ensureColumn('operational_locations', 'location_code', 'TEXT')
ensureColumn('operational_locations', 'operating_hours', 'TEXT')
ensureColumn('operational_locations', 'contact_person', 'TEXT')
ensureColumn('operational_locations', 'phone', 'TEXT')
ensureColumn('operational_locations', 'status', "TEXT NOT NULL DEFAULT 'active'")
ensureColumn('operational_locations', 'notes', 'TEXT')
ensureColumn('operational_locations', 'buyer_id', 'INTEGER REFERENCES buyers(id)')
ensureColumn('operational_locations', 'created_by', 'TEXT')
ensureColumn('operational_locations', 'created_at', 'TEXT')
ensureColumn('dispatch_stops', 'dispatch_trip_id', 'INTEGER REFERENCES dispatch_trips(id)')
ensureColumn('dispatch_stops', 'source_schedule_id', 'INTEGER REFERENCES branch_schedules(id)')
ensureColumn('dispatch_stops', 'source_special_request_id', 'INTEGER REFERENCES special_collection_requests(id)')
ensureColumn('dispatch_stops', 'service_date', 'TEXT')
ensureColumn('dispatch_stops', 'dedupe_enforced', 'INTEGER NOT NULL DEFAULT 0')
ensureColumn('dispatch_stops', 'superseded_by_stop_id', 'INTEGER REFERENCES dispatch_stops(id)')
ensureColumn('dispatch_stops', 'superseded_reason', 'TEXT')
ensureColumn('dispatch_stops', 'superseded_at', 'TEXT')
ensureColumn('dispatch_stops', 'superseded_by', 'TEXT')
ensureColumn('dispatch_stops', 'estimated_weight_kg', 'REAL')
ensureColumn('dispatch_stops', 'sequence_locked', 'INTEGER NOT NULL DEFAULT 0')
ensureColumn('dispatch_stops', 'zone_group_id_snapshot', 'INTEGER')
ensureColumn('dispatch_stops', 'zone_group_name_snapshot', 'TEXT')
ensureColumn('dispatch_stops', 'area_name_snapshot', 'TEXT')
ensureColumn('vehicles', 'is_temporary', 'INTEGER NOT NULL DEFAULT 0')
ensureColumn('vehicles', 'temporary_date', 'TEXT')
ensureColumn('vehicles', 'vehicle_name', 'TEXT')
ensureColumn('vehicles', 'default_base_location_id', 'INTEGER REFERENCES operational_locations(id)')
ensureColumn('vehicles', 'official_sequence', 'INTEGER')
ensureColumn('vehicles', 'brand', 'TEXT')
ensureColumn('vehicles', 'model', 'TEXT')
ensureColumn('vehicles', 'manufacture_year', 'INTEGER')
ensureColumn('vehicles', 'registration_date', 'TEXT')
ensureColumn('vehicles', 'vehicle_type', 'TEXT')
ensureColumn('vehicles', 'chassis_number', 'TEXT')
ensureColumn('vehicles', 'engine_number', 'TEXT')
ensureColumn('vehicles', 'gross_vehicle_weight_kg', 'REAL')
ensureColumn('vehicles', 'unladen_weight_kg', 'REAL')
ensureColumn('vehicles', 'operational_status', "TEXT NOT NULL DEFAULT 'active'")
ensureColumn('vehicles', 'is_common', 'INTEGER NOT NULL DEFAULT 1')
ensureColumn('vehicles', 'is_external_support', 'INTEGER NOT NULL DEFAULT 0')
ensureColumn('vehicles', 'remark', 'TEXT')
ensureColumn('vehicles', 'sold_at', 'TEXT')
ensureColumn('employees', 'employment_status', "TEXT NOT NULL DEFAULT 'active'")
ensureColumn('employees', 'default_base_location_id', 'INTEGER REFERENCES operational_locations(id)')
ensureColumn('employees', 'default_area_id', 'INTEGER REFERENCES areas(id)')
ensureColumn('employees', 'employment_detail_status', 'TEXT')
ensureColumn('employees', 'employment_type', "TEXT NOT NULL DEFAULT 'Permanent'")
ensureColumn('employees', 'employment_start_date', 'TEXT')
ensureColumn('employees', 'employment_end_date', 'TEXT')
ensureColumn('employees', 'last_working_day', 'TEXT')
ensureColumn('employees', 'resignation_termination_reason', 'TEXT')
ensureColumn('employees', 'national_id_number', 'TEXT')
ensureColumn('employees', 'bank_name', 'TEXT')
ensureColumn('employees', 'bank_account_number', 'TEXT')
ensureColumn('employees', 'bank_account_holder_name', 'TEXT')
ensureColumn('employees', 'epf_number', 'TEXT')
ensureColumn('employees', 'socso_number', 'TEXT')
ensureColumn('temporary_locations', 'accuracy_m', 'REAL')
ensureColumn('temporary_locations', 'device_captured_at', 'TEXT')
ensureColumn('temporary_locations', 'server_received_at', 'TEXT')
ensureColumn('temporary_locations', 'employee_id', 'INTEGER REFERENCES employees(id)')
ensureColumn('temporary_locations', 'employment_period_id', 'INTEGER REFERENCES employee_employment_history(id)')
ensureColumn('dispatches', 'driver_employment_period_id', 'INTEGER REFERENCES employee_employment_history(id)')
ensureColumn('dispatches', 'assistant_employment_period_id', 'INTEGER REFERENCES employee_employment_history(id)')
ensureColumn('dispatch_vehicle_assistants', 'employment_period_id', 'INTEGER REFERENCES employee_employment_history(id)')
ensureColumn('temporary_locations', 'dispatch_id', 'INTEGER REFERENCES dispatches(id)')
ensureColumn('temporary_locations', 'dispatch_stop_id', 'INTEGER REFERENCES dispatch_stops(id)')
ensureColumn('temporary_locations', 'photo_storage_key', 'TEXT')
ensureColumn('temporary_locations', 'photo_original_name', 'TEXT')
ensureColumn('temporary_locations', 'photo_content_type', 'TEXT')
ensureColumn('temporary_locations', 'remark', 'TEXT')
ensureColumn('temporary_locations', 'review_decision', 'TEXT')
ensureColumn('temporary_locations', 'review_reason', 'TEXT')
ensureColumn('temporary_locations', 'reviewed_by_account_id', 'INTEGER REFERENCES auth_accounts(id)')
ensureColumn('temporary_locations', 'reviewed_by', 'TEXT')
ensureColumn('temporary_locations', 'reviewed_at', 'TEXT')
db.exec(`
  CREATE INDEX IF NOT EXISTS areas_zone_group_idx ON areas(zone_group_id, name);
  CREATE INDEX IF NOT EXISTS customers_status_idx ON customers(status,name);
  CREATE INDEX IF NOT EXISTS branches_status_idx ON branches(status,branch_name);
  CREATE UNIQUE INDEX IF NOT EXISTS operational_locations_code_idx ON operational_locations(location_code) WHERE location_code IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS employees_national_id_unique ON employees(national_id_number) WHERE national_id_number IS NOT NULL AND TRIM(national_id_number)<>'';
  CREATE UNIQUE INDEX IF NOT EXISTS employees_epf_unique ON employees(epf_number) WHERE epf_number IS NOT NULL AND TRIM(epf_number)<>'';
  CREATE UNIQUE INDEX IF NOT EXISTS employees_socso_unique ON employees(socso_number) WHERE socso_number IS NOT NULL AND TRIM(socso_number)<>'';
  CREATE TRIGGER IF NOT EXISTS areas_zone_required_insert BEFORE INSERT ON areas
  WHEN NEW.zone_group_id IS NULL BEGIN SELECT RAISE(ABORT,'Area must belong to a Zone Group'); END;
  CREATE TRIGGER IF NOT EXISTS areas_zone_required_update BEFORE UPDATE OF zone_group_id ON areas
  WHEN NEW.zone_group_id IS NULL BEGIN SELECT RAISE(ABORT,'Area must belong to a Zone Group'); END;
`)

const currentVersion = Number(db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_meta').get().version)
if (currentVersion === 0) {
  db.prepare('INSERT INTO schema_meta (version) VALUES (?)').run(SCHEMA_VERSION)
} else {
  if (currentVersion < 2) db.exec(`
    PRAGMA foreign_keys = OFF;
    BEGIN IMMEDIATE;
    ALTER TABLE stop_step_records RENAME TO stop_step_records_v1;
    CREATE TABLE stop_step_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dispatch_stop_id INTEGER NOT NULL REFERENCES dispatch_stops(id) ON DELETE CASCADE,
      step_key TEXT NOT NULL,
      completed_by INTEGER REFERENCES users(id),
      completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      payload_json TEXT,
      UNIQUE(dispatch_stop_id, step_key)
    );
    INSERT INTO stop_step_records (id, dispatch_stop_id, step_key, completed_by, completed_at, payload_json)
      SELECT id, dispatch_stop_id, step_key, completed_by, completed_at, payload_json FROM stop_step_records_v1;
    DROP TABLE stop_step_records_v1;
    INSERT INTO schema_meta (version) VALUES (2);
    COMMIT;
    PRAGMA foreign_keys = ON;
  `)
  if (currentVersion < 3) db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (3)').run()
  if (currentVersion < 4) db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (4)').run()
  if (currentVersion < 5) db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (5)').run()
  if (currentVersion < 6) db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (6)').run()
  if (currentVersion < 7) db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (7)').run()
  if (currentVersion < 8) db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (8)').run()
  if (currentVersion < 9) {
    const groups = db.prepare('SELECT id FROM zone_groups ORDER BY sort_order,id LIMIT 5').all()
    const drivers = db.prepare("SELECT DISTINCT TRIM(default_driver_name) driver FROM areas WHERE TRIM(COALESCE(default_driver_name,''))<>'' ORDER BY driver LIMIT 5").all()
    for (let index=0; index<drivers.length && index<groups.length; index+=1) {
      db.prepare('UPDATE zone_groups SET source_driver=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(drivers[index].driver,groups[index].id)
      db.prepare('UPDATE areas SET zone_group_id=? WHERE TRIM(default_driver_name)=?').run(groups[index].id,drivers[index].driver)
    }
    if (groups[0]) db.prepare('UPDATE areas SET zone_group_id=? WHERE zone_group_id IS NULL').run(groups[0].id)
    db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (9)').run()
  }
  if (currentVersion < 10) db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (10)').run()
  if (currentVersion < 11) {
    db.exec(`
      UPDATE dispatch_stops SET
        zone_group_id_snapshot=(SELECT a.zone_group_id FROM branches b LEFT JOIN areas a ON a.id=b.area_id WHERE b.id=dispatch_stops.branch_id),
        zone_group_name_snapshot=(SELECT z.name FROM branches b LEFT JOIN areas a ON a.id=b.area_id LEFT JOIN zone_groups z ON z.id=a.zone_group_id WHERE b.id=dispatch_stops.branch_id),
        area_name_snapshot=(SELECT a.name FROM branches b LEFT JOIN areas a ON a.id=b.area_id WHERE b.id=dispatch_stops.branch_id)
      WHERE zone_group_name_snapshot IS NULL;
      UPDATE zone_groups SET code='KUCHING-A',name='Kuching A — BDC',sort_order=1,is_active=1 WHERE id=1;
      UPDATE zone_groups SET code='KUCHING-B',name='Kuching B — Matang',sort_order=2,is_active=1 WHERE id=2;
      UPDATE zone_groups SET code='SERIAN-A',name='Serian A',sort_order=3,is_active=1 WHERE id=3;
      UPDATE zone_groups SET code='SERIAN-B',name='Serian B — Penrissen',sort_order=4,is_active=1 WHERE id=4;
      UPDATE zone_groups SET code='SAMARAHAN-A',name='Samarahan A',sort_order=5,is_active=1 WHERE id=5;
      INSERT OR IGNORE INTO zone_groups(code,name,sort_order,is_active) VALUES('SAMARAHAN-B','Samarahan B',6,1);
      INSERT OR IGNORE INTO zone_groups(code,name,sort_order,is_active) VALUES('LUNDU-BAU','Lundu / Bau',7,1);
      UPDATE areas SET zone_assignment_status='pending_confirmation';
      UPDATE areas SET zone_group_id=(SELECT id FROM zone_groups WHERE code='LUNDU-BAU'),zone_assignment_status='confirmed',updated_at=CURRENT_TIMESTAMP
      WHERE UPPER(name) LIKE '%LUNDU%' OR UPPER(name)='BAU';
    `)
    db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (11)').run()
  }
  if (currentVersion < 12) {
    db.exec(`
      UPDATE areas SET confirmed_zone_group_id=zone_group_id WHERE confirmed_zone_group_id IS NULL;
    `)
    db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (12)').run()
  }
  if (currentVersion < 13) db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (13)').run()
  if (currentVersion < 14) {
    db.exec(`
      UPDATE customers SET
        default_payment_type=COALESCE(default_payment_type,payment_type),
        status=CASE WHEN is_active=1 THEN 'active' ELSE 'paused' END,
        created_at=COALESCE(created_at,updated_at,CURRENT_TIMESTAMP);
      UPDATE branches SET
        status=CASE WHEN is_active=1 THEN 'active' ELSE 'paused' END,
        collection_frequency=COALESCE(collection_frequency,(SELECT GROUP_CONCAT(DISTINCT frequency) FROM branch_schedules s WHERE s.branch_id=branches.id)),
        assigned_weekdays=COALESCE(assigned_weekdays,(SELECT GROUP_CONCAT(DISTINCT days_of_week) FROM branch_schedules s WHERE s.branch_id=branches.id)),
        created_at=COALESCE(created_at,updated_at,CURRENT_TIMESTAMP);
      UPDATE areas SET zone_confirmed_by=COALESCE(zone_confirmed_by,'Legacy Supervisor Confirmation'),zone_confirmed_at=COALESCE(zone_confirmed_at,updated_at,CURRENT_TIMESTAMP)
      WHERE zone_assignment_status='confirmed' AND confirmed_zone_group_id IS NOT NULL;
      UPDATE operational_locations SET operational_type=COALESCE(operational_type,CASE location_type WHEN 'depot' THEN 'Company Yard' WHEN 'employee_home' THEN 'Employee Base' WHEN 'factory' THEN 'Buyer' ELSE 'Other' END),created_at=COALESCE(created_at,updated_at,CURRENT_TIMESTAMP);
    `)
    db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (14)').run()
  }
  if (currentVersion < 15) db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (15)').run()
  if (currentVersion < 16) {
    db.exec(`
      INSERT INTO employee_employment_history(employee_id,start_date,end_date,last_working_day,employment_status,employment_type,primary_job_role,secondary_job_roles,resignation_or_termination_reason,rehire_flag,created_by)
      SELECT e.id,e.employment_start_date,e.employment_end_date,e.last_working_day,COALESCE(e.employment_detail_status,e.employment_status),COALESCE(e.employment_type,'Permanent'),e.job_role,
        (SELECT GROUP_CONCAT(role,'|') FROM employee_job_roles r WHERE r.employee_id=e.id AND r.is_primary=0 AND r.is_active=1),e.resignation_termination_reason,0,'Schema v16 migration'
      FROM employees e WHERE NOT EXISTS(SELECT 1 FROM employee_employment_history h WHERE h.employee_id=e.id);
    `)
    db.prepare('INSERT OR IGNORE INTO schema_meta (version) VALUES (16)').run()
  }
  if (currentVersion < 17) applyV17Migration(db)
  if (currentVersion < 18) applyV18Migration(db)
  if (currentVersion < 19) applyV19Migration(db)
  if (currentVersion < 20) applyV20Migration(db)
  if (currentVersion < 21) applyV21Migration(db)
  if (currentVersion < 22) applyV22Migration(db)
  if (currentVersion < 23) applyV23Migration(db)
  if (currentVersion < 24) applyV24Migration(db)
  if (currentVersion < 25) applyV25Migration(db)
  if (currentVersion < 26) applyV26Migration(db)
}
syncLegacyOccPrices(db)
syncV18BranchPricesToV19(db)
seedFixedOccPriceGroups(db)
seedV22MasterData(db)
const materialSchemaVersion=Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)
const hasMaterialCategories=Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='material_categories'").get())
if(materialSchemaVersion<24)applyV24Migration(db)
else if(!hasMaterialCategories||materialSchemaVersion===24)seedV24Data(db)
if(!hasMaterialCategories||Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)<25)applyV25Migration(db)
if(Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)<26)applyV26Migration(db)
else ensureV26Schema(db)
const finalSchemaVersion=Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)
if(finalSchemaVersion===44)applyV45Migration(db)
else if(finalSchemaVersion>=45)ensureV45Schema(db)
const postV45SchemaVersion=Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)
if(postV45SchemaVersion===45)applyV46Migration(db)
else if(postV45SchemaVersion>=46)ensureV46Schema(db)
const postV46SchemaVersion=Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)
if(postV46SchemaVersion===46)applyV47Migration(db)
else if(postV46SchemaVersion>=47)ensureV47Schema(db)
const postV47SchemaVersion=Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)
if(postV47SchemaVersion===47)applyV48Migration(db)
else if(postV47SchemaVersion>=48)ensureV48Schema(db)
const postV48SchemaVersion=Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)
if(postV48SchemaVersion===48)applyV49Migration(db)
else if(postV48SchemaVersion>=49)ensureV49Schema(db)
const postV49SchemaVersion=Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)
if(postV49SchemaVersion===49)applyV50Migration(db)
else if(postV49SchemaVersion>=50)ensureV50Schema(db)
const postV50SchemaVersion=Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)
if(postV50SchemaVersion===50)applyV51Migration(db)
else if(postV50SchemaVersion>=51)ensureV51Schema(db)
const postV51SchemaVersion=Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)
if(postV51SchemaVersion===51)applyV52Migration(db)
else if(postV51SchemaVersion>=52)ensureV52Schema(db)
const postV52SchemaVersion=Number(db.prepare('SELECT COALESCE(MAX(version),0) version FROM schema_meta').get().version)
if(postV52SchemaVersion===52)applyV53Migration(db)
else if(postV52SchemaVersion>=53)ensureV53Schema(db)
const postV53Version=Number(db.prepare('SELECT MAX(version) v FROM schema_meta').get().v)
if(postV53Version===53)applyV54Migration(db)
else if(postV53Version>=54)ensureV54Schema(db)
const postV54Version=Number(db.prepare('SELECT MAX(version) v FROM schema_meta').get().v)
if(postV54Version===54)applyV55Migration(db)
else if(postV54Version>=55)ensureV55Schema(db)
const postV55Version=Number(db.prepare('SELECT MAX(version) v FROM schema_meta').get().v)
if(postV55Version===55)applyV56Migration(db)
else if(postV55Version>=56)ensureV56Schema(db)
const postV56Version=Number(db.prepare('SELECT MAX(version) v FROM schema_meta').get().v)
if(postV56Version===56)applyV57Migration(db)
else if(postV56Version>=57)ensureV57Schema(db)
const postV57Version=Number(db.prepare('SELECT MAX(version) v FROM schema_meta').get().v)
if(postV57Version===57)applyV58Migration(db)
else if(postV57Version>=58)ensureV58Schema(db)
const postV58Version=Number(db.prepare('SELECT MAX(version) v FROM schema_meta').get().v)
if(postV58Version===58)applyV59Migration(db)
else if(postV58Version>=59)ensureV59Schema(db)
const postV59Version=Number(db.prepare('SELECT MAX(version) v FROM schema_meta').get().v)
if(postV59Version===59)applyV60Migration(db)
else if(postV59Version>=60)ensureV60Schema(db)
applyV61Migration(db)
applyV62Migration(db)
applyV63Migration(db)
applyV64Migration(db)
applyV65Migration(db)
applyV66Migration(db)
applyV67Migration(db)
applyV68Migration(db)
applyV69Migration(db)
applyV70Migration(db)
applyV71Migration(db)
applyV72Migration(db)
applyV73Migration(db)
applyV74Migration(db)
applyV75Migration(db)
applyV76Migration(db)
applyV77Migration(db)
applyV78Migration(db)
applyV79Migration(db)
applyV80Migration(db)
applyV81Migration(db)
applyV82Migration(db)
applyV83Migration(db)
applyV84Migration(db)
applyV85Migration(db)
applyV86Migration(db)
ensureEmployeePointsSchema(db)
const officialVehicles = [
  ['Lorry 1','QAV3468','available',0,null],
  ['Lorry 2','QAA4293N','active',1,null],
  ['Lorry 3','QAB1225B','active',1,null],
  ['Lorry 4','QM3028M','active',1,'Hino'],
  ['Lorry 5','QTY5028','active',1,'Hino'],
  ['Lorry 6','QM630S','active',1,'Foton']
]

function normalizeOfficialVehicles() {
  db.exec('BEGIN IMMEDIATE')
  try {
    for (let index=0; index<officialVehicles.length; index+=1) {
      const [code,registration,operationalStatus,isCommon,existingName]=officialVehicles[index]
      const sequence=index+1
      let target=db.prepare('SELECT * FROM vehicles WHERE official_sequence=? OR vehicle_code=? ORDER BY id LIMIT 1').get(sequence,code)
      const plateMatch=db.prepare("SELECT * FROM vehicles WHERE REPLACE(REPLACE(UPPER(COALESCE(registration_number,'')),' ',''),'-','')=? ORDER BY id LIMIT 1").get(registration)
      if(!target&&plateMatch)target=plateMatch
      if(!target){const result=db.prepare(`INSERT INTO vehicles(vehicle_code,registration_number,status,operational_status,official_sequence,is_common,vehicle_name) VALUES(?,?,'available',?,?,?,?)`).run(code,registration,operationalStatus,sequence,isCommon,existingName);target={id:Number(result.lastInsertRowid)}}
      if(plateMatch&&plateMatch.id!==target.id){
        for(const [table,column] of [['dispatches','vehicle_id'],['special_collection_requests','vehicle_id']])db.prepare(`UPDATE ${table} SET ${column}=? WHERE ${column}=?`).run(target.id,plateMatch.id)
        db.prepare('UPDATE vehicles SET vehicle_name=COALESCE(?,vehicle_name),capacity_kg=COALESCE(?,capacity_kg),default_base_location_id=COALESCE(?,default_base_location_id),remark=COALESCE(remark,?) WHERE id=?').run(plateMatch.vehicle_name,plateMatch.capacity_kg,plateMatch.default_base_location_id,`Merged legacy vehicle record #${plateMatch.id}`,target.id)
        db.prepare('DELETE FROM vehicles WHERE id=?').run(plateMatch.id)
      }
      db.prepare(`UPDATE vehicles SET vehicle_code=?,registration_number=?,official_sequence=?,operational_status=?,is_common=?,status='available',is_temporary=0,temporary_date=NULL,vehicle_name=COALESCE(vehicle_name,?),updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND (vehicle_code IS NOT ? OR registration_number IS NOT ? OR official_sequence IS NOT ? OR operational_status IS NOT ? OR is_common IS NOT ? OR status IS NOT 'available' OR is_temporary IS NOT 0 OR temporary_date IS NOT NULL OR vehicle_name IS NOT COALESCE(vehicle_name,?))`).run(code,registration,sequence,operationalStatus,isCommon,existingName,target.id,code,registration,sequence,operationalStatus,isCommon,existingName)
    }
    let sold=db.prepare("SELECT * FROM vehicles WHERE REPLACE(REPLACE(UPPER(COALESCE(registration_number,'')),' ',''),'-','')='QTW2704'").get()
    if(!sold){const result=db.prepare("INSERT INTO vehicles(vehicle_code,registration_number,status,operational_status,is_common,sold_at,remark) VALUES('Former Vehicle','QTW2704','inactive','sold',0,CURRENT_TIMESTAMP,'Vehicle sold; retained for history only')").run();sold={id:Number(result.lastInsertRowid)}}
    db.prepare("UPDATE vehicles SET operational_status='sold',status='inactive',official_sequence=NULL,is_common=0,sold_at=COALESCE(sold_at,CURRENT_TIMESTAMP),updated_at=CURRENT_TIMESTAMP WHERE id=? AND is_external_support=0 AND (operational_status IS NOT 'sold' OR status IS NOT 'inactive' OR official_sequence IS NOT NULL OR is_common IS NOT 0 OR sold_at IS NULL)").run(sold.id)
    db.exec('COMMIT')
  } catch(error){db.exec('ROLLBACK');throw error}
}
if(!sandboxMode){normalizeOfficialVehicles();enableQtw2704Support(db)}
db.exec(`
  INSERT OR IGNORE INTO employee_job_roles(employee_id,role,is_primary,created_by)
  SELECT id,
    CASE lower(trim(COALESCE(job_role,''))) WHEN 'driver' THEN 'Driver' WHEN 'assistant' THEN 'Attendant / Crew' WHEN 'crew' THEN 'Attendant / Crew' WHEN 'supervisor' THEN 'Supervisor' WHEN 'office' THEN 'Office' WHEN 'admin' THEN 'Admin' WHEN 'mechanic' THEN 'Mechanic / Workshop' ELSE 'Other' END,
    1,'Schema v15 migration' FROM employees;
`)
db.exec(`CREATE TRIGGER IF NOT EXISTS sold_vehicle_no_delete BEFORE DELETE ON vehicles WHEN OLD.operational_status='sold' BEGIN SELECT RAISE(ABORT,'Sold vehicle history cannot be deleted'); END;`)

ensureGpsExceptionSchema(db)
ensureDriverPlanSchema(db)
ensureRepeatDateSchema(db)

ensureOccSharedPrices(db)
ensureOccCurrentPrices(db)
applyDueOccPrices(db)
ensureCustomerDatePromiseSchema(db)

ensurePurchaseBackfillSchema(db)

const integrityResult = db.prepare('PRAGMA integrity_check').get()
if (integrityResult.integrity_check !== 'ok') throw new Error(`Database integrity check failed: ${integrityResult.integrity_check}`)

export function getSystemStatus() {
  const tableNames = ['driver_defer_requests','weekly_route_plans','weekly_route_plan_stops','unloading_weight_records','purchase_bills','purchase_bill_items','purchase_payment_proofs','materials','material_products','material_price_levels','branch_product_availability','customer_product_pricing','legacy_item_product_mappings','branch_material_prices','material_price_history','branch_material_price_history','dispatch_stop_material_prices','customer_material_pricing','customer_material_pricing_history','branch_material_price_selections','branch_material_price_selection_history','users','auth_accounts','auth_sessions','auth_audit_logs','auth_account_change_history','auth_account_permissions','customers','branches','branch_schedules','zone_groups','areas','zone_boundaries','gps_zone_recommendations','gps_zone_decisions','employees','employee_employment_history','employee_change_history','employee_documents','employee_sensitive_access_logs','vehicles','vehicle_documents','vehicle_maintenance_records','vehicle_fuel_records','vehicle_tyre_records','vehicle_compliance_reminders','vehicle_status_history','vehicle_usage_history','buyers','operational_locations','master_change_history','data_transfer_logs','dispatches','dispatch_stops','dispatch_days','dispatch_trips','special_collection_requests','schedule_exceptions','temporary_locations','gps_migration_batches','gps_migration_rows','stop_documents','import_batches','import_errors','jodoo_sync_events','jodoo_outbox_jobs']
  tableNames.unshift('daily_route_approvals','weekly_route_definitions','daily_route_assignments','cash_float_accounts','cash_float_transactions','cash_float_alerts')
  const counts = Object.fromEntries(tableNames.map((table) => [table, db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count]))
  return { database: 'connected', schemaVersion: SCHEMA_VERSION, counts }
}

db.exec("CREATE TRIGGER IF NOT EXISTS external_support_vehicle_no_delete BEFORE DELETE ON vehicles WHEN OLD.is_external_support=1 BEGIN SELECT RAISE(ABORT,'External support vehicle history cannot be deleted'); END;")

repairGpsRequestLinks(db)
