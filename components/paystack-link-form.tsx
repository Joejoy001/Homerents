'use client';
import {useActionState,useState} from 'react';
import Link from 'next/link';
import { Link2 } from 'lucide-react';
import {createPaystackLink} from '@/lib/paystack-actions';
import {money} from '@/lib/records-model';
export type LinkStay={id:string;label:string;cycle:string;amount:number};
export function CheckoutLink({url}:{url:string}){
 const [status,setStatus]=useState('');
 async function copy(){try{await navigator.clipboard.writeText(url);setStatus('Link copied');}catch{setStatus('Open the checkout and copy its address.');}}
 return <div className="checkout-link"><a className="record-link" href={url} target="_blank" rel="noopener noreferrer">Open checkout</a><button type="button" className="desk-button secondary payment-control" onClick={copy}>Copy link</button>{status&&<small aria-live="polite">{status}</small>}</div>;
}
export function PaystackLinkForm({choices,request}:{choices:LinkStay[];request:string}){
 const [result,submit,pending]=useActionState(createPaystackLink,{});const [search,setSearch]=useState('');const [stay,setStay]=useState('');const [cycles,setCycles]=useState('1');
 const matches=choices.filter(o=>o.id===stay||o.label.toLowerCase().includes(search.trim().toLowerCase()));
 const item=choices.find(o=>o.id===stay),n=Number(cycles);const estimate=item&&Number.isInteger(n)&&n>=1&&n<=120?money(item.amount*n):'—';
 if(result.url)return <div className="record-form"><p className="form-status" role="status"><strong>{result.mode==='test'?'Test checkout created — do not share with a real tenant.':'Checkout created — payment is pending.'}</strong></p><p>Tenant pays <strong>{money((result.amountKobo??0)/100)}</strong>, including the Paystack fee.</p><p>Reference: <code>{result.reference}</code></p><input type="url" aria-label="Paystack checkout URL" value={result.url} readOnly onFocus={e=>e.target.select()}/><div className="records-actions"><CheckoutLink url={result.url}/><Link className="desk-button secondary" href="/workspace/payments">Back to payments</Link></div></div>;
 return <form className="record-form" action={submit}><input type="hidden" name="request" value={request}/><div className="record-fields"><label>Find a stay<input type="search" value={search} maxLength={120} onChange={e=>setSearch(e.target.value)} placeholder="Search by tenant or property"/></label><label>Stay<select required name="stay" value={stay} onChange={e=>setStay(e.target.value)}><option value="" disabled>Select a stay</option>{matches.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label><label>Cycles to pay<input type="number" required min="1" max="120" step="1" value={cycles} name="cycles" onChange={e=>setCycles(e.target.value)}/></label></div><div className="payment-total"><div><strong>Rent before fees</strong><small>The exact Paystack total is shown after checkout is created.</small></div><b>{estimate}</b></div>{result.error&&<p className="form-alert" role="alert">{result.error}</p>}<div className="records-actions"><Link className="desk-button secondary" href="/workspace/payments">Cancel</Link><button className="desk-button" type="submit" disabled={pending||!stay}><Link2 size={16}/>{pending?'Creating checkout…':'Create checkout link'}</button></div></form>;
}
