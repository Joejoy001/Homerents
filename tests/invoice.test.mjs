import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderInvoice,invoiceEmail} from '../scripts/invoice/render.mjs';
const fixture={invoice_number:'INV-000001',tenant_name:'Ayọ̀ดé (Demo)',tenant_email:'tenant@example.com',property:'Aster',unit:'A-01',period_start:'2026-12-01T11:00:00Z',period_end:'2027-01-01T11:00:00Z',rent:250000,paystack_fee:1500,total:251500,method:'paystack',paid_at:'2026-12-01T11:00:00Z',reference:'EXAMPLE123',business:{business_name:'Homerents',business_address:'Ibadan',business_email:'rent@example.com'}};
test('invoice is an actual PDF with rent, fee, totals, WAT dates and a valid xref',()=>{
 const pdf=renderInvoice(fixture);const binary=pdf.toString('latin1');assert.ok(binary.startsWith('%PDF-1.4'));assert.match(binary,/INV-000001/);assert.match(binary,/NGN 251,500\.00/);assert.match(binary,/1 Dec 2026/);assert.match(binary,/Paystack fee/);assert.ok(!renderInvoice({...fixture,paystack_fee:0}).toString().includes('Paystack fee'));
 const xref=Number(/startxref\n(\d+)/.exec(binary)[1]);assert.equal(binary.slice(xref,xref+4),'xref');
 const matching=binary.slice(xref).match(/\d{10} 00000 n/g);for(const [i,line] of matching.entries())assert.ok(binary.slice(Number(line.slice(0,10))).startsWith(`${i+1} 0 obj`));
});
test('Gmail raw message contains the PDF attachment and rejects header injection',()=>{
 const raw=invoiceEmail({from:'rent@example.com',to:fixture.tenant_email,number:fixture.invoice_number,pdf:renderInvoice(fixture)});
 const decoded=Buffer.from(raw,'base64url').toString();assert.match(decoded,/filename="INV-000001.pdf"/);assert.match(decoded,/Content-Transfer-Encoding: base64/);
 assert.throws(()=>invoiceEmail({from:'rent@example.com\r\nBcc: other@example.com',to:fixture.tenant_email,number:fixture.invoice_number,pdf:Buffer.from('x')}),/invalid/);
});
test('n8n exports are inactive, wired to declared nodes and contain syntactically valid code',async()=>{
 const create=Object.getPrototypeOf(async function(){}).constructor;
 for(const file of ['03-invoice.json','00-invoice-error-handler.json']){
  const flow=JSON.parse(await readFile(new URL(`../n8n/${file}`,import.meta.url),'utf8'));assert.equal(flow.active,false);assert.equal(flow.settings.timezone,'Africa/Lagos');
  const names=new Set(flow.nodes.map(n=>n.name));assert.equal(names.size,flow.nodes.length);
  for(const n of flow.nodes){assert.ok(!n.credentials);if(n.type==='n8n-nodes-base.code')assert.doesNotThrow(()=>new create(n.parameters.jsCode));}
  for(const [name,{main}] of Object.entries(flow.connections)){assert.ok(names.has(name));for(const output of main)for(const link of output)assert.ok(names.has(link.node));}
 }
});

test('exported n8n render node emits its linked PDF binary and a Gmail message',async()=>{
 const flow=JSON.parse(await readFile(new URL('../n8n/03-invoice.json',import.meta.url),'utf8'));
 const render=flow.nodes.find(n=>n.name==='Render invoice');
 const execute=new (Object.getPrototypeOf(async function(){}).constructor)('$input','$vars',render.parameters.jsCode);
 const [result]=await execute({all:()=>[{json:{job_id:'job',payment_id:'payment',lease_token:'lease',payload:fixture}}]}, {HOMERENTS_FROM_EMAIL:'rent@example.com'});
 assert.equal(result.json.ok,true);assert.equal(result.pairedItem.item,0);assert.equal(result.binary.pdf.mimeType,'application/pdf');
 assert.ok(Buffer.from(result.binary.pdf.data,'base64').toString().startsWith('%PDF-1.4'));
 assert.match(Buffer.from(result.json.raw,'base64url').toString(),/To: tenant@example.com/);
});
