'use server';
import {z} from 'zod';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {readProfile} from './records';
export type FinanceFormState={error?:string};
const date=z.iso.date(), uuid=z.uuid();
const payout=z.object({owner:uuid.or(z.literal('')).optional(),type:z.enum(['owner_payout','management_fee']),amount:z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/).refine(x=>Number(x)>0),paidAt:z.string().regex(/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}$/).refine(v=>date.safeParse(v.slice(0,10)).success&&z.iso.time().safeParse(v.slice(11)).success),method:z.enum(['cash','transfer']),reference:z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9 ./_:-]{2,79}$/),quarter:date.or(z.literal('')).optional()});
const errorText=(error:{code?:string;message?:string}|null)=>error?.code==='23514'?error.message??'Check the amount and dates.':error?.code==='23505'?'This reference was already recorded.':'Could not save this change. Check your access and try again.';
export async function recordPayout(_:FinanceFormState,form:FormData):Promise<FinanceFormState>{
 const ctx=await readProfile();if(!ctx||!['manager','admin'].includes(ctx.profile.role))return{error:'You do not have permission to record payouts.'};
 const parsed=payout.safeParse(Object.fromEntries(form));if(!parsed.success)return{error:'Enter a valid payout amount, date, method and reference.'};
 const d=parsed.data,owner=d.type==='owner_payout';
 const {data,error}=await ctx.client.rpc('record_business_payout',{p_owner:owner?d.owner||null:null,p_type:d.type,p_amount:d.amount,p_paid_at:new Date(`${d.paidAt}:00+01:00`).toISOString(),p_method:d.method,p_reference:d.reference,p_quarter:owner?null:d.quarter||null});
 if(!data||error)return{error:errorText(error)};
 revalidatePath('/workspace','layout');redirect('/workspace/payouts?notice=recorded');
}
export async function generateStatement(_:FinanceFormState,form:FormData):Promise<FinanceFormState>{
 const ctx=await readProfile();if(ctx?.profile.role!=='manager')return{error:'Only a manager can generate statements.'};
 const parsed=z.object({owner:uuid,period:date,frequency:z.enum(['monthly','quarterly'])}).safeParse(Object.fromEntries(form));if(!parsed.success)return{error:'Choose an owner, frequency and period start.'};
 const {owner,period,frequency}=parsed.data;const {data,error}=await ctx.client.rpc('generate_owner_statement',{p_owner:owner,p_start:period,p_frequency:frequency});
 if(!data||error)return{error:errorText(error)};revalidatePath('/workspace','layout');redirect('/workspace/statements?notice=generated');
}
export async function resendStatement(_:FinanceFormState,form:FormData):Promise<FinanceFormState>{
 const ctx=await readProfile();const id=uuid.safeParse(form.get('id'));if(ctx?.profile.role!=='manager'||!id.success)return{error:'Only a manager can resend statements.'};
 const {data,error}=await ctx.client.rpc('request_statement_resend',{p_statement:id.data});if(!data||error)return{error:errorText(error)};
 revalidatePath('/workspace/statements');redirect('/workspace/statements?notice=resend');
}
