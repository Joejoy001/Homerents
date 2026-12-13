'use server';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {z} from 'zod';
import {readProfile} from './records';
import {lagosDay} from './repairs';
import {supabaseConfig} from './supabase-config';
import {maxReceiptBytes,receiptImageType} from './repair-receipt.mjs';
export type RepairState={error?:string};
const isEditor=(role:string)=>role==='manager'||role==='agent';
const msg=(error:{code?:string;message?:string}|null)=>error?.code==='23514'?error.message??'Check the repair details.':'Could not save the repair. Refresh the page and try again.';
export async function reportRepair(_:RepairState,form:FormData):Promise<RepairState>{
 const ctx=await readProfile();if(!ctx||!isEditor(ctx.profile.role))return {error:'You do not have permission to report repairs.'};
 const d=z.object({unit:z.uuid(),description:z.string().trim().min(3).max(600).refine(s=>!/[\u0000-\u001f\u007f]/.test(s))}).safeParse(Object.fromEntries(form));
 if(!d.success)return {error:'Choose an apartment and give a short description of the repair.'};
 const {data,error}=await ctx.client.rpc('report_unit_repair',{p_unit:d.data.unit,p_description:d.data.description});
 if(!data||error)return {error:msg(error)};
 revalidatePath('/workspace','layout');redirect('/workspace/repairs?notice=reported');
}
export async function closeRepair(_:RepairState,form:FormData):Promise<RepairState>{
 const ctx=await readProfile();if(!ctx||!isEditor(ctx.profile.role))return {error:'You do not have permission to close repairs.'};
 const d=z.object({id:z.uuid(),cost:z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/),fixedOn:z.iso.date()}).safeParse(Object.fromEntries(form));
 if(!d.success)return {error:'Enter a valid repair cost and fixed date.'};
 const {id,cost,fixedOn}=d.data;
 const {data:repair,error:lookup}=await ctx.client.from('repairs').select('status,reported_at').eq('id',id).maybeSingle();
 if(lookup||repair?.status!=='reported')return {error:'This repair is no longer open.'};
 if(fixedOn<lagosDay(new Date(repair.reported_at))||fixedOn>lagosDay(new Date()))return {error:'Choose a fixed date between the report date and today in Lagos.'};
 const file=form.get('receipt');const hasFile=file instanceof File&&file.size>0;
 if(Number(cost)>0&&!hasFile)return {error:'Attach a receipt photo for a paid repair.'};
 let path:string|null=null;
 if(hasFile){
  if(file.size>maxReceiptBytes)return {error:'Choose a receipt photo smaller than 3 MB.'};
  const bytes=new Uint8Array(await file.arrayBuffer()),image=receiptImageType(bytes);
  if(!image)return {error:'Choose a JPG, PNG or WebP photo.'};
  const config=supabaseConfig(),secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!config||!secret)return {error:'Receipt uploads are not configured yet.'};
  const storage=createClient(config.url,secret,{auth:{persistSession:false,autoRefreshToken:false}}).storage;
  path=`repairs/${id}/${ctx.profile.id}/${randomUUID()}.${image.extension}`;
  const uploaded=await storage.from('receipts').upload(path,bytes,{contentType:image.type,upsert:false});
  if(uploaded.error)return {error:'Could not upload the private receipt. The repair has not been closed.'};
 }
 const {data,error}=await ctx.client.rpc('finish_unit_repair',{p_repair:id,p_cost:cost,p_fixed_on:fixedOn,p_receipt_path:path});
 // Do not delete an upload after an ambiguous API failure: the transaction may
 // have committed. Unlinked files remain private and can be reconciled by ops.
 if(!data||error)return {error:msg(error)};
 revalidatePath('/workspace','layout');redirect('/workspace/repairs?notice=fixed');
}
