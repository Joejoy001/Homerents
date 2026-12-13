'use client';
import Link from 'next/link';
import {useState,useActionState} from 'react';
import {generateStatement,recordPayout,resendStatement} from '@/lib/business-finance-actions';
import type {OwnerLabel} from '@/lib/business-finance';
const Alert=({error}:{error?:string})=>error?<p className="form-alert" role="alert">{error}</p>:null;
const OwnerSelect=({owners,selected}:{owners:OwnerLabel[];selected?:string})=><label>Owner<select name="owner" required defaultValue={selected||''}><option value="" disabled>Choose an owner</option>{owners.map(o=><option key={o.owner_id} value={o.owner_id}>{o.owner_name}</option>)}</select></label>;
export function PayoutForm({owners,now,quarter}:{owners:OwnerLabel[];now:string;quarter:string}){
 const [state,submit,busy]=useActionState(recordPayout,{});const [type,setType]=useState('owner_payout');
 return <form className="record-form" action={submit}><div className="record-fields"><label>Payout type<select name="type" value={type} onChange={e=>setType(e.target.value)}><option value="owner_payout">Owner payout</option><option value="management_fee">Management fee withdrawal</option></select></label>{type==='owner_payout'?<OwnerSelect owners={owners}/>:<label>Fee quarter starts<input name="quarter" required type="date" defaultValue={quarter}/><small>Choose the quarter whose commission was withdrawn, even if you withdrew it later.</small></label>}<label>Amount (₦)<input name="amount" type="number" inputMode="decimal" min="0.01" max="999999999999.99" step="0.01" required/></label><label>Paid on (Lagos)<input name="paidAt" type="datetime-local" required defaultValue={now} max={now}/></label><label>Method<select name="method" defaultValue="transfer"><option value="transfer">Bank transfer</option><option value="cash">Cash</option></select></label><label>Payment reference<input name="reference" required minLength={3} maxLength={80}/></label></div><Alert {...state}/><div className="records-actions"><Link className="desk-button secondary" href="/workspace/payouts">Cancel</Link><button type="submit" className="desk-button" disabled={busy}>{busy?'Recording…':'Record payout'}</button></div></form>;
}
export function StatementForm({owners,start}:{owners:OwnerLabel[];start:string}){
 const [state,submit,busy]=useActionState(generateStatement,{});
 return <form className="record-form" action={submit}><div className="record-fields"><OwnerSelect owners={owners}/><label>Period type<select name="frequency" defaultValue="quarterly"><option value="quarterly">Calendar quarter</option><option value="monthly">Calendar month</option></select></label><label>Period start<input name="period" required type="date" defaultValue={start}/><small>Use the first day of a closed month or quarter.</small></label></div><Alert {...state}/><div className="records-actions"><Link className="desk-button secondary" href="/workspace/statements">Cancel</Link><button type="submit" className="desk-button" disabled={busy||!owners.length}>{busy?'Generating…':'Generate statement'}</button></div></form>;
}
export function StatementResend({id}:{id:string}){
 const [state,submit,busy]=useActionState(resendStatement,{});const [armed,setArmed]=useState(false);
 return armed?<form className="payment-confirm" action={submit}><input type="hidden" name="id" value={id}/><p>Email the original PDF to the original recipient?</p><Alert {...state}/><div><button type="button" className="desk-button secondary" onClick={()=>setArmed(false)}>Cancel</button><button type="submit" className="desk-button" disabled={busy}>Queue resend</button></div></form>:<button type="button" className="desk-button secondary payment-control" onClick={()=>setArmed(true)}>Resend</button>;
}
