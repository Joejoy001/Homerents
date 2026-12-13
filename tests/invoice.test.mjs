import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderInvoice,validEmail} from '../scripts/invoice/render.mjs';
const fixture={invoice_number:'INV-000001',tenant_name:'Ayọ̀ดé (Demo)',tenant_email:'tenant@example.com',property:'Aster',unit:'A-01',period_start:'2026-12-01T11:00:00Z',period_end:'2027-01-01T11:00:00Z',rent:250000,paystack_fee:1500,total:251500,method:'paystack',paid_at:'2026-12-01T11:00:00Z',reference:'EXAMPLE123',business:{business_name:'Homerents',business_address:'Ibadan',business_email:'rent@example.com'}};
test('invoice is an actual PDF with rent, fee, totals, WAT dates and a valid xref',()=>{
 const pdf=renderInvoice(fixture);const binary=pdf.toString('latin1');assert.ok(binary.startsWith('%PDF-1.4'));assert.match(binary,/INV-000001/);assert.match(binary,/NGN 251,500\.00/);assert.match(binary,/1 Dec 2026/);assert.match(binary,/Paystack fee/);assert.ok(!renderInvoice({...fixture,paystack_fee:0}).toString().includes('Paystack fee'));
 const xref=Number(/startxref\n(\d+)/.exec(binary)[1]);assert.equal(binary.slice(xref,xref+4),'xref');
 const matching=binary.slice(xref).match(/\d{10} 00000 n/g);for(const [i,line] of matching.entries())assert.ok(binary.slice(Number(line.slice(0,10))).startsWith(`${i+1} 0 obj`));
});
test('email validation allows one recipient and rejects header injection and address lists',()=>{
 assert.equal(validEmail('rent+invoice@example.com'),true);
 for (const value of ['rent@example.com\r\nBcc: other@example.com','a@example.com,b@example.com','a@example.com\n',undefined]) assert.equal(validEmail(value),false);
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

const load=async (file='03-invoice.json')=>JSON.parse(await readFile(new URL(`../n8n/${file}`,import.meta.url),'utf8'));
const executeCode=(flow,name,params,values)=>new (Object.getPrototypeOf(async function(){}).constructor)(...params,flow.nodes.find(n=>n.name===name).parameters.jsCode)(...values);
test('the Gmail step gets the right recipient and matching PDF after the fence drops some items',async()=>{
 const flow=await load();
 const jobs=[fixture,{...fixture,tenant_email:'second@example.com',invoice_number:'INV-000002'},{...fixture,tenant_email:'invalid',invoice_number:'INV-000003'}].map((payload,i)=>({json:{job_id:`job-${i}`,payment_id:`payment-${i}`,lease_token:`lease-${i}`,payload}}));
 const rendered=await executeCode(flow,'Render invoice',['$input'],[{all:()=>jobs}]);
 assert.equal(rendered[0].json.ok,true); assert.equal(rendered[2].json.ok,false); assert.equal(rendered[2].binary,undefined);
 const [prepared]=await executeCode(flow,'Prepare invoice email',['$input','$'],[{all:()=>[{json:{body:true}}]},name=>{assert.equal(name,'Render invoice');return {itemMatching:i=>{assert.equal(i,0);return rendered[1];}};}]);
 assert.equal(prepared.pairedItem.item,0);assert.deepEqual(prepared.json,{to:'second@example.com',number:'INV-000002'});
 assert.equal(prepared.binary.pdf.mimeType,'application/pdf');assert.equal(prepared.binary.pdf.fileName,'INV-000002.pdf');
 assert.deepEqual(Buffer.from(prepared.binary.pdf.data,'base64'),renderInvoice(jobs[1].json.payload));
 const send=flow.nodes.find(n=>n.name==='Email invoice');
 assert.equal(send.type,'n8n-nodes-base.gmail');assert.equal(send.parameters.operation,'send');assert.equal(send.parameters.sendTo,'={{ $json.to }}');
 assert.deepEqual(send.parameters.options.attachmentsUi.attachmentsBinary,[{property:'pdf'}]);assert.equal(send.retryOnFail,false);
});
test('only accepted Gmail sends are marked emailed; manager alerts use native Gmail too',async()=>{
 const flow=await load(); const handler=await load('00-invoice-error-handler.json');
 const route=flow.connections['Gmail accepted invoice'].main.map(branch=>branch[0].node);
 assert.deepEqual(route,['Mark invoice emailed','Record mail error']);
 const cond=flow.nodes.find(n=>n.name==='Gmail accepted invoice').parameters.conditions.conditions[0].leftValue;
 const accepted=new Function('$json',`return (${cond.slice(4,-3)});`);
 assert.equal(accepted({id:'gmail-id'}),true); for(const item of [{},{id:''},{error:'timeout'},{id:'gmail-id',error:'timeout'}])assert.equal(accepted(item),false);
 for (const [exported,name] of [[flow,'Email manager'],[handler,'Send error summary']])assert.equal(exported.nodes.find(n=>n.name===name).type,'n8n-nodes-base.gmail');
 const [alert]=await executeCode(handler,'Prepare failure summary',['$input','$vars'],[{first:()=>({json:{execution:{id:'123',lastNodeExecuted:'Claim invoices',error:'PRIVATE RAW DATA'}}})},{HOMERENTS_MANAGER_EMAIL:'manager@example.com'}]);
 assert.equal(alert.json.to,'manager@example.com'); assert.match(alert.json.message,/123 failed at Claim invoices/); assert.doesNotMatch(alert.json.message,/PRIVATE RAW DATA/);
});

test('resends bypass render and upload and attach the linked original stored PDF',async()=>{
 const flow=await load();const toNode=Object.fromEntries(flow.nodes.map(node=>[node.name,node]));
 assert.match(toNode['Claim invoices'].parameters.url,/claim_invoice_jobs_v2/);
 assert.deepEqual(flow.connections['Resend original?'].main.map(links=>links[0].node),['Download original PDF','Save private PDF']);
 const download=toNode['Download original PDF'].parameters;
 assert.equal(download.method,'GET');assert.match(download.url,/\/storage\/v1\/object\/authenticated\/invoices\/payments\//);assert.equal(download.options.response.response.outputPropertyName,'pdf');
 const [rendered]=await executeCode(flow,'Render invoice',['$input'],[{all:()=>[{json:{job_id:'resend',payment_id:'same-payment',lease_token:'fresh',payload:{tenant_email:fixture.tenant_email,invoice_number:fixture.invoice_number,resend:true}}}]}]);
 assert.equal(rendered.json.resend,true);assert.equal(rendered.binary,undefined);
 const original={id:'filesystem-v2:original',mimeType:'application/pdf',data:'filesystem-v2',fileName:'payment.pdf'};
 const [email]=await executeCode(flow,'Prepare invoice email',['$input','$'],[{all:()=>[{}]},name=>({itemMatching:()=>name==='Render invoice'?rendered:{binary:{pdf:original}}})]);
 assert.deepEqual(email.binary.pdf,{...original,fileName:fixture.invoice_number+'.pdf'});assert.equal(email.json.to,fixture.tenant_email);
});
