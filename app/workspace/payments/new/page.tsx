import Link from 'next/link';
import { notFound } from 'next/navigation';
import { randomUUID } from 'node:crypto';
import { ChevronRight } from 'lucide-react';
import { readRecords,readStayAmountsOwed,requireWorkspace } from '@/lib/records';
import { WorkspaceShell } from '@/components/workspace-shell';
import { PaymentEntry } from '@/components/payment-forms';
export const metadata={title:'Record payment'};
export const dynamic='force-dynamic';
export default async function NewPayment(){
 const current=await requireWorkspace();const {profile}=current;if(profile.role==='owner')notFound();
 const [records,balances]=await Promise.all([readRecords(current),readStayAmountsOwed(current)]);const owed=new Map(balances.map(row=>[row.stay_id,row]));const units=new Map(records.units.map(u=>[u.id,u]));const people=new Map(records.occupants.map(o=>[o.id,o.full_name]));const properties=new Map(records.properties.map(p=>[p.id,p.name]));
 const choices=records.stays.filter(s=>s.status==='active'||s.status==='upcoming').flatMap(s=>{const unit=units.get(s.unit_id);return unit?[{id:s.id,label:`${people.get(s.occupant_id)||'Occupant'} · ${properties.get(unit.property_id)||'Property'} / ${unit.unit_label}`,amount:Number(unit.amount),cycle:unit.billing_cycle,owed:Number(owed.get(s.id)?.amount_owed??0),cyclesOwed:owed.get(s.id)?.cycles_owed??0}]:[];}).sort((a,b)=>a.label.localeCompare(b.label));
 return <WorkspaceShell role={profile.role} name={profile.full_name} active="payments"><div className="breadcrumbs"><Link href="/workspace/payments">Payments</Link><ChevronRight size={14}/>Record</div><div className="records-title-row"><div><span className="records-eyebrow"><i/> RENT COLLECTION</span><h1>Record payment</h1><p>New entries stay pending until a staff member confirms the money was received.</p></div></div><section className="register editor-panel">{!choices.length&&<p className="form-alert">Add an active or upcoming stay before recording a payment.</p>}<PaymentEntry choices={choices} agent={profile.role==='agent'} request={randomUUID()}/></section></WorkspaceShell>;
}
