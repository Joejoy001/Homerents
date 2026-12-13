import Link from 'next/link';
import { Wrench, Plus, ReceiptText, Clock3 } from 'lucide-react';
import { requireWorkspace } from '@/lib/records';
import { canEditRepair,repairWorkspace } from '@/lib/repairs';
import { lagosDate,money } from '@/lib/records-model';
import { propertyLink } from '@/lib/workspace-links';
import { WorkspaceShell } from '@/components/workspace-shell';
export const metadata={title:'Repairs'};
export const dynamic='force-dynamic';
export default async function RepairsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const [ctx,query]=await Promise.all([requireWorkspace(),searchParams]);const {profile}=ctx;
 const {repairs,units,properties,owners}=await repairWorkspace(ctx);const ownerView=profile.role==='owner', edit=canEditRepair(profile.role),ownNames=profile.role==='manager'||profile.role==='admin';
 const group=typeof query.owner==='string'&&ownNames&&owners.some(item=>item.owner_id===query.owner)?query.owner:'';
 const propertyId=typeof query.property==='string'&&properties.some(item=>item.id===query.property)?query.property:'';
 const status=query.status==='reported'||query.status==='fixed'?query.status:'';
 const q=typeof query.q==='string'?query.q.trim().slice(0,120):'';
 const unitBy=new Map(units.map(u=>[u.id,u])),propertiesBy=new Map(properties.map(p=>[p.id,p])),ownersBy=new Map(owners.map(o=>[o.owner_id,o.owner_name]));
 const displayed=repairs.flatMap(r=>{
  const unit=unitBy.get(r.unit_id),property=unit&&propertiesBy.get(unit.property_id);if(!unit||!property)return [];
  if((status&&r.status!==status)||(group&&property.owner_id!==group)||(propertyId&&property.id!==propertyId)||(q&&!`${unit.unit_label} ${property.name} ${property.address} ${r.description}`.toLowerCase().includes(q.toLowerCase())))return [];
  return [{repair:r,unit,property,owner:ownersBy.get(property.owner_id)}];
 }).sort((a,b)=>Number(a.repair.status==='fixed')-Number(b.repair.status==='fixed')||Date.parse(b.repair.fixed_at??b.repair.reported_at)-Date.parse(a.repair.fixed_at??a.repair.reported_at));
 const open=displayed.filter(r=>r.repair.status==='reported').length;
 const total=displayed.reduce((sum,row)=>sum+Number(row.repair.total_cost??0),0);
 const notice=query.notice==='reported'?'Repair reported. The apartment is now under fixing.':query.notice==='fixed'?'Repair marked fixed. The previous apartment status was restored where recorded.':'';
 return <WorkspaceShell name={profile.full_name} role={profile.role} active="repairs"><div className="records-title-row"><div><span className="records-eyebrow"><i/> PROPERTY MAINTENANCE</span><h1>Repairs</h1><p>{ownerView?'Track repair work and costs for your apartments.':'Track open repairs and the recorded costs of completed work.'}</p></div>{edit&&<Link className="desk-button" href="/workspace/repairs/new"><Plus size={16}/>Report repair</Link>}</div>
 {notice&&!ownerView&&<p className="form-status" role="status">{notice}</p>}
 <section className="summary-strip collections-summary" aria-label="Matching repairs"><div><span className="metric-icon"><Clock3 size={18}/></span><span><span>Matching open repairs</span><strong>{open}</strong></span></div><div><span className="metric-icon"><ReceiptText size={18}/></span><span><span>Matching completed costs</span><strong>{money(total)}</strong></span></div></section>
 <section className="register"><header className="register-heading"><div><h2>Repair register</h2><p>{displayed.length} {displayed.length===1?'repair':'repairs'}</p></div></header>
 <form method="get" action="/workspace/repairs" className="repair-filters"><label>Find repair or apartment<input type="search" name="q" maxLength={120} defaultValue={q} placeholder="Apartment, property or repair"/></label>{ownNames&&<label>Owner<select name="owner" defaultValue={group}><option value="">All owners</option>{owners.map(o=><option key={o.owner_id} value={o.owner_id}>{o.owner_name}</option>)}</select></label>}<label>Property<select name="property" defaultValue={propertyId}><option value="">All properties</option>{properties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Status<select name="status" defaultValue={status}><option value="">All statuses</option><option value="reported">Open</option><option value="fixed">Fixed</option></select></label><button className="desk-button secondary" type="submit">Filter</button></form>
 {displayed.length?<div className="table-cover"><table className="record-table"><thead><tr><th>Apartment</th><th>Repair</th>{ownNames&&<th>Owner</th>}<th>Timing</th><th>Cost</th>{!ownerView&&<th>Receipt / action</th>}</tr></thead><tbody>{displayed.map(({repair:r,unit,property,owner})=><tr key={r.id}><td data-label="Apartment"><Link className="record-link" href={propertyLink(property.id)}>{property.name} · {unit.unit_label}</Link></td><td data-label="Repair"><b className="repair-description">{r.description}</b></td>{ownNames&&<td data-label="Owner">{owner??'—'}</td>}<td data-label="Timing"><span className={`deadline-chip ${r.status==='fixed'?'deadline-scheduled':''}`}>{r.status==='fixed'?'Fixed':'Open'}</span><small>{r.fixed_at?`Fixed ${lagosDate(r.fixed_at)}`:`Reported ${lagosDate(r.reported_at)}`}</small></td><td data-label="Cost">{r.total_cost!=null?money(Number(r.total_cost)):'—'}</td>{!ownerView&&<td data-label="Receipt / action">{r.status==='reported'&&edit?<Link className="desk-button secondary" href={`/workspace/repairs/${r.id}/finish`}>Add cost &amp; close</Link>:r.receipt_path?<Link className="record-link" prefetch={false} href={`/workspace/repairs/${r.id}/receipt`}>Download receipt</Link>:'—'}</td>}</tr>)}</tbody></table></div>:<div className="records-empty"><span><Wrench size={22}/></span><h3>No matching repairs</h3><p>Clear the filters or check back when work is reported.</p></div>}</section></WorkspaceShell>;
}
