import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderStatement} from '../scripts/statements/render.mjs';
import {periodLabel,quarterStart,shiftQuarter} from '../lib/periods.ts';
const payload={owner_name:'Test owner',owner_email:'owner@example.com',period_start:'2025-10-01',period_end:'2026-01-01',rent_collected:1000000,commission_rate:.09,commission_amount:90000,repairs_total:120000,amount_owed:790000};
test('statement PDF has financial lines, dates and valid xref with no tenant information',()=>{
 const pdf=renderStatement(payload).toString('latin1');assert.match(pdf,/^%PDF-1\.4/);assert.match(pdf,/NGN 790,000\.00/);assert.match(pdf,/31 Dec 2025/);assert.doesNotMatch(pdf,/owner@example.com/);
 const xref=Number(/startxref\n(\d+)/.exec(pdf)[1]);assert.equal(pdf.slice(xref,xref+4),'xref');
 assert.equal(quarterStart(Date.parse('2025-12-31T23:00Z')),'2026-01-01');assert.equal(shiftQuarter('2026-01-01',-1),'2025-10-01');assert.match(periodLabel('2025-10-01','2026-01-01'),/31 Dec 2025/);
});
test('standalone statement workflow is inactive, schedules, and emits a PDF to the owner only',async()=>{
 const flow=JSON.parse(await readFile(new URL('../n8n/04-statements.json',import.meta.url),'utf8'));
 assert.equal(flow.active,false);assert.equal(flow.settings.timezone,'Africa/Lagos');
 const names=new Set(flow.nodes.map(n=>n.name));for(const [name,{main}] of Object.entries(flow.connections)){assert.ok(names.has(name));for(const entry of main.flat())assert.ok(names.has(entry.node));}
 const run=new(Object.getPrototypeOf(async function(){}).constructor)('$input',flow.nodes.find(n=>n.name==='Render statement').parameters.jsCode);
 const [result]=await run({all:()=>[{json:{job_id:'j',statement_id:'s',lease_token:'l',payload}}]});
 assert.equal(result.json.to,'owner@example.com');assert.equal(result.binary.pdf.mimeType,'application/pdf');assert.ok(Buffer.from(result.binary.pdf.data,'base64').equals(renderStatement(payload)));
 assert.match(flow.nodes.find(n=>n.name==='Queue closed periods').parameters.url,/schedule_owner_statements/);
});
