import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {paystackEvent,paystackCheckoutUrl,verifiedCharge} from '../lib/paystack-response.mjs';
import {verifyPaystackSignature,safeToken} from '../lib/paystack-security.mjs';
const ref='HR-0123456789abcdef0123456789abcdef',payment='00000000-1122-4000-9000-000000000060';
const raw=Buffer.from(`{ "event":"charge.success", "data":{"reference":"${ref}","amount":1.00} }`);
const signingSecret='whsec_fixture_only',legacyKey='sk_test_fixture_only',stamp=1765537200;
const hmac=(secret,raw,prefix='')=>createHmac('sha512',secret).update(prefix).update(raw).digest('hex');
const modern=(time,hex)=>`t=${time},v1=whk_fixture:${hex}`;
const digest=hmac(signingSecret,raw,`${stamp}.`);
test('Paystack signatures preserve raw bytes, check time window and reject malformed or downgraded headers',()=>{
 assert.ok(verifyPaystackSignature(raw,{modern:modern(stamp,digest)},{signingSecret},stamp));
 assert.ok(verifyPaystackSignature(raw,{modern:`${modern(stamp,'0'.repeat(128))},v1=whk_other:${digest}`},{signingSecret},stamp+300));
 assert.equal(verifyPaystackSignature(raw,{modern:modern(stamp,digest)},{signingSecret},stamp+301),false);
 assert.equal(verifyPaystackSignature(Buffer.from(JSON.stringify(JSON.parse(raw))),{modern:modern(stamp,digest)},{signingSecret},stamp),false);
 assert.equal(verifyPaystackSignature(raw,{modern:`${modern(stamp,digest)},t=${stamp}`},{signingSecret},stamp),false);
 const legacy=hmac(legacyKey,raw);
 assert.ok(verifyPaystackSignature(raw,{legacy},{legacyKey},stamp));
 assert.equal(verifyPaystackSignature(raw,{modern:modern(stamp,'00'),legacy},{signingSecret,legacyKey},stamp),false);
 assert.equal(verifyPaystackSignature(raw,{legacy:legacy.slice(2)},{legacyKey},stamp),false);
 assert.equal(safeToken('A'.repeat(32),'A'.repeat(32)),true);assert.equal(safeToken('A','A'),false);
});
test('webhook payload gives only reference; verify response must match reference, currency, mode, channel, amount type and metadata',()=>{
 assert.deepEqual(paystackEvent(raw),{action:'verify',reference:ref});
 assert.deepEqual(paystackEvent(Buffer.from('{"event":"charge.failed"}')),{action:'ignore'});
 assert.deepEqual(paystackEvent(Buffer.from('{"event":"charge.success","data":{"reference":"someone-else"}}')),{action:'ignore'});
 const d={status:'success',reference:ref,domain:'test',currency:'NGN',channel:'card',amount:101523,paid_at:'2026-12-13T12:00:00Z',metadata:{payment_id:payment}};
 const expected={p_reference:ref,p_payment:payment,p_kobo:d.amount,p_currency:'NGN',p_mode:'test',p_paid_at:d.paid_at};
 assert.deepEqual(verifiedCharge({status:true,data:d},ref,'test'),expected);
 assert.equal(verifiedCharge({status:true,data:{...d,domain:'live',channel:'bank_transfer',metadata:JSON.stringify(d.metadata)}},ref,'live').p_mode,'live');
 for(const change of [{status:'pending'},{reference:'bad-ref'},{currency:'USD'},{domain:'live'},{channel:'bank_transfer'},{amount:1.2},{amount:'101523'},{paid_at:'bad'},{metadata:'{}'},{metadata:'{'}])assert.throws(()=>verifiedCharge({status:true,data:{...d,...change}},ref,'test'),/Paystack/);
 assert.equal(paystackCheckoutUrl('https://checkout.paystack.com/abc_q'),true);
 for(const url of ['http://checkout.paystack.com/abc','https://checkout.paystack.com.evil.example/abc','https://checkout.paystack.com@bad.example/abc','https://checkout.paystack.com/abc\n','https://checkout.paystack.com/../abc'])assert.equal(paystackCheckoutUrl(url),false);
});
test('exported n8n webhooks are inactive and verify raw signature, provider data, then database',async()=>{
 const load=async file=>JSON.parse(await readFile(new URL('../n8n/'+file,import.meta.url),'utf8'));
 const link=await load('01-paystack-link.json'),hook=await load('02-paystack-webhook.json'),errors=await load('00-paystack-error-handler.json');
 for(const flow of [link,hook,errors]){
  assert.equal(flow.active,false);assert.equal(flow.settings.saveDataSuccessExecution,'none');
  for(const n of flow.nodes){assert.equal(n.credentials,undefined);if(n.type.endsWith('.code'))assert.doesNotThrow(()=>new(Object.getPrototypeOf(async function(){}).constructor)(n.parameters.jsCode));}
 }
 assert.equal(link.nodes[0].parameters.authentication,'headerAuth');assert.equal(hook.nodes[0].parameters.options.rawBody,true);
 assert.equal(hook.connections['Signature valid?'].main[1][0].node,'Reject signature');
 assert.equal(hook.connections['Reverify with Paystack'].main[0][0].node,'Validate verified charge');
 assert.equal(hook.connections['Validate verified charge'].main[0][0].node,'Confirm exact charge atomically');
 const read=hook.nodes.find(n=>n.name==='Read raw payload');
 const execute=new(Object.getPrototypeOf(async function(){}).constructor)('$input',read.parameters.jsCode);
 const [item]=await execute.call({helpers:{getBinaryDataBuffer:async()=>raw}},{first:()=>({json:{headers:{'paystack-signature':modern(stamp,digest)},body:{wrong:true}},binary:{data:{}}})});
 assert.equal(item.json.body,raw.toString('base64'));
});
