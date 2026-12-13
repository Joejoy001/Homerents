import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {parseUnitImport,csvTemplate,csvHeaders} from '../lib/csv-import.mjs';
const row=csvTemplate.trimEnd().split('\r\n')[1];
const csv=(rows)=>`${csvHeaders.join(',')}\r\n${rows.join('\r\n')}\r\n`;
test('CSV accepts UTF-8 BOM and quoted commas, preserving the naira decimal',()=>{
 const [item]=parseUnitImport('\uFEFF'+csvTemplate);assert.equal(item.property_address,'Bodija, Ibadan');assert.equal(item.amount,'250000.00');assert.equal(item.available_from,null);
});
test('CSV rejects a bad header, malformed rows and a large batch',()=>{
 assert.throws(()=>parseUnitImport(csvTemplate.replace('owner_id','owner')),/header/);
 assert.throws(()=>parseUnitImport(csv([row.replace('A-01','"A-01')])),/Invalid CSV/);
 assert.throws(()=>parseUnitImport(csv(Array(501).fill(row))),/500/);
 assert.throws(()=>parseUnitImport('x'.repeat(250001)),/250 KB/);
});
test('CSV rejects invalid enums, numeric precision and date strings',()=>{
 assert.throws(()=>parseUnitImport(csv([row.replace('250000.00','250000.001')])),/amount/);
 assert.throws(()=>parseUnitImport(csv([row.replace('monthly','fortnightly')])),/billing_cycle/);
 assert.throws(()=>parseUnitImport(csv([row+'2026-02-30'])),/available_from/);
});
test('CSV rejects duplicate labels in a property regardless of case',()=>{
 assert.throws(()=>parseUnitImport(csv([row,row.replace('A-01','a-01')])),/duplicate/);
});
test('fixture SQL seeds 20 units, three owners and four cycles with safe emails, sample payments and no invoice jobs',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create schema storage; create table auth.users(id uuid primary key,email text); create table storage.objects(id uuid,bucket_id text,name text,metadata jsonb); create function auth.uid() returns uuid language sql as $$ select null::uuid $$; create table storage.buckets(id text primary key,name text,public boolean);`);
  for(const file of ['20261212000100_schema.sql','20261212000200_access.sql','20261212000300_records.sql','20261212000400_manual_payments.sql','20261213053000_workspace_visibility.sql','20261213054000_finance_payments.sql','20261213055000_paystack.sql','20261213060000_repair_costs.sql','20261213061000_statements_payouts.sql','20261213062000_finance_dashboards.sql'])await db.exec(await readFile(new URL(`../supabase/migrations/${file}`,import.meta.url),'utf8'));
  const seed=await readFile(new URL('../supabase/seed.sql',import.meta.url),'utf8');await db.exec(seed);
  const rows=(await db.query(`select (select count(*)::int from owners) as owners,(select count(*)::int from units) as units,(select count(distinct billing_cycle)::int from units) as cycles,(select count(*)::int from units where unit_type='shortlet') as shortlets,(select count(*)::int from occupants where email not like '%@example.com') as real_emails,(select count(*)::int from auth.users) as accounts`)).rows;
  assert.deepEqual(rows,[{owners:3,units:20,cycles:4,shortlets:6,real_emails:0,accounts:0}]);
  assert.deepEqual((await db.query(`select status, count(*)::int as count from payments group by status order by status`)).rows,[{status:'pending',count:2},{status:'paid',count:3}]);
  assert.deepEqual((await db.query(`select (select count(*)::int from invoice_jobs) as jobs,
    (select count(*)::int from stays where status='active' and expires_at < timestamptz '2026-12-12 11:00:00Z') as overdue,
    (select count(*)::int from payments where status='pending' and request_key is not null and billing_cycle_snapshot is not null) as validated`)).rows,[{jobs:0,overdue:1,validated:2}]);
  assert.match(seed,/TRANSFER:DEMO-/);
  await assert.rejects(db.exec(seed),/empty test database/);
 }finally{await db.close();}
});
