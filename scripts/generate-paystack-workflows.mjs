import {writeFile} from 'node:fs/promises';
import { paystackCheckoutUrl, verifiedCharge } from '../lib/paystack-response.mjs';
import {validEmail} from './invoice/render.mjs';
const id=n=>`ab9bc090-52e1-4b3f-8f0f-${String(n).padStart(12,'0')}`;
const node=(n,name,type,v,x,y,parameters)=>({id:id(n),name,type:`n8n-nodes-base.${type}`,typeVersion:v,position:[x,y],parameters});
const expr=s=>`={{ ${s} }}`;
const code=(n,name,x,y,js)=>node(n,name,'code',2,x,y,{jsCode:js});
const condition=(n,name,x,y,value)=>node(n,name,'if',2.2,x,y,{conditions:{options:{caseSensitive:true,typeValidation:'strict',version:2},conditions:[{id:id(n+100),leftValue:expr(value),rightValue:'',operator:{type:'boolean',operation:'true',singleValue:true}}],combinator:'and'},options:{}});
const hook=(n,name,path,auth,raw=false)=>({...node(n,name,'webhook',2,0,0,{httpMethod:'POST',path,...(auth?{authentication:'headerAuth'}:{}),responseMode:'responseNode',options:{...(raw?{rawBody:true}:{})}}),webhookId:id(n+200)});
const respond=(n,name,x,y,body,status=200)=>node(n,name,'respondToWebhook',1.4,x,y,{respondWith:'json',responseBody:expr(body),options:{responseCode:status}});
const header={authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth'};
const supabase={authentication:'genericCredentialType',genericAuthType:'httpCustomAuth'};
const http=(n,name,x,y,method,url,auth,body,timeout=8000,allowHttpError=false)=>node(n,name,'httpRequest',4.2,x,y,{method,url,...auth,...(body?{sendBody:true,specifyBody:'json',jsonBody:expr(`JSON.stringify(${body})`)}:{}),options:{timeout,redirect:{redirect:{followRedirects:false}},response:{response:{fullResponse:true,responseFormat:'json',...(allowHttpError?{neverError:true}:{})}}}});
const rpc=(n,name,x,y,fn,body)=>http(n,name,x,y,'POST',expr(`$vars.HOMERENTS_SUPABASE_URL + '/rest/v1/rpc/${fn}'`),supabase,body);
const flow=(name,nodes,edges)=>({name,nodes,pinData:{},connections:Object.fromEntries(Object.entries(edges).map(([from,targets])=>[from,{main:targets.map(target=>target?[{node:target,type:'main',index:0}]:[])}])),active:false,settings:{executionOrder:'v1',timezone:'Africa/Lagos',saveDataSuccessExecution:'none',saveDataErrorExecution:'none',saveManualExecutions:false}});
const mode=`const mode=$vars.HOMERENTS_PAYSTACK_MODE||'test';if(!['test','live'].includes(mode))throw Error('Paystack mode is not configured.');`;
const uuid=`const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);`;
const link=flow('Homerents - Create Paystack link',[
 hook(1,'Staff link request','homerents-paystack-link',true),
 code(2,'Validate link request',230,0,`${mode}\n${uuid}\nconst b=$input.first().json.body;if(!uuid(b?.actor)||!uuid(b?.stay)||!uuid(b?.request)||!Number.isInteger(b?.cycles)||b.cycles<1||b.cycles>120)throw Error('Invalid payment link request.');return [{json:{p_actor:b.actor,p_stay:b.stay,p_cycles:b.cycles,p_request:b.request,p_mode:mode}}];`),
 rpc(3,'Reserve pending payment',460,0,'prepare_paystack_payment','$json'),
 code(4,'Check reservation',690,0,`${paystackCheckoutUrl.toString()}\n${validEmail.toString()}\n${uuid}\nconst r=$input.first().json.body;if(!Array.isArray(r)||r.length!==1)throw Error('Invalid Paystack reservation.');const p=r[0];const total=Number(p.total_kobo);if(!uuid(p.payment_id)||!/^HR-[0-9a-f]{32}$/.test(p.reference)||!Number.isSafeInteger(total)||total<=0||total>99999999999999||typeof p.initialize!=='boolean')throw Error('Invalid Paystack reservation.');if(p.initialize&&!validEmail(p.email))throw Error('Invalid payment email.');if(!p.initialize&&!paystackCheckoutUrl(p.checkout_url))throw Error('Existing Paystack initialization needs reconciliation.');return [{json:{...p,total_kobo:total}}];`),
 condition(5,'Create checkout?',920,0,'$json.initialize'),
 http(6,'Initialize in Paystack',1150,-100,'POST','https://api.paystack.co/transaction/initialize',header,`{email:$json.email,amount:String($json.total_kobo),currency:'NGN',reference:$json.reference,channels:[$('Validate link request').first().json.p_mode === 'test' ? 'card' : 'bank_transfer'],callback_url:$vars.HOMERENTS_APP_URL + '/payment-return',metadata:JSON.stringify({payment_id:$json.payment_id})}`),
 code(7,'Validate checkout URL',1380,-100,`${paystackCheckoutUrl.toString()}\nconst p=$('Check reservation').first().json;const r=$input.first().json.body;if(r?.status!==true||r.data?.reference!==p.reference||!paystackCheckoutUrl(r.data?.authorization_url))throw Error('Paystack returned an unexpected checkout response.');return [{json:{p_payment:p.payment_id,p_reference:p.reference,p_url:r.data.authorization_url}}];`),
 rpc(8,'Save checkout URL',1610,-100,'save_paystack_checkout','$json'),
 code(9,'Build link response',1840,-100,`${mode}\nif($input.first().json.body!==true)throw Error('Checkout URL could not be saved. Reconcile the reference in Paystack.');const saved=$('Validate checkout URL').first().json;const quote=$('Check reservation').first().json;return [{json:{url:saved.p_url,reference:saved.p_reference,amountKobo:quote.total_kobo,mode}}];`),
 respond(10,'Return new link',2070,-100,'$json'),
 respond(11,'Return existing link',1150,130,`{url:$json.checkout_url,reference:$json.reference,amountKobo:$json.total_kobo,mode:$('Validate link request').first().json.p_mode}`),
],{'Staff link request':['Validate link request'],'Validate link request':['Reserve pending payment'],'Reserve pending payment':['Check reservation'],'Check reservation':['Create checkout?'],'Create checkout?':['Initialize in Paystack','Return existing link'],'Initialize in Paystack':['Validate checkout URL'],'Validate checkout URL':['Save checkout URL'],'Save checkout URL':['Build link response'],'Build link response':['Return new link']});

const webhook=flow('Homerents - Paystack webhook',[
 hook(30,'Paystack event','homerents-paystack-events',false,true),
 code(31,'Read raw payload',230,0,`const item=$input.first(), headers=item.json.headers||{};if(!item.binary?.data)return [{json:{invalid:true}}];const raw=await this.helpers.getBinaryDataBuffer(0,'data');const modern=headers['paystack-signature'],legacy=headers['x-paystack-signature'];if(!raw.length||raw.length>262144||(modern===undefined&&legacy===undefined)||(modern!==undefined&&(typeof modern!=='string'||modern.length>4096))||(legacy!==undefined&&(typeof legacy!=='string'||legacy.length>128)))return [{json:{invalid:true}}];return [{json:{body:raw.toString('base64'),modern,legacy}}];`),
 condition(32,'Signature headers present?',460,0,'!$json.invalid'),
 http(33,'Check raw signature',690,0,'POST',expr("$vars.HOMERENTS_APP_URL + '/api/integrations/paystack/signature'"),header,'$json',4500,true),
 code(34,'Classify signature result',920,0,`const {statusCode,body}=$input.first().json;if([400,401,413].includes(statusCode))return [{json:{authorized:false,verify:false}}];if(statusCode!==200||!['ignore','verify'].includes(body?.action)||(body.action==='verify'&&!/^HR-[0-9a-f]{32}$/.test(body.reference)))throw Error('Paystack signature verifier unavailable or misconfigured.');return [{json:{authorized:true,verify:body.action==='verify',reference:body.reference}}];`),
 condition(35,'Signature valid?',1150,0,'$json.authorized'),
 condition(36,'Homerents charge success?',1380,-90,'$json.verify'),
 http(37,'Reverify with Paystack',1610,-230,'GET',expr("'https://api.paystack.co/transaction/verify/' + encodeURIComponent($json.reference)"),header),
 code(38,'Validate verified charge',1840,-230,`${mode}\n${verifiedCharge.toString()}\nreturn [{json:verifiedCharge($input.first().json.body,$('Classify signature result').first().json.reference,mode)}];`),
 rpc(39,'Confirm exact charge atomically',2070,-230,'confirm_verified_paystack','$json'),
 code(40,'Validate confirmation',2300,-230,`${uuid}\nconst r=$input.first().json.body;if(!uuid(r)||r!==$('Validate verified charge').first().json.p_payment)throw Error('Verified charge was not recorded; check the payment reference.');return [{json:{received:true}}];`),
 respond(41,'Acknowledge charge',2530,-230,'$json'),
 respond(42,'Ignore valid unrelated event',1620,40,'{received:true}'),
 respond(43,'Reject signature',1390,230,"{error:'Invalid signature'}",401),
],{'Paystack event':['Read raw payload'],'Read raw payload':['Signature headers present?'],'Signature headers present?':['Check raw signature','Reject signature'],'Check raw signature':['Classify signature result'],'Classify signature result':['Signature valid?'],'Signature valid?':['Homerents charge success?','Reject signature'],'Homerents charge success?':['Reverify with Paystack','Ignore valid unrelated event'],'Reverify with Paystack':['Validate verified charge'],'Validate verified charge':['Confirm exact charge atomically'],'Confirm exact charge atomically':['Validate confirmation'],'Validate confirmation':['Acknowledge charge']});
const error=flow('Homerents - Paystack error handler',[
 node(51,'Workflow failed','errorTrigger',1,0,0,{}),
 code(52,'Prepare manager alert',230,0,`${validEmail.toString()}\nconst input=$input.first().json,to=$vars.HOMERENTS_MANAGER_EMAIL;if(!validEmail(to))throw Error('Configure manager email.');const clean=(v,d)=>String(v||d).replace(/[^A-Za-z0-9 _-]/g,'').slice(0,96);const name=clean(input.workflow?.name,'Homerents Paystack');const step=clean(input.execution?.lastNodeExecuted,'workflow start');const exec=clean(input.execution?.id,'unknown');return [{json:{to,message:name+' failed at '+step+' (execution '+exec+'). Check credentials or reconcile the payment in Paystack and Supabase before issuing another link. Raw errors are not sent by email.'}}];`),
 node(53,'Email manager','gmail',2.1,460,0,{resource:'message',operation:'send',sendTo:expr('$json.to'),subject:'Homerents · Paystack workflow alert',emailType:'text',message:expr('$json.message'),options:{appendAttribution:false}}),
],{'Workflow failed':['Prepare manager alert'],'Prepare manager alert':['Email manager']});
for(const [name,json] of [['01-paystack-link.json',link],['02-paystack-webhook.json',webhook],['00-paystack-error-handler.json',error]])await writeFile(new URL('../n8n/'+name,import.meta.url),JSON.stringify(json,null,2)+'\n');
