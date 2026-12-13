import Link from 'next/link';
import {notFound} from 'next/navigation';
import {Plus} from 'lucide-react';
import {requireWorkspace} from '@/lib/records';
import {ownerLabels,payouts} from '@/lib/business-finance';
import {display,lagosDate,money} from '@/lib/records-model';
import {quarterLabel,quarterStart} from '@/lib/periods';
import {WorkspaceShell} from '@/components/workspace-shell';
export const metadata={title:'Payouts'};
export default async function Payouts({searchParams}:{searchParams:Promise<{notice?:string}>}){
 const [ctx,{notice}]=await Promise.all([requireWorkspace(),searchParams]);const owner=ctx.profile.role==='owner';if(ctx.profile.role==='agent')notFound();
 const [rows,labels]=await Promise.all([payouts(ctx),owner?Promise.resolve([]):ownerLabels(ctx)]);const names=new Map(labels.map(o=>[o.owner_id,o.owner_name]));
 return <WorkspaceShell active="payouts" name={ctx.profile.full_name} role={ctx.profile.role}><div className="records-title-row"><div><span className="records-eyebrow"><i/> MONEY OUT</span><h1>Payouts</h1><p>{owner?'Payouts recorded for your properties.':'Recorded owner payouts and management fee withdrawals.'}</p></div>{!owner&&<Link className="desk-button" href="/workspace/payouts/new"><Plus size={16}/>Record payout</Link>}</div>{notice==='recorded'&&<p className="form-status" role="status">Payout recorded.</p>}
 <section className="register"><header className="register-heading"><div><h2>Payout history</h2><p>{rows.length} records</p></div></header>{rows.length?<div className="table-cover"><table className="record-table"><thead><tr><th>Paid on</th><th>Paid to</th><th>Amount</th><th>Method</th><th>Reference</th></tr></thead><tbody>{rows.map(p=><tr key={p.id}><td data-label="Paid on">{lagosDate(p.paid_at)}</td><td data-label="Paid to">{p.type==='management_fee'?`Management fee · ${quarterLabel(p.fee_quarter??quarterStart(Date.parse(p.paid_at)))}`:owner?'Owner payout':names.get(p.owner_id||'')||'Owner payout'}</td><td data-label="Amount"><b>{money(Number(p.amount))}</b></td><td data-label="Method">{display(p.method)}</td><td data-label="Reference">{p.reference}</td></tr>)}</tbody></table></div>:<div className="records-empty"><h3>No payouts recorded</h3></div>}</section></WorkspaceShell>;
}
