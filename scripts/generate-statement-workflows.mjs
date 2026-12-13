import {readFile,writeFile} from 'node:fs/promises';
import {renderStatement} from './statements/render.mjs';
import {validEmail} from './invoice/render.mjs';
const path=name=>new URL(`../n8n/${name}`,import.meta.url);
const mapText=text=>text.replaceAll('7fcad980-9b9f-422d-9430','a2ed3fe4-76cb-4672-8e8e').replaceAll('claim_invoice_jobs_v2','claim_statement_jobs')
 .replaceAll('invoice_begin_send','statement_begin_send').replaceAll('invoice_finish','statement_finish').replaceAll('invoice_fail','statement_fail')
 .replaceAll('/invoices/payments/','/statements/owners/').replaceAll('payment_id','statement_id').replaceAll('invoice','statement').replaceAll('Invoice','Statement').replaceAll('An statement','A statement');
const flow=JSON.parse(mapText(await readFile(path('03-invoice.json'),'utf8')));flow.name='Homerents - Owner statements';
const find=name=>flow.nodes.find(n=>n.name===name);
find('Each minute').parameters.rule.interval[0].minutesInterval=5;
const scheduleNode=find('Each minute');scheduleNode.name='Every five minutes';
flow.connections[scheduleNode.name]=flow.connections['Each minute'];delete flow.connections['Each minute'];
find('Render statement').parameters.jsCode=`${renderStatement.toString()}\n${validEmail.toString()}\nreturn $input.all().map((item,i)=>{const j=item.json,p=j.payload,ids={job_id:j.job_id,statement_id:j.statement_id,lease_token:j.lease_token};const pairedItem={item:i};try{if(!validEmail(p.owner_email)||!/^\\d{4}-\\d{2}-\\d{2}$/.test(p.period_start)||!/^\\d{4}-\\d{2}-\\d{2}$/.test(p.period_end))throw Error('Invalid statement payload');const to=p.owner_email, number='Statement-'+p.period_start+'-'+j.statement_id,period='period starting '+p.period_start;if(p.resend===true)return {json:{...ids,to,number,period,ok:true,resend:true},pairedItem};const pdf=renderStatement(p);return {json:{...ids,to,number,period,ok:true},binary:{pdf:{data:pdf.toString('base64'),mimeType:'application/pdf',fileName:number+'.pdf'}},pairedItem};}catch{return {json:{...ids,ok:false},pairedItem};}});`;
const prepared=find('Prepare statement email').parameters;prepared.jsCode=prepared.jsCode.replace('number:source.json.number','number:source.json.number,period:source.json.period');
const email=find('Email statement').parameters;email.subject="={{ 'Your Homerents statement · ' + $json.period + ' · ' + $json.number }}";email.message="={{ 'Your owner statement is attached. Rent, commission and repair costs are shown separately.' }}";
const id=i=>`a2ed3fe4-76cb-4672-8e8e-${String(i).padStart(12,'0')}`;
const nodes=[
 {id:id(30),name:'Daily at 06:00 Lagos',type:'n8n-nodes-base.scheduleTrigger',typeVersion:1.2,position:[0,-420],parameters:{rule:{interval:[{field:'days',daysInterval:1,triggerAtHour:6,triggerAtMinute:0}]}}},
 {id:id(31),name:'Queue closed periods',type:'n8n-nodes-base.httpRequest',typeVersion:4.2,position:[460,-420],parameters:{...find('Claim statements').parameters,url:"={{ $vars.HOMERENTS_SUPABASE_URL + '/rest/v1/rpc/schedule_owner_statements' }}"}},
 {id:id(33),name:'Automatic closing enabled?',type:'n8n-nodes-base.code',typeVersion:2,position:[230,-420],parameters:{jsCode:`return $vars.HOMERENTS_STATEMENT_AUTO_CLOSE === 'true' ? $input.all() : [];`}},
 {id:id(32),name:'Check period creation',type:'n8n-nodes-base.code',typeVersion:2,position:[690,-420],parameters:{jsCode:`const r=$input.first().json.body;if(!Number.isInteger(r?.queued)||!Number.isInteger(r?.failed))throw Error('Invalid statement scheduler response');if(r.failed)throw Error('One or more owners need statement period reconciliation');return [];`}},
];
flow.nodes.push(...nodes);
const connect=(from,to)=>{flow.connections[from]={main:[[{node:to,type:'main',index:0}]]};};
connect(nodes[0].name,nodes[2].name);connect(nodes[2].name,nodes[1].name);connect(nodes[1].name,nodes[3].name);
flow.nodes.push({id:id(34),name:'Manual delivery sweep',type:'n8n-nodes-base.manualTrigger',typeVersion:1,position:[0,175],parameters:{}});
connect('Manual delivery sweep','Claim statements');
const handler=JSON.parse(mapText(await readFile(path('00-invoice-error-handler.json'),'utf8')));handler.name='Homerents - Statement error handler';
await writeFile(path('04-statements.json'),JSON.stringify(flow,null,2)+'\n');
await writeFile(path('00-statement-error-handler.json'),JSON.stringify(handler,null,2)+'\n');
