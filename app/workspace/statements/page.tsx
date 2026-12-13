import Link from 'next/link';
import {notFound} from 'next/navigation';
import {Plus} from 'lucide-react';
import {requireWorkspace} from '@/lib/records';
import {ownerLabels,statements} from '@/lib/business-finance';
import {money} from '@/lib/records-model';
import {periodLabel} from '@/lib/periods';
import {WorkspaceShell} from '@/components/workspace-shell';
import {StatementResend} from '@/components/business-finance-forms';
export const metadata={title:'Owner statements'};
export default async function Statements({searchParams}:{searchParams:Promise<{notice?:string}>}){
 const [ctx,{notice}]=await Promise.all([requireWorkspace(),searchParams]);const owner=ctx.profile.role==='owner',manager=ctx.profile.role==='manager';if(ctx.profile.role==='agent')notFound();
 const [rows,labels]=await Promise.all([statements(ctx),owner?Promise.resolve([]):ownerLabels(ctx)]);const names=new Map(labels.map(o=>[o.owner_id,o.owner_name]));
 return <WorkspaceShell active="statements" name={ctx.profile.full_name} role={ctx.profile.role}><div className="records-title-row"><div><span className="records-eyebrow"><i/> OWNER REPORTING</span><h1>Statements</h1><p>Rent collected less commission and repair costs for completed Lagos periods.</p></div>{manager&&<Link className="desk-button" href="/workspace/statements/new"><Plus size={16}/>Generate statement</Link>}</div>{manager&&notice&&['generated','resend'].includes(notice)&&<p className="form-status" role="status">{notice==='resend'?'Statement resend queued.':'Statement saved. If new, its PDF and email are queued.'}</p>}
 <section className="register"><header className="register-heading"><div><h2>Statement register</h2><p>{rows.length} saved statements</p></div></header>{rows.length?<div className="table-cover"><table className="record-table"><thead><tr><th>Period</th>{!owner&&<th>Owner</th>}<th>Rent</th><th>Commission</th><th>Repairs</th><th>Amount owed</th><th>PDF</th></tr></thead><tbody>{rows.map(s=><tr key={s.id}><td data-label="Period" className="repair-description">{periodLabel(s.period_start,s.period_end)}</td>{!owner&&<td data-label="Owner">{names.get(s.owner_id)||'Owner'}</td>}<td data-label="Rent">{money(Number(s.rent_collected))}</td><td data-label="Commission">{money(Number(s.commission_amount))}<small>{Number((Number(s.commission_rate)*100).toFixed(4))}%</small></td><td data-label="Repairs">{money(Number(s.repairs_total))}</td><td data-label="Amount owed"><b>{money(Number(s.amount_owed))}</b></td><td data-label="PDF">{s.pdf_path?<Link className="record-link" prefetch={false} href={`/workspace/statements/${s.id}/pdf`}>Download PDF</Link>:<small>PDF not yet available</small>}{manager&&s.pdf_path&&s.sent_at&&<StatementResend id={s.id}/>}</td></tr>)}</tbody></table></div>:<div className="records-empty"><h3>No statements yet</h3><p>Saved statements will appear here when a period is closed.</p></div>}</section></WorkspaceShell>;
}
