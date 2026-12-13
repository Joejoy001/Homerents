'use client';
import { useActionState,useState } from 'react';
import Link from 'next/link';
import { Check, Plus } from 'lucide-react';
import { changePayment,recordPayment,resendInvoice } from '@/lib/payment-actions';
import { money } from '@/lib/records-model';
type Choice={id:string;label:string;amount:number;cycle:string;owed:number;cyclesOwed:number};
export function PaymentEntry({choices,agent,request}:{choices:Choice[];agent:boolean;request:string}){
 const [state,submit,pending]=useActionState(recordPayment,{});const [method,setMethod]=useState('cash');const [stay,setStay]=useState('');const [cycles,setCycles]=useState('1');const [search,setSearch]=useState('');
 const matches=choices.filter(choice=>choice.id===stay||choice.label.toLowerCase().includes(search.trim().toLowerCase()));
 const selectStay=(id:string)=>{setStay(id);setCycles(String(Math.min(120,Math.max(1,choices.find(choice=>choice.id===id)?.cyclesOwed??0))));};
 const item=choices.find(c=>c.id===stay);const n=Number(cycles);const valid=!!item&&Number.isInteger(n)&&n>=1&&n<=120;
 return <form action={submit} className="record-form"><input type="hidden" name="request" value={request}/><div className="record-fields">
 <label>Find a stay<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by tenant or property" maxLength={120}/></label>
 <label>Stay <span>*</span><select name="stay" required value={stay} onChange={e=>selectStay(e.target.value)}><option value="" disabled>Choose an active or upcoming stay</option>{matches.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select>{!matches.length&&search.trim()&&<small>No matching stays.</small>}</label>
 <label>Payment method <span>*</span><select name="method" required value={method} onChange={e=>setMethod(e.target.value)}><option value="cash">Cash</option><option value="transfer">Bank transfer claim</option></select>{agent&&method==='transfer'&&<small>An admin or manager must check the bank alert and confirm it.</small>}</label>
 <label>Billing cycles covered <span>*</span><input name="cycles" type="number" required min="1" max="120" step="1" value={cycles} onChange={e=>setCycles(e.target.value)}/><small>{item?`${money(item.amount)} per ${item.cycle} billing cycle`:'The rent is read from the chosen unit.'}</small></label>
 <label hidden={method!=='transfer'}>Bank transaction reference <span>*</span><input name="reference" type="text" required={method==='transfer'} maxLength={80} minLength={method==='transfer'?3:undefined} placeholder="Reference for the claimed transfer"/></label></div>
 {item&&<p className="form-status" aria-live="polite"><strong>Overdue rent: {money(item.owed)}</strong> · {item.cyclesOwed?`${item.cyclesOwed} overdue ${item.cyclesOwed===1?'cycle':'cycles'}`:'No overdue cycles'}{item.cyclesOwed>120?' · Record at most 120 cycles per payment.':''}</p>}
 <div className="payment-total" aria-live="polite"><div><strong>Total to record</strong><small>No fee for cash or transfer</small></div><b>{valid?money(item.amount*n):'—'}</b></div>
 {state.error&&<p role="alert" className="form-alert">{state.error}</p>}<div className="records-actions"><Link href="/workspace/payments" className="desk-button secondary">Cancel</Link><button className="desk-button" type="submit" disabled={pending||!choices.length}><Plus size={15}/>{pending?'Recording…':'Record pending payment'}</button></div></form>;
}
export function PaymentControl({id,action,method}:{id:string;action:'confirm'|'review';method:string}){
 const [state,submit,pending]=useActionState(changePayment,{});const [armed,setArmed]=useState(false);
 if(!armed)return <button type="button" className="desk-button secondary payment-control" onClick={()=>setArmed(true)}>{action==='confirm'?'Confirm':'Mark reviewed'}</button>;
 return <form action={submit} className="payment-confirm"><input type="hidden" name="id" value={id}/><input type="hidden" name="action" value={action}/><p>{action==='review'?'Have you checked this cash record?':method==='transfer'?'Confirm only after matching the bank alert or statement.':'Confirm only if the cash was received.'}</p>{state.error&&<p role="alert" className="form-alert">{state.error}</p>}<div><button type="button" className="desk-button secondary" onClick={()=>setArmed(false)} disabled={pending}>Cancel</button><button type="submit" className="desk-button" disabled={pending}><Check size={14}/>{pending?'Saving…':action==='review'?'Confirm review':'Confirm paid'}</button></div></form>;
}

export function InvoiceResend({id}:{id:string}){
 const [state,submit,pending]=useActionState(resendInvoice,{});const [open,setOpen]=useState(false);
 if(!open)return <button type="button" className="desk-button secondary payment-control" onClick={()=>setOpen(true)}>Resend invoice</button>;
 return <form action={submit} className="payment-confirm"><input type="hidden" name="id" value={id}/><p>Send the original PDF again to the original recipient?</p>{state.error&&<p className="form-alert" role="alert">{state.error}</p>}<div><button type="button" className="desk-button secondary" disabled={pending} onClick={()=>setOpen(false)}>Cancel</button><button type="submit" className="desk-button" disabled={pending}>{pending?'Queuing…':'Queue resend'}</button></div></form>;
}
