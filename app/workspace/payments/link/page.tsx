import {randomUUID} from 'node:crypto';
import {notFound} from 'next/navigation';
import Link from 'next/link';
import {ChevronRight} from 'lucide-react';
import {readRecords,requireWorkspace} from '@/lib/records';
import {WorkspaceShell} from '@/components/workspace-shell';
import {PaystackLinkForm} from '@/components/paystack-link-form';
export const metadata={title:'Create Paystack link'};
export const dynamic='force-dynamic';
export default async function PaystackLinkPage(){
 const ctx=await requireWorkspace();const {profile}=ctx;if(!['admin','manager'].includes(profile.role))notFound();
 const records=await readRecords(ctx);
 const units=new Map(records.units.map(u=>[u.id,u])),people=new Map(records.occupants.map(o=>[o.id,o.full_name])),properties=new Map(records.properties.map(p=>[p.id,p.name]));
 const choices=records.stays.filter(stay=>stay.status==='active'||stay.status==='upcoming').flatMap(stay=>{const u=units.get(stay.unit_id);return u?[{id:stay.id,label:`${people.get(stay.occupant_id)||'Occupant'} · ${properties.get(u.property_id)||'Property'} / ${u.unit_label}`,amount:Number(u.amount),cycle:u.billing_cycle}]:[];}).sort((a,b)=>a.label.localeCompare(b.label));
 const ready=!!(process.env.N8N_HOMERENTS_LINK_URL&&process.env.N8N_HOMERENTS_LINK_TOKEN);
 return <WorkspaceShell name={profile.full_name} role={profile.role} active="payments"><div className="breadcrumbs"><Link href="/workspace/payments">Payments</Link><ChevronRight size={14}/>Paystack link</div><div className="records-title-row"><div><span className="records-eyebrow"><i/> ONLINE PAYMENTS</span><h1>Create Paystack link</h1><p>Create a checkout for this stay. The payment remains pending until Paystack verifies the charge.</p></div></div><section className="register editor-panel">{!ready?<p className="form-alert">Paystack link creation is not configured yet.</p>:!choices.length?<p className="form-alert">Add an active or upcoming stay first.</p>:<PaystackLinkForm choices={choices} request={randomUUID()}/>}</section></WorkspaceShell>;
}
