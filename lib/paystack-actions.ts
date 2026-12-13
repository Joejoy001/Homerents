'use server';
import {z} from 'zod';
import {revalidatePath} from 'next/cache';
import {readProfile} from './records';
import {paystackCheckoutUrl} from './paystack-response.mjs';
export type LinkState={error?:string;url?:string;reference?:string;amountKobo?:number;mode?:'test'|'live'};
const input=z.object({stay:z.uuid(),request:z.uuid(),cycles:z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).refine(n=>n<=120)});
const output=z.object({url:z.string().refine(paystackCheckoutUrl),reference:z.string().regex(/^HR-[a-f0-9]{32}$/),amountKobo:z.number().int().positive().max(99999999999999),mode:z.enum(['test','live'])});
export async function createPaystackLink(_:LinkState,form:FormData):Promise<LinkState>{
 const auth=await readProfile();
 if(!auth||!['manager','admin'].includes(auth.profile.role))return {error:'You do not have permission to create online payment links.'};
 const values=input.safeParse(Object.fromEntries(form));
 if(!values.success)return {error:'Choose a stay and between 1 and 120 cycles.'};
 const url=process.env.N8N_HOMERENTS_LINK_URL,token=process.env.N8N_HOMERENTS_LINK_TOKEN;
 if(!url||!token||token.length<32||!/^https:\/\/[^\s]+$/.test(url))return {error:'Paystack link creation is not configured yet.'};
 try{
  const response=await fetch(url,{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(27000),headers:{'Content-Type':'application/json','X-Homerents-Link-Token':token},body:JSON.stringify({...values.data,actor:auth.profile.id})});
  const data=output.safeParse(response.ok?await response.json():null);
  if(!data.success)return {error:'No checkout link returned. Check Pending payments before requesting another link.'};
  revalidatePath('/workspace/payments');return data.data;
 }catch{return {error:'Could not reach the checkout workflow. Check Pending payments before requesting another link.'};}
}
