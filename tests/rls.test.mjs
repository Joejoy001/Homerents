import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const uuid = i => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const [manager, admin, agent, ownerA, ownerB, noProfile] = [1,2,3,4,5,6].map(uuid);
const [orgA,orgB,propA,propB,unitA,unitB,guestA,guestB,stayA,stayB] = [10,11,20,21,30,31,40,41,50,51].map(uuid);
const lit = value => `'${value}'`;
async function as(role, id, sql) {
 await db.exec(`begin; set local role ${role};`);
 try { await db.query(`select set_config('request.jwt.claim.sub',$1,true)`, [id ?? '']); return (await db.query(sql)).rows; }
 finally { await db.exec('rollback'); }
}
const who = (id,sql) => as('authenticated',id,sql);
const list = (id,table) => who(id,`select * from public.${table} order by id`);
const denied = {code:'42501'};
before(async () => {
 // Embedded PostgreSQL: real privileges, RLS and triggers. Minimal test doubles
 // only for the Supabase-managed Auth identity accessor and Storage catalogs.
 await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage;
  create table auth.users(id uuid primary key,email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth to anon,authenticated,service_role;
  create table storage.buckets(id text primary key,name text not null,public boolean not null);
  create table storage.objects(id uuid, bucket_id text references storage.buckets(id), name text, metadata jsonb);
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon,authenticated;
  grant select on storage.objects to anon,authenticated;
 `);
 for (const file of ['20261212000100_schema.sql','20261212000200_access.sql','20261212000300_records.sql','20261212000400_manual_payments.sql','20261213053000_workspace_visibility.sql','20261213054000_finance_payments.sql','20261213055000_paystack.sql','20261213060000_repair_costs.sql','20261213061000_statements_payouts.sql','20261213062000_finance_dashboards.sql']) await db.exec(await readFile(new URL(`../supabase/migrations/${file}`,import.meta.url),'utf8'));
 await db.exec(`
  insert into auth.users(id) values ${[manager,admin,agent,ownerA,ownerB,noProfile].map(id=>`(${lit(id)})`).join(',')};
  insert into owners(id,name,email) values ('${orgA}','Owner Alpha','a@example.com'),('${orgB}','Owner Beta','b@example.com');
  insert into profiles(id,full_name,email,role,owner_id) values
    ('${manager}','Test Manager','manager@example.com','manager',null), ('${admin}','Test Admin','admin@example.com','admin',null),
    ('${agent}','Test Agent','agent@example.com','agent',null), ('${ownerA}','Owner Alpha','a@example.com','owner','${orgA}'),
    ('${ownerB}','Owner Beta','b@example.com','owner','${orgB}');
  insert into properties(id,owner_id,name,address) values ('${propA}','${orgA}','Test A','Fake Address A'),('${propB}','${orgB}','Test B','Fake Address B');
  insert into units(id,property_id,unit_label,unit_type,billing_cycle,amount) values ('${unitA}','${propA}','A1','regular','monthly',10000),('${unitB}','${propB}','B1','shortlet','daily',20000);
  insert into occupants(id,full_name,email,phone) values ('${guestA}','Tenant Alpha','alpha@example.com','fake A'),('${guestB}','Tenant Beta','beta@example.com','fake B');
  insert into stays(id,unit_id,occupant_id,status,start_at,expires_at) values ('${stayA}','${unitA}','${guestA}','active','2026-11-01 11:00Z','2026-12-01 11:00Z'),('${stayB}','${unitB}','${guestB}','active','2026-11-30 11:00Z','2026-12-01 11:00Z');
  insert into payments(stay_id,unit_id,method,status,amount,total_charged,reference,paid_at,confirmed_at) values
    ('${stayA}','${unitA}','cash','paid',10000,10000,'paid-a',now(),now()),('${stayB}','${unitB}','paystack','paid',20000,20000,'paid-b',now(),now());
  insert into payments(stay_id,unit_id,method,amount,total_charged,reference) values ('${stayA}','${unitA}','transfer',10000,10000,'pending-a');
  insert into repairs(unit_id,reported_by,description,status,fixed_at,total_cost) values ('${unitA}','${agent}','Fix A','fixed',now(),2500),('${unitB}','${agent}','Fix B','fixed',now(),4500);
  insert into payouts(owner_id,type,amount,paid_at,method,reference,recorded_by) values
    ('${orgA}','owner_payout',1000,now(),'transfer','payout-a','${admin}'),('${orgB}','owner_payout',1000,now(),'transfer','payout-b','${admin}'),(null,'management_fee',1000,now(),'transfer','payout-fee','${admin}');
  insert into statements(owner_id,period_start,period_end,rent_collected,commission_rate,commission_amount,repairs_total,amount_owed) values
    ('${orgA}','2026-10-01','2027-01-01',10000,.09,900,500,8600),('${orgB}','2026-10-01','2027-01-01',20000,.09,1800,500,17700);
  insert into notifications(recipient_role,message) values ('admin','Test reminder');
  insert into storage.objects(id,bucket_id,name) values (gen_random_uuid(),'receipts','fake');
 `);
});
after(async () => { await db.close(); });
test('all 17 application tables have RLS', async () => {
 const {rows} = await db.query("select relname,relrowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r'");
 assert.equal(rows.length,17); assert.ok(rows.every(row=>row.relrowsecurity));
});
test('anonymous clients cannot read records or call owner RPCs', async () => {
 for (const statement of ['select * from public.properties','select * from public.stays','select * from public.owner_tenant_names()']) await assert.rejects(as('anon',null,statement),denied);
});
test('both owners only see their own properties and units', async () => {
 for(const [owner,prop,unit] of [[ownerA,propA,unitA],[ownerB,propB,unitB]]) {
  assert.deepEqual((await list(owner,'properties')).map(r=>r.id),[prop]);
  assert.deepEqual((await list(owner,'units')).map(r=>r.id),[unit]);
 }
});
test('owners see only their own payouts and statements, never management fees', async () => {
 for(const [owner,org] of [[ownerA,orgA],[ownerB,orgB]]) for(const table of ['payouts','statements']) assert.deepEqual((await list(owner,table)).map(r=>r.owner_id),[org]);
 assert.equal((await list(admin,'payouts')).length,3);
 assert.equal((await list(admin,'statements')).length,2);
});
test('owner sees tenant name only — no contact information, occupant IDs or raw stays', async () => {
 assert.deepEqual(await who(ownerA,'select * from public.owner_tenant_names()'),[{stay_id:stayA,unit_id:unitA,tenant_name:'Tenant Alpha'}]);
 assert.equal((await who(ownerB,'select * from public.owner_tenant_names()'))[0].tenant_name,'Tenant Beta');
 assert.deepEqual(await list(ownerA,'occupants'),[]);
 assert.deepEqual(await who(ownerA,'select id,occupant_id from public.stays'),[]);
});
test('no authenticated client can read stay capability tokens', async () => {
 for(const id of [ownerA,agent,admin,manager]) await assert.rejects(who(id,'select pay_token from public.stays'),denied);
});
test('owner rent and repairs projections exclude other owners and private metadata', async () => {
 const rent = await who(ownerA,'select * from public.owner_paid_rent()');
 assert.equal(rent.length,1); assert.equal(rent[0].unit_id,unitA); assert.equal(rent[0].amount,'10000.00');
 assert.deepEqual(Object.keys(rent[0]).sort(),['amount','paid_at','unit_id']);
 const repairs = await who(ownerA,'select * from public.owner_repairs()');
 assert.equal(repairs.length,1); assert.equal(repairs[0].unit_id,unitA); assert.ok(!('receipt_path' in repairs[0]));
 assert.deepEqual(await list(ownerA,'payments'),[]); assert.deepEqual(await list(ownerA,'repairs'),[]);
});
test('both owners are limited to their own paid rent and never see invoice identifiers',async()=>{
 for(const [owner,expected] of [[ownerA,unitA],[ownerB,unitB]]){
  const rent=await who(owner,'select * from public.owner_paid_rent()');
  assert.deepEqual(rent.map(r=>r.unit_id),[expected]);
  assert.deepEqual(Object.keys(rent[0]).sort(),['amount','paid_at','unit_id']);
  assert.deepEqual(await who(owner,'select invoice_number,invoice_pdf_path,invoice_sent_at from public.payments'),[]);
  await assert.rejects(who(owner,'select * from public.invoice_jobs'),denied);
 }
});
test('agent cannot read payouts or statements despite existing rows', async () => {
 assert.deepEqual(await list(agent,'payouts'),[]); assert.deepEqual(await list(agent,'statements'),[]);
 assert.ok((await list(manager,'payouts')).length>0 && (await list(manager,'statements')).length>0);
 await assert.rejects(who(agent,"update public.statements set pdf_path='statements/fake.pdf'"),denied);
});
test('agent can change status and availability, but not labels or rent', async () => {
 assert.deepEqual(await who(agent,`update public.units set status='under_fixing',available_from='2026-12-20' where id='${unitA}' returning status`),[{status:'under_fixing'}]);
 for(const set of ["unit_label='changed'","amount=1"]) await assert.rejects(who(agent,`update public.units set ${set} where id='${unitA}' returning id`),denied);
 assert.equal((await who(manager,`update public.units set amount=15000 where id='${unitA}' returning id`)).length,1);
});
test('owner cannot write their own unit', async () => {
 assert.deepEqual(await who(ownerA,`update public.units set status='rented' where id='${unitA}' returning id`),[]);
});
test('agent can file cash and transfer claims but cannot edit payments directly', async () => {
 const record=method=>`select public.record_manual_payment('${stayA}',1,'${method}','bank-17','${uuid(701)}') as id`;
 assert.equal((await who(agent,record('cash'))).length,1);
 assert.equal((await who(agent,record('transfer'))).length,1);
 await assert.rejects(who(agent,"update public.payments set status='paid' where reference='paid-b'"),denied);
 await assert.rejects(who(agent,`insert into public.payments(stay_id,unit_id,amount,total_charged,method,reference,entered_by) values ('${stayA}','${unitA}',1,1,'cash','manual','${agent}')`),denied);
 assert.deepEqual((await list(agent,'payments')).map(row=>row.method),['cash']);
});
test('admins can record a payout only through the actor-bound RPC', async () => {
 const direct = `insert into public.payouts(owner_id,type,amount,paid_at,method,reference,recorded_by) values ('${orgA}','owner_payout',500,now(),'transfer','temporary','${manager}')`;
 await assert.rejects(who(admin,direct),denied);
 const rpc=`select public.record_business_payout('${orgA}','owner_payout',500,statement_timestamp(),'transfer','DEMO-PAYOUT',null) as id`;
 assert.equal((await who(admin,rpc)).length,1);await assert.rejects(who(agent,rpc),denied);
});
test('self-escalation and owner linkage changes are forbidden', async () => {
 await assert.rejects(who(agent,`update public.profiles set role='manager' where id='${agent}'`),denied);
 await assert.rejects(who(ownerA,`update public.profiles set owner_id='${orgB}' where id='${ownerA}'`),denied);
 assert.equal((await list(agent,'profiles')).length,1);
 assert.deepEqual(await list(noProfile,'units'),[]);
});
test('settings and owner records are manager-only', async () => {
 for (const id of [ownerA,admin,agent]) for (const table of ['settings','owners']) assert.deepEqual(await list(id,table),[]);
 assert.equal((await list(manager,'owners')).length,2); assert.ok((await list(manager,'settings')).length > 0);
});
test('financial records cannot be deleted even via service role', async () => {
 for (const table of ['payments','payouts','statements']) {
   await assert.rejects(who(manager,`delete from public.${table}`),denied);
   await assert.rejects(as('service_role',null,`delete from public.${table}`),denied);
 }
});
test('manager audit contains field names only and authenticated actors; agents cannot read audit', async () => {
 assert.deepEqual(await list(agent,'audit_events'),[]);
 await db.exec(`begin; set local role authenticated; select set_config('request.jwt.claim.sub','${manager}',true); update public.units set amount=11000 where id='${unitA}';`);
 try {
  const {rows} = await db.query(`select actor_id, changed_fields from public.audit_events where entity_id='${unitA}' and action='UPDATE'`);
  assert.deepEqual(rows,[{actor_id:manager,changed_fields:['amount']}]);
 } finally { await db.exec('rollback'); }
});
test('all file buckets are private with no application user object access yet', async () => {
 const {rows} = await db.query('select id,public from storage.buckets order by id');
 assert.deepEqual(rows,[{id:'invoices',public:false},{id:'receipts',public:false},{id:'statements',public:false}]);
 assert.deepEqual(await who(ownerA,'select * from storage.objects'),[]);
});
test('every stay deadline must be noon Lagos time', async () => {
 await assert.rejects(who(admin,`update public.stays set expires_at='2027-01-01 12:00Z' where id='${stayA}'`),{code:'23514'});
 assert.equal((await who(admin,`update public.stays set expires_at='2027-01-01 11:00Z' where id='${stayA}' returning id`)).length,1);
});

test('staff can edit occupant records; owners cannot write them', async () => {
 for (const staff of [manager,admin,agent]) {
  const rows=await who(staff,`update public.occupants set full_name='Updated name' where id='${guestA}' returning full_name`);
  assert.deepEqual(rows,[{full_name:'Updated name'}]);
 }
 assert.deepEqual(await who(ownerA,`update public.occupants set full_name='Forbidden' where id='${guestA}' returning id`),[]);
});
test('an agent can end an active stay once; owners cannot end their own stays', async () => {
 assert.deepEqual(await who(ownerA,`select public.end_active_stay('${stayA}') as id`),[{id:null}]);
 await db.exec(`begin; set local role authenticated; select set_config('request.jwt.claim.sub','${agent}',true);`);
 try {
  const {rows}=await db.query(`select public.end_active_stay('${stayA}') as id`);
  assert.deepEqual(rows,[{id:stayA}]);
  const status=await db.query(`select status,ended_at from public.stays where id='${stayA}'`);
  assert.equal(status.rows[0].status,'ended'); assert.ok(status.rows[0].ended_at instanceof Date);
  const repeated=await db.query(`select public.end_active_stay('${stayA}') as id`);
  assert.deepEqual(repeated.rows,[{id:null}]);
  await assert.rejects(db.query(`update public.stays set status='active',ended_at=null where id='${stayA}'`),{code:'23514'});
 } finally { await db.exec('rollback'); }
});
const sampleImport={owner_id:orgA,property_name:'CSV New Court',property_address:'Fake address',unit_label:'C1',unit_type:'shortlet',billing_cycle:'daily',amount:'120000.25',status:'available'};
test('manager can import multiple units into a new property, staff and owner cannot', async () => {
 const data=JSON.stringify([sampleImport,{...sampleImport,unit_label:'C2'}]);
 const sql=`select public.import_property_units('${data}'::jsonb) as count`;
 assert.deepEqual(await who(manager,sql),[{count:2}]);
 for(const id of [admin,agent,ownerA,noProfile])await assert.rejects(who(id,sql),denied);
 await assert.rejects(as('anon',null,sql),denied);
});
test('CSV import rolls back the entire batch on an existing unit conflict', async () => {
 const duplicate={...sampleImport,property_name:'Test A',property_address:'Fake Address A',unit_label:'a1'};
 await db.exec(`begin; set local role authenticated; select set_config('request.jwt.claim.sub','${manager}',true); savepoint upload;`);
 try {
  await assert.rejects(db.query('select public.import_property_units($1::jsonb)',[JSON.stringify([sampleImport,duplicate])]),{code:'23505'});
  await db.exec('rollback to savepoint upload');
  const {rows}=await db.query("select id from public.properties where name='CSV New Court'");assert.deepEqual(rows,[]);
 } finally {await db.exec('rollback');}
});
test('unit labels and owner property names are case-insensitively unique', async () => {
 await assert.rejects(who(manager,`insert into public.properties(owner_id,name,address) values ('${orgA}','test a','different')`),{code:'23505'});
 await assert.rejects(who(manager,`insert into public.units(property_id,unit_label,unit_type,billing_cycle,amount) values ('${propA}','a1','regular','monthly',100)`),{code:'23505'});
});

async function paymentTransaction(work){
 await db.exec('begin');
 try {
  const actor=async id=>{await db.exec('set local role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);};
  const service=async()=>{await db.exec('set local role service_role');await db.query("select set_config('request.jwt.claim.sub','',true)");};
  const root=async()=>db.exec('reset role');
  await work(actor,service,root);
 }finally{await db.exec('rollback');}
}
const q=async (sql,params=[]) => (await db.query(sql,params)).rows;
const manual=async (stay,method,req,ref=null,n=1)=> (await q('select public.record_manual_payment($1,$2,$3,$4,$5) as id',[stay,n,method,ref,req]))[0].id;
const confirm=async id=> (await q('select public.confirm_manual_payment($1) as id',[id]))[0].id;
const review=async id=> (await q('select public.review_agent_payment($1) as id',[id]))[0].id;

test('cash confirmation atomically extends once, assigns an invoice, and enters admin review', async()=>paymentTransaction(async(actor,_service,root)=>{
 await actor(agent);
 const id=await manual(stayA,'cash',uuid(910),null,2);
 assert.equal(await manual(stayA,'cash',uuid(910),null,2),id);
 assert.equal((await q("select count(*)::int as n from public.payments where request_key=$1",[uuid(910)]))[0].n,1);
 const beforePay=(await q('select status,amount,total_charged,invoice_number from public.payments where id=$1',[id]))[0];
 assert.deepEqual(beforePay,{status:'pending',amount:'20000.00',total_charged:'20000.00',invoice_number:null});
 await root();assert.equal((await q('select count(*)::int as n from public.invoice_jobs'))[0].n,0);
 await actor(agent);assert.equal(await confirm(id),id);assert.equal(await confirm(id),id);
 const paid=(await q('select status,confirmed_by,confirmed_by_agent,invoice_number,period_end_at from public.payments where id=$1',[id]))[0];
 assert.equal(paid.status,'paid');assert.equal(paid.confirmed_by,agent);assert.equal(paid.confirmed_by_agent,true);assert.match(paid.invoice_number,/^INV-\d{6,}$/);
 assert.equal(paid.period_end_at.toISOString(),'2027-02-01T11:00:00.000Z');
 await actor(admin);await review(id);await review(id);
 assert.equal((await q('select admin_reviewed_by from public.payments where id=$1',[id]))[0].admin_reviewed_by,admin);
 await root();const jobs=await q('select payload from public.invoice_jobs where payment_id=$1',[id]);assert.equal(jobs.length,1);assert.equal(jobs[0].payload.tenant_email,'alpha@example.com');assert.equal(jobs[0].payload.total,20000);
}));

test('agent can file and read their own transfer claim, only bank-verifying staff can confirm it', async()=>paymentTransaction(async(actor)=>{
 await actor(agent);const id=await manual(stayA,'transfer',uuid(911),'bank-unique');
 assert.deepEqual(await q("select status,invoice_number from public.payments where method='transfer'"),[{status:'pending',invoice_number:null}]);
 await db.exec('savepoint transfer_dupe');await assert.rejects(manual(stayA,'transfer',uuid(912),'BANK-UNIQUE'),{code:'23505'});await db.exec('rollback to savepoint transfer_dupe');
 await actor(agent);await db.exec('savepoint transfer_deny');await assert.rejects(confirm(id),denied);await db.exec('rollback to savepoint transfer_deny');
 await actor(admin);assert.equal(await confirm(id),id);assert.equal((await q('select confirmed_by_agent from public.payments where id=$1',[id]))[0].confirmed_by_agent,false);
}));

test('manager and agent cannot manually confirm Paystack transactions',async()=>{
 const p=(await q("select id from public.payments where reference='paid-b'"))[0].id;
 for (const id of [manager,admin,agent]) await assert.rejects(who(id,`select public.confirm_manual_payment('${p}')`),denied);
});

test('confirmation rejects a shortlet extension touching the next arrival, without charging or creating an invoice',async()=>paymentTransaction(async(actor,_service,root)=>{
 await root();await q(`insert into public.stays(unit_id,occupant_id,status,start_at,expires_at) values ($1,$2,'upcoming','2026-12-02 11:00Z','2026-12-03 11:00Z')`,[unitB,guestA]);
 await actor(admin);const id=await manual(stayB,'cash',uuid(913));
 await db.exec('savepoint clash');await assert.rejects(confirm(id),{code:'23514'});await db.exec('rollback to savepoint clash');
 assert.equal((await q('select status from public.payments where id=$1',[id]))[0].status,'pending');
 await root();assert.equal((await q('select count(*)::int as n from public.invoice_jobs'))[0].n,0);
}));

test('calendar expiry handles month-end and leap-year while preserving noon Lagos',async()=>{
 const [r]=await q(`select private.advance_expiry('2027-01-31 11:00Z','monthly',1) as month,private.advance_expiry('2028-02-29 11:00Z','yearly',1) as year`);
 assert.equal(r.month.toISOString(),'2027-02-28T11:00:00.000Z');assert.equal(r.year.toISOString(),'2029-02-28T11:00:00.000Z');
});

test('invoices use service-only fenced leases, persist storage path, and never retry an uncertain send',async()=>paymentTransaction(async(actor,service,root)=>{
 await actor(admin);await db.exec('savepoint denied_claim');await assert.rejects(q('select * from public.claim_invoice_jobs()'),denied);await db.exec('rollback to savepoint denied_claim');
 const id=await manual(stayA,'cash',uuid(914));await confirm(id);
 await service();const [job]=await q('select * from public.claim_invoice_jobs()');assert.equal(job.payment_id,id);
 assert.deepEqual(await q('select * from public.claim_invoice_jobs()'),[]);
 assert.equal((await q('select public.invoice_begin_send($1,$2) as ok',[job.job_id,uuid(915)]))[0].ok,false);
 assert.equal((await q('select public.invoice_begin_send($1,$2) as ok',[job.job_id,job.lease_token]))[0].ok,true);
 assert.equal((await q('select public.invoice_fail($1,$2,$3) as ok',[job.job_id,job.lease_token,'Gmail timeout']))[0].ok,true);
 assert.deepEqual(await q('select * from public.claim_invoice_jobs()'),[]);
 await root();assert.equal((await q('select state from public.invoice_jobs where id=$1',[job.job_id]))[0].state,'uncertain');
 await service();assert.equal((await q('select public.invoice_finish($1,$2) as ok',[job.job_id,job.lease_token]))[0].ok,true);
 await root();const [paid]=await q('select invoice_pdf_path,invoice_sent_at from public.payments where id=$1',[id]);assert.equal(paid.invoice_pdf_path,`payments/${id}.pdf`);assert.ok(paid.invoice_sent_at instanceof Date);
}));

test('only managers can set apartment specs while agents keep status-only writes', async () => {
 assert.deepEqual(await who(manager,`update public.units set bedrooms=2,dwelling_type='flat' where id='${unitA}' returning bedrooms,dwelling_type`),[{bedrooms:2,dwelling_type:'flat'}]);
 await assert.rejects(who(agent,`update public.units set bedrooms=3 where id='${unitA}'`),denied);
 await assert.rejects(who(manager,`update public.units set bedrooms=-1 where id='${unitA}'`),{code:'23514'});
 await assert.rejects(who(manager,`update public.units set dwelling_type='invalid' where id='${unitA}'`),{code:'23514'});
});
test('collection snapshot is manager-only, sums net-of-fees rent and keeps pending separate', async () => {
 for(const id of [admin,agent,ownerA,ownerB,noProfile])await assert.rejects(who(id,'select * from public.manager_collection_snapshot()'),denied);
 await assert.rejects(as('anon',null,'select * from public.manager_collection_snapshot()'),denied);
 const {rows:[totals]}=await db.query(`begin` ).then(async()=>{
  try {
   await db.exec(`insert into public.payments(stay_id,unit_id,method,status,amount,paystack_fee,total_charged,reference,paid_at,confirmed_at) values
   ('${stayA}','${unitA}','paystack','paid',2000,130,2130,'snapshot-current',statement_timestamp(),statement_timestamp()),
   ('${stayA}','${unitA}','paystack','paid',9000,300,9300,'snapshot-old',date_trunc('month',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' - interval '1 second',statement_timestamp());
   set local role authenticated; select set_config('request.jwt.claim.sub','${manager}',true);`);
   return await db.query('select * from public.manager_collection_snapshot()');
  } finally {await db.exec('rollback');}
 });
 assert.deepEqual(Object.fromEntries(Object.entries(totals).map(([key,value])=>[key,Number(value)])),{month_rent:32000,month_count:3,pending_rent:10000,pending_count:1});
});

test('overdue cycle starts use noon, daily and weekly boundaries, month end, and leap years',async()=>{
 const cases=[
  ['daily','2026-12-12 11:00Z','2026-12-12 11:00Z',0],['daily','2026-12-12 11:00Z','2026-12-12 11:00:01Z',1],
  ['daily','2026-12-12 11:00Z','2026-12-13 11:00Z',2],['weekly','2026-12-12 11:00Z','2026-12-19 10:59Z',1],
  ['weekly','2026-12-12 11:00Z','2026-12-19 11:00Z',2],['monthly','2027-01-31 11:00Z','2027-02-28 10:59Z',1],
  ['monthly','2027-01-31 11:00Z','2027-02-28 11:00Z',2],['monthly','2027-01-31 11:00Z','2027-03-30 11:00Z',2],
  ['monthly','2027-01-31 11:00Z','2027-03-31 11:00Z',3],['yearly','2028-02-29 11:00Z','2029-02-28 11:00Z',2],
  ['yearly','2028-02-29 11:00Z','2032-02-28 11:00Z',4],['yearly','2028-02-29 11:00Z','2032-02-29 11:00Z',5],
 ];
 for(const [cycle,deadline,clock,expected] of cases) assert.equal((await q('select private.overdue_cycles($1,$2,$3) as n',[deadline,cycle,clock]))[0].n,expected,`${cycle} ${clock}`);
});

test('staff amount owed uses overdue active stays only and exposes no tenant data',async()=>paymentTransaction(async(actor,_service,root)=>{
 await root();await q(`update public.stays set start_at=statement_timestamp()-interval '1 year',
  expires_at=((date_trunc('day',statement_timestamp() at time zone 'Africa/Lagos')-interval '2 days') + interval '12 hours') at time zone 'Africa/Lagos'
  where id=$1`,[stayA]);
 await q(`update public.stays set status='upcoming' where id=$1`,[stayB]);
 await actor(agent);
 assert.deepEqual(await q('select * from public.staff_stay_amounts_owed()'),[{stay_id:stayA,cycles_owed:1,amount_owed:'10000.00'}]);
 await actor(ownerA);await assert.rejects(q('select * from public.staff_stay_amounts_owed()'),denied);
}));

test('authorized resend uses separate audit job, reuses original invoice, and cannot be picked up by old workers',async()=>paymentTransaction(async(actor,service,root)=>{
 const resend=id=>q('select public.request_invoice_resend($1) as id',[id]);
 const rejected=async(fn,code)=>{await db.exec('savepoint denial');await assert.rejects(fn,{code});await db.exec('rollback to savepoint denial');};
 const begin=job=>q('select public.invoice_begin_send($1,$2) as ok',[job.job_id,job.lease_token]);
 const finish=job=>q('select public.invoice_finish($1,$2) as ok',[job.job_id,job.lease_token]);
 const paid= id=>q('select invoice_number,invoice_sent_at,invoice_pdf_path,paid_at,period_end_at from public.payments where id=$1',[id]);
 await actor(admin);const id=await manual(stayA,'cash',uuid(955));await confirm(id);
 await rejected(()=>resend(id),'23514');await rejected(()=>q('select * from public.claim_invoice_jobs_v2()'),'42501');
 await service();const [first]=await q('select * from public.claim_invoice_jobs_v2()');assert.equal(first.payload.resend,undefined);
 assert.equal((await begin(first))[0].ok,true);assert.equal((await finish(first))[0].ok,true);
 const original=await paid(id);const originalExpiry=await q('select expires_at from public.stays where id=$1',[stayA]);
 for(const who of [agent,ownerA]){await actor(who);await rejected(()=>resend(id),'42501');}
 await actor(admin);const [{id:jobId}]=await resend(id);await rejected(()=>resend(id),'23514');
 await root();assert.deepEqual(await q('select actor_id,action from public.audit_events where entity_id=$1',[jobId]),[{actor_id:admin,action:'INSERT'}]);
 await service();assert.deepEqual(await q('select * from public.claim_invoice_jobs()'),[]);
 const [second]=await q('select * from public.claim_invoice_jobs_v2()');assert.equal(second.job_id,jobId);assert.deepEqual(second.payload,{...first.payload,resend:true});
 assert.equal((await begin(second))[0].ok,true);
 await q("select public.invoice_fail($1,$2,'Gmail timeout')",[second.job_id,second.lease_token]);
 assert.deepEqual(await q('select * from public.claim_invoice_jobs_v2()'),[]);
 await actor(manager);await rejected(()=>resend(id),'23514');
 await service();assert.equal((await finish(second))[0].ok,true);assert.deepEqual(await paid(id),original);
 assert.deepEqual(await q('select expires_at from public.stays where id=$1',[stayA]),originalExpiry);
 await actor(admin);await rejected(()=>resend(id),'23514');
}));

test('Paystack gross-up nets exact kobo, including waived flat fee, discontinuity and cap',async()=>{
 const fee=g=>Math.min(200000,Math.floor((g*15+500)/1000)+(g<250000?0:10000));
 for(const rent of [1,100,200000,246249,246250,246251,249999,250000,250001,12500000,12650000,100000000]){
  const [row]=await q(`select (private.paystack_gross($1::numeric/100,.015,100,2500,2000)*100)::bigint as gross`,[rent]);
  const gross=Number(row.gross);assert.equal(gross-fee(gross),rent);assert.ok(gross>=rent&&gross<=rent+200000);
  if(rent===100000000)assert.equal(gross,rent+200000);
  if(rent===200000)assert.ok(gross<250000);
 }
 assert.deepEqual(await q('select private.paystack_gross(100,0,0,0,0) as gross'),[{gross:'100.00'}]);
 await assert.rejects(q('select private.paystack_gross(100,1,0,0,0)'),{code:'23514'});
});

test('only n8n service can quote and confirm Paystack, verifies exact amount, and duplicate webhook has one effect',async()=>paymentTransaction(async(actor,service,root)=>{
 const req=uuid(961),args=[manager,stayA,1,req,'test'];
 const prepare=(input=args)=>q('select * from public.prepare_paystack_payment($1,$2,$3,$4,$5)',input);
 const finalize=(input)=>q('select public.confirm_verified_paystack($1,$2,$3,$4,$5,$6) as id',input);
 const bad=async(fn,code)=>{await db.exec('savepoint charge_test');await assert.rejects(fn,{code});await db.exec('rollback to savepoint charge_test');};
 await actor(manager);await bad(()=>prepare(),'42501');
 await service();await bad(()=>prepare([agent,...args.slice(1)]),'42501');
 const [reserved]=await prepare();const {payment_id:id,reference,total_kobo}=reserved;
 assert.equal(reserved.initialize,true);assert.equal(reserved.email,'alpha@example.com');assert.match(reference,/^HR-[0-9a-f]{32}$/);
 assert.deepEqual((await prepare())[0],{...reserved,initialize:false,email:null});
 await bad(()=>prepare([manager,stayA,1,uuid(962),'test']),'23514');
 const url='https://checkout.paystack.com/test-fixture';
 await bad(()=>q('select public.save_paystack_checkout($1,$2,$3)',[id,reference,'https://bad.example/test']),'23514');
 assert.deepEqual(await q('select public.save_paystack_checkout($1,$2,$3) as ok',[id,reference,url]),[{ok:true}]);
 assert.equal((await prepare())[0].checkout_url,url);
 const paidAt=new Date().toISOString();const confirmed=[reference,id,Number(total_kobo),'NGN','test',paidAt];
 await actor(manager);await bad(()=>finalize(confirmed),'42501');await bad(()=>confirm(id),'42501');
 await service();await bad(()=>finalize([reference,id,Number(total_kobo)-1,'NGN','test',paidAt]),'23514');
 await bad(()=>finalize([reference,id,total_kobo,'USD','test',paidAt]),'23514');await bad(()=>finalize([reference,id,total_kobo,'NGN','live',paidAt]),'23514');
 await bad(()=>finalize([reference,uuid(999),total_kobo,'NGN','test',paidAt]),'23514');
 await root();assert.deepEqual(await q('select status,invoice_number from public.payments where id=$1',[id]),[{status:'pending',invoice_number:null}]);
 assert.equal((await q('select count(*)::int as n from public.invoice_jobs where payment_id=$1',[id]))[0].n,0);
 await service();assert.deepEqual(await finalize(confirmed),[{id}]);assert.deepEqual(await finalize(confirmed),[{id}]);
 await root();assert.equal((await q('select expires_at from public.stays where id=$1',[stayA]))[0].expires_at.toISOString(),'2027-01-01T11:00:00.000Z');
 const [payment]=await q('select status,invoice_number,paid_at from public.payments where id=$1',[id]);assert.equal(payment.status,'paid');assert.match(payment.invoice_number,/^INV-/);assert.equal(payment.paid_at.toISOString(),paidAt);
 const jobs=await q('select payload from public.invoice_jobs where payment_id=$1',[id]);assert.equal(jobs.length,1);assert.equal(jobs[0].payload.rent,10000);assert.equal(jobs[0].payload.paystack_fee,(Number(total_kobo)-1000000)/100);
}));

test('a verified charge on a changed stay is held for reconciliation, not credited to the wrong stay',async()=>paymentTransaction(async(_actor,service,root)=>{
 await service();const [r]=await q('select * from public.prepare_paystack_payment($1,$2,1,$3,$4)',[manager,stayA,uuid(967),'test']);
 await root();await q("update public.stays set expires_at='2027-01-15 11:00Z' where id=$1",[stayA]);
 await service();await db.exec('savepoint reconcile');await assert.rejects(q('select public.confirm_verified_paystack($1,$2,$3,$4,$5,$6)',[r.reference,r.payment_id,r.total_kobo,'NGN','test',new Date().toISOString()]),/Stay changed/);await db.exec('rollback to savepoint reconcile');
 await root();assert.deepEqual(await q('select status,invoice_number from public.payments where id=$1',[r.payment_id]),[{status:'pending',invoice_number:null}]);
}));

test('agent reports and closes a repair with actor-bound private receipt and restores rented status',async()=>paymentTransaction(async(actor,_service,root)=>{
 const report=(unit,description)=>q('select public.report_unit_repair($1,$2) as id',[unit,description]);
 const rejected=async(fn,code)=>{await db.exec('savepoint repair_action');await assert.rejects(fn,{code});await db.exec('rollback to savepoint repair_action');};
 await actor(manager);await q("update public.units set status='rented' where id=$1",[unitA]);
 await actor(agent);const [{id}]=await report(unitA,'Replace the kitchen tap');
 assert.deepEqual(await q('select status,previous_status from public.units where id=$1',[unitA]),[{status:'under_fixing',previous_status:'rented'}]);
 assert.deepEqual(await q('select status,reported_by,total_cost from public.repairs where id=$1',[id]),[{status:'reported',reported_by:agent,total_cost:null}]);
 await rejected(()=>report(unitA,'Duplicate repair'),'23514');
 await rejected(()=>q("update public.units set status='available' where id=$1",[unitA]),'23514');
 const day=(await q("select (statement_timestamp() at time zone 'Africa/Lagos')::date::text as day"))[0].day;
 const path=`repairs/${id}/${agent}/${uuid(1001)}.png`,foreign=`repairs/${id}/${manager}/${uuid(1002)}.png`,fabricated=`repairs/${id}/${agent}/${uuid(1003)}.png`;
 const close=(cost,date,receipt)=>q('select public.finish_unit_repair($1,$2,$3,$4) as id',[id,cost,date,receipt]);
 await rejected(()=>close('14500.50',day,null),'23514');
 await rejected(()=>close('14500.50',day,fabricated),'23514');
 await rejected(()=>q('insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),$1,$2)',['receipts',path]),'42501');
 await root();await q('insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),$1,$2),(gen_random_uuid(),$1,$3)',['receipts',path,foreign]);
 await actor(admin);await rejected(()=>close('14500.50',day,path),'42501');
 await actor(agent);await rejected(()=>close('14500.50',day,foreign),'23514');await rejected(()=>close('14500.50','2000-01-01',path),'23514');
 assert.deepEqual(await close('14500.50',day,path),[{id}]);
 await rejected(()=>close('14500.50',day,path),'23514');
 assert.deepEqual(await q('select status,fixed_by,total_cost,receipt_path from public.repairs where id=$1',[id]),[{status:'fixed',fixed_by:agent,total_cost:'14500.50',receipt_path:path}]);
 assert.deepEqual(await q('select status,previous_status from public.units where id=$1',[unitA]),[{status:'rented',previous_status:null}]);
 await root();assert.deepEqual(await q("select actor_id,action from public.audit_events where entity_id=$1 order by created_at,action",[id]),[{actor_id:agent,action:'INSERT'},{actor_id:agent,action:'UPDATE'}]);
 await actor(ownerA);const own=(await q('select * from public.owner_repairs()')).find(r=>r.id===id);assert.equal(own.total_cost,'14500.50');assert.ok(!('receipt_path' in own));
 assert.deepEqual(await q('select receipt_path from public.repairs where id=$1',[id]),[]);
 await actor(ownerB);assert.equal((await q('select * from public.owner_repairs()')).some(r=>r.id===id),false);
}));

test('manager can close a no-cost repair; admins can group by narrow owner labels without writes',async()=>paymentTransaction(async(actor)=>{
 await actor(admin);assert.deepEqual(await q('select * from public.repair_owner_labels() order by owner_id'),[{owner_id:orgA,owner_name:'Owner Alpha'},{owner_id:orgB,owner_name:'Owner Beta'}]);
 assert.deepEqual(await q('select * from public.owners'),[]);assert.equal((await q('select * from public.repairs')).length,2);
 await db.exec('savepoint admin_report');await assert.rejects(q("select public.report_unit_repair($1,'Check lock')",[unitB]),denied);await db.exec('rollback to savepoint admin_report');
 await actor(manager);const [{id}]=await q("select public.report_unit_repair($1,'Check lock') as id",[unitB]);
 await q("select public.finish_unit_repair($1,0,(statement_timestamp() at time zone 'Africa/Lagos')::date,null)",[id]);
 assert.deepEqual(await q('select total_cost,receipt_path,fixed_by from public.repairs where id=$1',[id]),[{total_cost:'0.00',receipt_path:null,fixed_by:manager}]);
 for(const user of [agent,ownerA]){await actor(user);assert.deepEqual(await q('select * from public.repair_owner_labels()'),[]);}
}));

test('statements use Lagos bounds, rent only, fixed repairs, snapshot rates, idempotency, and negative carry-forward',async()=>paymentTransaction(async(actor,service,root)=>{
 const generate=(owner,day='2025-10-01',frequency='quarterly')=>q('select public.generate_owner_statement($1,$2,$3) as id',[owner,day,frequency]);
 const bad=async(fn,code)=>{await db.exec('savepoint statement_guard');await assert.rejects(fn,{code});await db.exec('rollback to savepoint statement_guard');};
 await root();await q(`insert into public.payments(stay_id,unit_id,amount,paystack_fee,total_charged,method,status,reference,paid_at,confirmed_at) values
 ($1,$2,1000000,2000,1002000,'paystack','paid','stmt-example','2025-09-30 23:00Z','2025-09-30 23:00Z'),
 ($1,$2,999,0,999,'cash','paid','stmt-end-excluded','2025-12-31 23:00Z','2025-12-31 23:00Z')`,[stayA,unitA]);
 await q(`insert into public.repairs(unit_id,description,status,reported_by,reported_at,fixed_at,total_cost) values
 ($1,'Fake repairs A','fixed',$3,'2025-10-01 08:00Z','2025-12-31 22:59Z',120000),($2,'Fake repairs B','fixed',$3,'2025-10-01 08:00Z','2025-11-01 10:00Z',10000)`,[unitA,unitB,agent]);
 await actor(admin);await bad(()=>generate(orgA),'42501');
 await actor(manager);const [a]=await generate(orgA);const [b]=await generate(orgB);assert.deepEqual(await generate(orgA),[a]);
 await bad(()=>generate(orgA,'2025-11-01','monthly'),'23514');
 const [example]=await q('select rent_collected,commission_rate,commission_amount,repairs_total,amount_owed from public.statements where id=$1',[a.id]);
 assert.deepEqual(example,{rent_collected:'1000000.00',commission_rate:'0.090000',commission_amount:'90000.00',repairs_total:'120000.00',amount_owed:'790000.00'});
 assert.equal((await q('select amount_owed from public.statements where id=$1',[b.id]))[0].amount_owed,'-10000.00');
 await q('update public.owners set commission_rate=.11 where id=$1',[orgA]);assert.deepEqual(await generate(orgA),[a]);assert.equal((await q('select commission_rate from public.statements where id=$1',[a.id]))[0].commission_rate,'0.090000');
 await actor(admin);const [p]=await q(`select public.record_business_payout(null,'management_fee',26000,statement_timestamp(),'transfer','fee-stage5','2025-10-01') as id`);
 assert.deepEqual(await q('select fee_quarter::text,recorded_by from public.payouts where id=$1',[p.id]),[{fee_quarter:'2025-10-01',recorded_by:admin}]);
 await bad(()=>q(`select public.record_business_payout(null,'management_fee',26000,statement_timestamp(),'transfer','FEE-STAGE5','2025-10-01')`),'23505');
 await bad(()=>q(`select * from public.manager_quarter_finance('2025-10-01')`),'42501');
 await actor(manager);assert.deepEqual(await q(`select * from public.manager_quarter_finance('2025-10-01')`),[{rent_collected:'1000000.00',repairs_total:'130000.00',commission_earned:'90000.00',fee_withdrawn:'26000.00',fee_remaining:'64000.00',statement_count:2}]);
 await actor(ownerA);assert.deepEqual(await q('select id from public.statements where id in ($1,$2)',[a.id,b.id]),[a]);
 await bad(()=>q('select * from public.claim_statement_jobs()'),'42501');
 await service();const jobs=await q('select * from public.claim_statement_jobs()');assert.equal(jobs.length,2);assert.equal(jobs.find(j=>j.statement_id===a.id).payload.owner_email,'a@example.com');
 const job=jobs.find(j=>j.statement_id===a.id);const call=fn=>q(`select public.${fn}($1,$2) as ok`,[job.job_id,job.lease_token]);
 assert.deepEqual(await call('statement_begin_send'),[{ok:false}]);
 await root();await q(`insert into storage.objects(id,bucket_id,name,metadata) values(gen_random_uuid(),'statements',$1,'{"mimetype":"application/pdf","size":100}')`,[`owners/${a.id}.pdf`]);
 await service();assert.deepEqual(await call('statement_begin_send'),[{ok:true}]);assert.deepEqual(await call('statement_finish'),[{ok:true}]);
 await actor(manager);const [{id:resend}]=await q('select public.request_statement_resend($1) as id',[a.id]);await bad(()=>q('select public.request_statement_resend($1)',[a.id]),'23514');
 await service();const [duplicate]=await q('select * from public.claim_statement_jobs()');assert.equal(duplicate.job_id,resend);assert.equal(duplicate.payload.resend,true);
 assert.deepEqual(await q('select public.statement_begin_send($1,$2) as ok',[duplicate.job_id,duplicate.lease_token]),[{ok:true}]);
 await q("select public.statement_fail($1,$2,'uncertain Gmail result')",[duplicate.job_id,duplicate.lease_token]);assert.deepEqual(await q('select * from public.claim_statement_jobs()'),[]);
 await actor(admin);assert.deepEqual(await q('select state,is_resend from public.statement_delivery_status() where statement_id=$1',[a.id]),[{state:'uncertain',is_resend:true}]);
 await actor(ownerA);await bad(()=>q('select * from public.statement_delivery_status()'),'42501');
}));

test('statement scheduler is repeat-safe for closed Lagos cycles',async()=>paymentTransaction(async(actor,service)=>{
 await actor(manager);await q("update public.owners set statement_frequency='monthly' where id=$1",[orgB]);
 await service();const [{result}]=await q('select public.schedule_owner_statements() as result');assert.ok(result.queued+result.failed<=2);
 const [again]=await q('select public.schedule_owner_statements() as result');assert.equal(again.result.queued,0);
}));

test('dashboard balances include negative statements, exclude management withdrawals, and stay owner-scoped',async()=>paymentTransaction(async(actor,_service,root)=>{
 await root();await q(`insert into public.statements(owner_id,period_start,period_end,rent_collected,commission_rate,commission_amount,repairs_total,amount_owed) values($1,'2025-11-01','2025-12-01',0,.09,0,8000,-8000)`,[orgA]);
 await actor(manager);const a=(await q('select * from public.manager_owner_balances() order by owner_id'))[0];
 assert.deepEqual(a,{owner_id:orgA,owner_name:'Owner Alpha',total_owed:'600.00',total_paid:'1000.00',balance:'-400.00'});
 await actor(ownerA);assert.deepEqual(await q('select owner_name,owed,payouts,balance from public.owner_portal_summary()'),[{owner_name:'Owner Alpha',owed:'600.00',payouts:'1000.00',balance:'-400.00'}]);
 assert.deepEqual(await q('select * from public.owner_property_collections()'),[{property_id:propA,rent:'10000.00',repairs:'2500.00'}]);
 assert.deepEqual(await q('select * from public.manager_owner_balances()'),[]);
 await actor(ownerB);assert.deepEqual(await q('select * from public.owner_property_collections()'),[{property_id:propB,rent:'20000.00',repairs:'4500.00'}]);
 await actor(agent);assert.deepEqual(await q('select * from public.owner_portal_summary()'),[]);assert.deepEqual(await q('select * from public.manager_owner_balances()'),[]);
}));

test('manager settings updates are validated and atomic; admin cannot read or edit',async()=>paymentTransaction(async(actor)=>{
 const values={business_name:'Test Rentals',business_email:'receipts@example.com',business_address:'Ibadan',bank_name:'Test bank',bank_account_name:'Test Rentals',bank_account_number:'0123456789',paystack_percent:'0.015',paystack_flat:'100.00',paystack_flat_waived_below:'2500',paystack_cap:'2000'};
 const save=data=>q('select public.save_business_settings($1::jsonb) as saved',[JSON.stringify(data)]);
 await actor(admin);assert.deepEqual(await q('select * from public.settings'),[]);
 await db.exec('savepoint settings_admin');await assert.rejects(save(values),denied);await db.exec('rollback to savepoint settings_admin');
 await actor(manager);assert.deepEqual(await save(values),[{saved:true}]);
 await db.exec('savepoint bad_settings');await assert.rejects(save({...values,business_name:'Should not persist',paystack_percent:'1.1'}),{code:'23514'});await db.exec('rollback to savepoint bad_settings');
 assert.equal((await q("select value from public.settings where key='business_name'"))[0].value,'Test Rentals');
}));

test('owner portal setup links only a matching, unused Auth user and audits the manager',async()=>paymentTransaction(async(actor,service,root)=>{
 const org=uuid(1300),acct=uuid(1301),badAcct=uuid(1302);await root();
 await q("insert into public.owners(id,name,email) values($1,'Portal Demo','portal@example.com')",[org]);
 await q("insert into auth.users(id,email) values($1,'portal@example.com'),($2,'unrelated@example.com')",[acct,badAcct]);
 const link=(creator,account)=>q('select public.link_owner_portal_account($1,$2,$3) as id',[creator,org,account]);
 const fails=async(fn,code)=>{await db.exec('savepoint portal_link');await assert.rejects(fn,{code});await db.exec('rollback to savepoint portal_link');};
 await actor(manager);await fails(()=>link(manager,acct),'42501');
 await service();await fails(()=>link(admin,acct),'42501');await fails(()=>link(manager,badAcct),'23514');
 assert.deepEqual(await link(manager,acct),[{id:acct}]);await fails(()=>link(manager,acct),'23505');
 await root();assert.deepEqual(await q("select actor_id from public.audit_events where entity_table='profiles' and entity_id=$1",[acct]),[{actor_id:manager}]);
 await actor(manager);assert.deepEqual(await q('select public.manager_owner_login_exists($1) as exists',[org]),[{exists:true}]);
 await actor(acct);assert.equal((await q('select owner_name from public.owner_portal_summary()'))[0].owner_name,'Portal Demo');
}));

test('a reclaimed statement lease fences old workers and exhausted preparation does not requeue',async()=>paymentTransaction(async(actor,service,root)=>{
 await actor(manager);const [{id}]=await q("select public.generate_owner_statement($1,'2025-07-01','monthly') as id",[orgA]);
 await service();const [first]=await q('select * from public.claim_statement_jobs()');assert.equal(first.statement_id,id);
 await root();await q("update public.statement_jobs set lease_until=statement_timestamp()-interval '1 second' where id=$1",[first.job_id]);
 await service();const [second]=await q('select * from public.claim_statement_jobs()');assert.notEqual(second.lease_token,first.lease_token);
 assert.deepEqual(await q("select public.statement_fail($1,$2,'stale') as ok",[first.job_id,first.lease_token]),[{ok:false}]);
 await root();await q("update public.statement_jobs set attempts=5,lease_until=statement_timestamp()-interval '1 second' where id=$1",[first.job_id]);
 await service();assert.deepEqual(await q('select * from public.claim_statement_jobs()'),[]);
 await actor(manager);assert.deepEqual(await q('select state from public.statement_delivery_status() where statement_id=$1',[id]),[{state:'failed'}]);
}));
