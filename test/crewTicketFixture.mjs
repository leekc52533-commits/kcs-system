import {DatabaseSync} from 'node:sqlite'
import {schemaSql} from '../server/schema.mjs'
export const today='2026-09-18',driver={employeeId:1,role:'driver',today},crew={employeeId:2,role:'crew',today}
export function fixture(){const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;'+schemaSql);db.exec(`
INSERT INTO employees(id,employee_code,name,job_role,employment_status,is_active) VALUES(1,'D1','Driver A','Driver','active',1),(2,'C1','Attendant B','crew','active',1),(3,'D2','Driver C','Driver','active',1),(4,'C2','Attendant D','crew','active',1);
INSERT INTO vehicles(id,vehicle_code,registration_number,status,operational_status) VALUES(1,'V1','AAA111','available','active'),(2,'V2','BBB222','available','active');
INSERT INTO weekly_dispatch_plans(id,week_start,status) VALUES(1,'2026-09-14','approved');
INSERT INTO dispatch_days(id,weekly_plan_id,dispatch_date,status) VALUES(1,1,'2026-09-18','in_progress');
INSERT INTO dispatches(id,dispatch_date,vehicle_id,driver_id,status) VALUES(1,'2026-09-18',1,1,'in_progress'),(2,'2026-09-18',2,3,'in_progress');
INSERT INTO dispatch_trips(id,dispatch_day_id,dispatch_id,trip_number,execution_status) VALUES(1,1,1,1,'in_progress'),(2,1,2,1,'in_progress');
INSERT INTO dispatch_vehicle_assistants(dispatch_day_id,vehicle_id,employee_id) VALUES(1,1,2),(1,2,4);
`);return db}
export function record(db,id=1,who=1,vehicle=1){db.prepare(`INSERT INTO unloading_weight_records(id,dispatch_trip_id,dispatch_day_id,vehicle_id,driver_employee_id,service_date,trip_number,vehicle_code_snapshot,driver_name_snapshot,photo_storage_key,photo_original_name,photo_content_type,photo_size_bytes,weighed_at) VALUES(?,1,1,?,?,?,1,'V1','Driver',?,'test.png','image/png',8,CURRENT_TIMESTAMP)`).run(id,vehicle,who,today,'test-'+id)}
