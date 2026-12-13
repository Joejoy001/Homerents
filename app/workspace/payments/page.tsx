import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Banknote, ClipboardCheck, Clock3, Plus, ReceiptText } from 'lucide-react';
import { readRecords, requireWorkspace } from '@/lib/records';
import { display,lagosDate,money } from '@/lib/records-model';
import { personLink } from '@/lib/workspace-links';
import { Status } from '@/components/records-views';
import { WorkspaceShell } from '@/components/workspace-shell';
import { PaymentControl } from '@/components/payment-forms';
export const metadata={title:'Payments'};
export const dynamic='force-dynamic';
type Payment={id:string;stay_id:string;unit_id:string;amount:number;cycles_covered:number;method:string;status:string;reference:string;invoice_number:string|null;invoice_pdf_path:string|null;invoice_sent_at:string|null;paid_at:string|null;created_at:string};
export default async function Payments({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const [query,current]=await Promise.all([searchParams,requireWorkspace()]);const {profile,client}=current;if(profile.role==='owner')notFound();
 const staff=profile.role!=='agent';const filter=query.view==='history'?'history':query.view==='review'&&staff?'review':'pending';
 const page=typeof query.page==='string'&&/^[1-9]\d{0,6}$/.test(query.page)?Number(query.page):1;const size=25;
 let req=client.from('payments').select('id,stay_id,unit_id,amount,cycles_covered,method,status,reference,invoice_number,invoice_pdf_path,invoice_sent_at,paid_at,created_at',{count:'exact'});
 if(filter==='pending')req=req.eq('status','pending');
 if(filter==='history')req=req.neq('status','pending');
 if(filter==='review')req=req.eq('status','paid').eq('confirmed_by_agent',true).is('admin_reviewed_at',null);
 const [list,records]=await Promise.all([req.order('created_at',{ascending:false}).order('id').range((page-1)*size,page*size-1),readRecords(current)]);
 if(list.error)throw new Error('Could not load the payments register.');
 const rows=(list.data||[]) as Payment[];const count=list.count??0;const ownersByStay=new Map(records.stays.map(s=>[s.id,s.occupant_id]));const names=new Map(records.occupants.map(o=>[o.id,o.full_name]));const units=new Map(records.units.map(u=>[u.id,u]));const props=new Map(records.properties.map(p=>[p.id,p.name]));
 const notice=query.notice==='recorded'?'Payment saved as pending. No invoice has been sent.':query.notice==='confirmed'?'Payment confirmed. The stay was extended and an invoice was queued.':query.notice==='reviewed'?'Cash payment marked as reviewed.':'';
 return <WorkspaceShell role={profile.role} name={profile.full_name} active="payments"><div className="records-title-row"><div><span className="records-eyebrow"><i/> RENT COLLECTION</span><h1>Payments</h1><p>{staff?'Confirm receipts, review agent cash and check invoice status.':'Record and confirm cash receipts.'}</p></div><Link href="/workspace/payments/new" className="desk-button"><Plus size={16}/>Record payment</Link></div>
 {notice&&<p className="form-status" role="status">{notice}</p>}
 <section className="register"><header className="register-heading"><div><h2>{filter==='history'?'Payment history':filter==='review'?'Agent cash review':'Pending payments'}</h2><p>{count} {count===1?'payment':'payments'}</p></div></header><nav className="register-filters" aria-label="Payment registers"><Link className={filter==='pending'?'chosen':''} href="/workspace/payments"><Clock3 size={14}/> Pending</Link>{staff&&<Link className={filter==='review'?'chosen':''} href="/workspace/payments?view=review"><ClipboardCheck size={14}/> Agent review</Link>}<Link className={filter==='history'?'chosen':''} href="/workspace/payments?view=history"><ReceiptText size={14}/> History</Link></nav>
 {rows.length?<div className="table-cover"><table className="record-table payment-table"><thead><tr><th>Occupant &amp; unit</th><th>Rent</th><th>Method</th><th>Status</th><th>{filter==='history'?'Invoice':'Action'}</th></tr></thead><tbody>{rows.map(p=>{const unit=units.get(p.unit_id);const occupant=ownersByStay.get(p.stay_id);return <tr key={p.id}><td data-label="Occupant & unit">{occupant&&names.has(occupant)?<Link className="record-link" href={personLink('occupants',occupant)}>{names.get(occupant)}</Link>:<b>Occupant</b>}<small>{unit?`${props.get(unit.property_id)||'Property'} · ${unit.unit_label}`:'Unit'}</small></td><td data-label="Rent" className="amount-cell"><b>{money(p.amount)}</b><small>{p.cycles_covered} {p.cycles_covered===1?'cycle':'cycles'}</small></td><td data-label="Method">{display(p.method)}{p.method==='transfer'&&<small>{p.reference.replace(/^TRANSFER:/,'')}</small>}</td><td data-label="Status"><Status status={p.status}/><small>{lagosDate(p.paid_at||p.created_at)}</small></td><td data-label={filter==='history'?'Invoice':'Action'}>{filter==='review'?<PaymentControl id={p.id} action="review" method={p.method}/>:filter==='pending'&&p.method!=='paystack'?<PaymentControl id={p.id} action="confirm" method={p.method}/>:filter==='history'&&p.invoice_number?<>{p.invoice_pdf_path?<Link className="table-action" href={`/workspace/payments/${p.id}/invoice`} prefetch={false}>{p.invoice_number} · PDF</Link>:<b>{p.invoice_number}</b>}<small>{p.invoice_sent_at?'Emailed':'Not yet emailed'}</small></>:'—'}</td></tr>;})}</tbody></table></div>:<div className="records-empty"><span><Banknote size={23}/></span><h3>No {filter==='review'?'cash payments to review':filter==='history'?'payment history':'pending payments'}</h3><p>{filter==='pending'?'New manual payments appear here before confirmation.':'Matching payments will appear here.'}</p></div>}
 {count>size&&<div className="payment-pages">{page>1&&<Link className="desk-button secondary" href={`?view=${filter}&page=${page-1}`}>Previous</Link>}<span>Page {page} of {Math.ceil(count/size)}</span>{page*size<count&&<Link className="desk-button secondary" href={`?view=${filter}&page=${page+1}`}>Next</Link>}</div>}</section></WorkspaceShell>;
}
