'use server';
import { z } from 'zod';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { readProfile } from './records';
export type PaymentState={error?:string};
const fields=z.object({stay:z.uuid(),method:z.enum(['cash','transfer']),cycles:z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).refine(n=>n<=120),reference:z.string().trim().max(80),request:z.uuid()});
export async function recordPayment(_:PaymentState,form:FormData):Promise<PaymentState>{
 const auth=await readProfile();
 if(!auth||auth.profile.role==='owner')return {error:'You do not have permission to record payments.'};
 const parsed=fields.safeParse(Object.fromEntries(form));
 if(!parsed.success)return {error:'Select a stay, a payment method and between 1 and 120 billing cycles.'};
 const d=parsed.data;
 if(d.method==='transfer'&&!/^[A-Za-z0-9][A-Za-z0-9 ./_-]{2,79}$/.test(d.reference))return {error:'Enter the bank transaction reference from the transfer.'};
 const {error,data}=await auth.client.rpc('record_manual_payment',{p_stay:d.stay,p_cycles:d.cycles,p_method:d.method,p_bank_reference:d.reference||null,p_request:d.request});
 if(error||!data)return {error:error?.code==='23505'?'This reference or submission already exists. Check the payment list first.':error?.code==='22003'?'That amount exceeds the naira limit for a payment.':'Could not record this payment. Check that the stay is still active or upcoming.'};
 revalidatePath('/workspace/payments');redirect('/workspace/payments?notice=recorded');
}
export async function changePayment(_:PaymentState,form:FormData):Promise<PaymentState>{
 const auth=await readProfile();const d=z.object({id:z.uuid(),action:z.enum(['confirm','review'])}).safeParse(Object.fromEntries(form));
 if(!auth||auth.profile.role==='owner'||!d.success||(d.data.action==='review'&&auth.profile.role==='agent'))return {error:'You do not have permission for this action.'};
 const {data,error}=await auth.client.rpc(d.data.action==='confirm'?'confirm_manual_payment':'review_agent_payment',{p_payment:d.data.id});
 if(error||!data)return {error:error?.code==='23514'?error.message:'Could not complete this action. Check that the payment and your permissions are still valid.'};
 revalidatePath('/workspace','layout');redirect(`/workspace/payments?notice=${d.data.action==='confirm'?'confirmed':'reviewed'}`);
}

export async function resendInvoice(_:PaymentState,form:FormData):Promise<PaymentState>{
 const auth=await readProfile();const id=z.uuid().safeParse(form.get('id'));
 if(!auth||!['manager','admin'].includes(auth.profile.role)||!id.success)return {error:'You do not have permission to resend invoices.'};
 const {data,error}=await auth.client.rpc('request_invoice_resend',{p_payment:id.data});
 if(error||!data)return {error:error?.code==='23514'?error.message:'Could not queue the resend. Check the invoice status.'};
 revalidatePath('/workspace/payments');redirect('/workspace/payments?view=history&notice=resent');
}
