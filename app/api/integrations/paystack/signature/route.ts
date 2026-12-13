import { z } from 'zod';
import { maxPaystackBody, safeToken, verifyPaystackSignature } from '@/lib/paystack-security.mjs';
import { paystackEvent } from '@/lib/paystack-response.mjs';
export const runtime='nodejs';
const maxEnvelope=Math.ceil(maxPaystackBody*4/3)+8192;
const input=z.object({body:z.string().min(4).max(Math.ceil(maxPaystackBody/3)*4).regex(/^[A-Za-z0-9+/]+={0,2}$/),modern:z.string().max(4096).optional(),legacy:z.string().max(128).optional()});
const reply=(value:unknown,status:number)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:Request){
 const token=process.env.PAYSTACK_SIGNATURE_BRIDGE_TOKEN;
 const signingSecret=process.env.PAYSTACK_WEBHOOK_SECRET;
 const legacyKey=process.env.PAYSTACK_LEGACY_SECRET_KEY;
 if(!token||token.length<32||(!signingSecret&&!legacyKey))return reply({error:'Signature verifier not configured'},503);
 if(!safeToken(request.headers.get('x-homerents-signature-token'),token))return reply({error:'Unauthorized'},403);
 const reader=request.body?.getReader();if(!reader)return reply({error:'Invalid request'},400);
 try{
  const chunks:Uint8Array[]=[];let length=0;
  while(true){const {value,done}=await reader.read();if(done)break;length+=value.byteLength;if(length>maxEnvelope){await reader.cancel();return reply({error:'Request too large'},413);}chunks.push(value);}
  const data=input.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  if(!data.success)return reply({error:'Invalid request'},400);
  const {body,modern,legacy}=data.data;const raw=Buffer.from(body,'base64');
  if(raw.toString('base64')!==body)return reply({error:'Invalid request'},400);
  if(!verifyPaystackSignature(raw,{modern,legacy},{signingSecret,legacyKey}))return reply({error:'Invalid signature'},401);
  return reply(paystackEvent(raw),200);
 }catch{return reply({error:'Invalid request'},400);}
}
