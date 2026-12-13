import { writeFile } from 'node:fs/promises';
import {renderInvoice,validEmail} from './invoice/render.mjs';
const type='n8n-nodes-base.';
const id=i=>`7fcad980-9b9f-422d-9430-${String(i).padStart(12,'0')}`;
const node=(i,name,kind,version,position,parameters,extra={})=>({id:id(i),name,type:type+kind,typeVersion:version,position,parameters,...extra});
const code=(i,name,position,js)=>node(i,name,'code',2,position,{jsCode:js});
const schem='={{ $vars.HOMERENTS_SUPABASE_URL + ';
const rpc=(name)=>`${schem}'/rest/v1/rpc/${name}' }}`;
const expression=js=>`={{ ${js} }}`;
const credentials={authentication:'genericCredentialType',genericAuthType:'httpCustomAuth'};
const full={timeout:30000,response:{response:{fullResponse:true,responseFormat:'json'}}};
const http=(i,name,position,url,auth,body,other={},onError)=>node(i,name,'httpRequest',4.2,position,{method:'POST',url,...auth,sendBody:true,specifyBody:'json',jsonBody:expression(body),options:full,...other},onError?{onError:'continueErrorOutput'}:{});
const bool=(i,name,position,leftValue)=>node(i,name,'if',2.2,position,{conditions:{options:{caseSensitive:true,typeValidation:'strict',version:2},conditions:[{id:id(i+100),leftValue:expression(leftValue),rightValue:'',operator:{type:'boolean',operation:'true',singleValue:true}}],combinator:'and'},options:{}});
const schedule=node(1,'Each minute','scheduleTrigger',1.2,[0,0],{rule:{interval:[{field:'minutes',minutesInterval:1}]}});
const claim=http(2,'Claim invoices',[220,0],rpc('claim_invoice_jobs_v2'),credentials,'JSON.stringify({})');
const expand=code(3,'Expand batch',[440,0],`return $input.all().flatMap((item, i) => { if(!Array.isArray(item.json.body)) throw Error('Invalid invoice batch response'); return item.json.body.map(json => ({ json, pairedItem: { item:i } })); });`);
const render=code(4,'Render invoice',[660,0],`${renderInvoice.toString()}\n${validEmail.toString()}\nreturn $input.all().map((item,i)=>{const j=item.json;const pair={item:i};const ids={job_id:j.job_id,payment_id:j.payment_id,lease_token:j.lease_token};try{const to=j.payload.tenant_email,number=j.payload.invoice_number;if(!validEmail(to)||typeof number!=='string'||!/^INV-\\d{6,}$/.test(number))throw Error('Invalid recipient or invoice number');if(j.payload.resend===true)return {json:{...ids,to,number,ok:true,resend:true},pairedItem:pair};const pdf=renderInvoice(j.payload);return {json:{...ids,to,number,ok:true},binary:{pdf:{data:pdf.toString('base64'),mimeType:'application/pdf',fileName:number+'.pdf'}},pairedItem:pair};}catch(_){return {json:{...ids,ok:false},pairedItem:pair};}});`);
const renderOk=bool(5,'PDF is ready',[880,0],'$json.ok');
const isResend=bool(20,'Resend original?',[1090,-90],'$json.resend === true');
const download=node(24,'Download original PDF','httpRequest',4.2,[1310,-230],{method:'GET',url:expression("$vars.HOMERENTS_SUPABASE_URL + '/storage/v1/object/authenticated/invoices/payments/' + $json.payment_id + '.pdf'"),...credentials,options:{timeout:30000,response:{response:{responseFormat:'file',outputPropertyName:'pdf'}}}},{onError:'continueErrorOutput'});
const upload=node(6,'Save private PDF','httpRequest',4.2,[1310,-30],{method:'POST',url:expression("$vars.HOMERENTS_SUPABASE_URL + '/storage/v1/object/invoices/payments/' + $json.payment_id + '.pdf'"),...credentials,sendHeaders:true,headerParameters:{parameters:[{name:'Content-Type',value:'application/pdf'},{name:'x-upsert',value:'true'}]},sendBody:true,contentType:'binaryData',inputDataFieldName:'pdf',options:full},{onError:'continueErrorOutput'});
const begin=http(7,'Fence the send',[1530,-90],rpc('invoice_begin_send'),credentials,"JSON.stringify({p_job:$('Render invoice').item.json.job_id,p_lease:$('Render invoice').item.json.lease_token})",{},true);
const fenced=bool(8,'Lease still valid',[1750,-90],'$json.body === true');
const gmail=(i,name,position,{to,subject,message,attachment=false},extras={})=>node(i,name,'gmail',2.1,position,{
 resource:'message',operation:'send',sendTo:expression(to),subject:expression(subject),emailType:'text',message:expression(message),
 options:{appendAttribution:false,...(attachment?{attachmentsUi:{attachmentsBinary:[{property:'pdf'}]}}:{})},
},extras);
// Upload and RPC nodes return response JSON. Restore the original PDF using n8n's
// item linkage, not a batch position, because earlier branches can drop items.
const prepare=code(18,'Prepare invoice email',[1970,-170],`return $input.all().map((_,i)=>{const source=$('Render invoice').itemMatching(i);const pdf=source.json.resend?$('Download original PDF').itemMatching(i).binary?.pdf:source.binary?.pdf;if(!source.json.ok||!pdf)throw Error('Invoice PDF missing; email was not sent. Review the job.');return {json:{to:source.json.to,number:source.json.number},binary:{pdf:{...pdf,fileName:source.json.number+'.pdf',mimeType:'application/pdf'}},pairedItem:{item:i}};});`);
const send=gmail(9,'Email invoice',[2190,-170],{to:'$json.to',subject:"'Homerents invoice ' + $json.number",message:"'Thank you for your payment. Your invoice ' + $json.number + ' is attached.'",attachment:true},{onError:'continueRegularOutput',retryOnFail:false});
// Only a Gmail message ID counts as acceptance. Error items go to reconciliation.
const accepted=bool(19,'Gmail accepted invoice',[2410,-170],"!$json.error && typeof $json.id === 'string' && $json.id.length > 0");
const finish=http(10,'Mark invoice emailed',[2630,-170],rpc('invoice_finish'),credentials,"JSON.stringify({p_job:$('Render invoice').item.json.job_id,p_lease:$('Render invoice').item.json.lease_token})");
const verify=code(11,'Check delivery record',[2850,-170],`if($input.all().some(item=>item.json.body!==true))throw Error('Invoice email accepted but could not be reconciled. Check invoice jobs.'); return [];`);
const fail=(i,name,pos,why)=>http(i,name,pos,rpc('invoice_fail'),credentials,`JSON.stringify({p_job:$('Render invoice').item.json.job_id,p_lease:$('Render invoice').item.json.lease_token,p_error:${JSON.stringify(why)}})`);
const fails=[fail(12,'Record render error',[1530,155],'PDF render or invoice recipient validation failed.'),fail(13,'Record storage error',[1530,240],'Private PDF upload or download failed.'),fail(14,'Record fence error',[1530,325],'Start-send request failed; check the delivery state.'),fail(15,'Record mail error',[2630,60],'Gmail send failed or delivery could not be verified.')];
const managerAddress=`${validEmail.toString()}\nconst to=$vars.HOMERENTS_MANAGER_EMAIL;if(!validEmail(to))throw Error('Configure HOMERENTS_MANAGER_EMAIL.');`;
// A deliberately generic alert never forwards tenant names, bank references, raw request bodies or credentials.
const notify=code(16,'Prepare manager alert',[2640,280],managerAddress+`\nreturn [{json:{to,message:'An invoice step failed. Open the n8n execution and review the invoice job state. A send with an uncertain outcome must be reconciled in Gmail before being retried.'}}];`);
const managerMail={to:'$json.to',subject:"'Homerents workflow alert'",message:'$json.message'};
const alert=gmail(17,'Email manager',[2860,280],managerMail);
const output=(...names)=>names.map(name=>[{node:name,type:'main',index:0}]);
const worker={name:'Homerents - Invoice',nodes:[schedule,claim,expand,render,renderOk,isResend,download,upload,begin,fenced,prepare,send,accepted,finish,verify,...fails,notify,alert],pinData:{},connections:{
 'Each minute':{main:output('Claim invoices')},'Claim invoices':{main:output('Expand batch')},'Expand batch':{main:output('Render invoice')},'Render invoice':{main:output('PDF is ready')},'PDF is ready':{main:output('Resend original?','Record render error')},'Resend original?':{main:output('Download original PDF','Save private PDF')},'Download original PDF':{main:output('Fence the send','Record storage error')},'Save private PDF':{main:output('Fence the send','Record storage error')},'Fence the send':{main:output('Lease still valid','Record fence error')},'Lease still valid':{main:output('Prepare invoice email')},'Prepare invoice email':{main:output('Email invoice')},'Email invoice':{main:output('Gmail accepted invoice')},'Gmail accepted invoice':{main:output('Mark invoice emailed','Record mail error')},'Mark invoice emailed':{main:output('Check delivery record')},...Object.fromEntries(fails.map(n=>[n.name,{main:output('Prepare manager alert')}])), 'Prepare manager alert':{main:output('Email manager')}
},active:false,settings:{executionOrder:'v1',timezone:'Africa/Lagos',saveDataSuccessExecution:'none',saveDataErrorExecution:'none',saveManualExecutions:false}};
const errorNode=node(21,'Workflow error','errorTrigger',1,[0,0],{});
const errorFormat=code(22,'Prepare failure summary',[240,0],managerAddress+`\nconst event=$input.first().json;const execution=String(event.execution?.id||'unknown').replace(/[^0-9A-Za-z_-]/g,'').slice(0,48);const step=String(event.execution?.lastNodeExecuted||'workflow start').replace(/[^0-9A-Za-z _-]/g,'').slice(0,70);return [{json:{to,message:'Execution '+execution+' failed at '+step+'. Check the workflow and invoice state. Raw errors are intentionally omitted from email.'}}];`);
const errorMail=gmail(23,'Send error summary',[480,0],managerMail);
const handler={name:'Homerents - Invoice error handler',nodes:[errorNode,errorFormat,errorMail],pinData:{},connections:{'Workflow error':{main:output('Prepare failure summary')},'Prepare failure summary':{main:output('Send error summary')}},active:false,settings:{executionOrder:'v1',timezone:'Africa/Lagos',saveDataSuccessExecution:'none',saveDataErrorExecution:'none',saveManualExecutions:false}};
for(const [name,value] of [['03-invoice.json',worker],['00-invoice-error-handler.json',handler]])await writeFile(new URL('../n8n/'+name,import.meta.url),JSON.stringify(value,null,2)+'\n');
