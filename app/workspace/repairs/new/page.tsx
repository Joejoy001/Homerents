import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { ReportRepairForm } from '@/components/repair-forms';
import { WorkspaceShell } from '@/components/workspace-shell';
import { requireWorkspace } from '@/lib/records';
import { canEditRepair,repairWorkspace } from '@/lib/repairs';
export const metadata={title:'Report repair'};
export default async function NewRepairPage({searchParams}:{searchParams:Promise<{unit?:string|string[]}>}){
 const [ctx,q]=await Promise.all([requireWorkspace(),searchParams]);if(!canEditRepair(ctx.profile.role))notFound();
 const {units,properties,repairs}=await repairWorkspace(ctx);
 const open=new Set(repairs.filter(r=>r.status==='reported').map(r=>r.unit_id)),names=new Map(properties.map(p=>[p.id,p.name]));
 const choices=units.filter(unit=>unit.status!=='under_fixing'&&!open.has(unit.id)).map(unit=>({id:unit.id,label:`${names.get(unit.property_id)??'Property'} · ${unit.unit_label}`})).sort((a,b)=>a.label.localeCompare(b.label));
 const selected=choices.find(u=>u.id===q.unit)?.id??'';
 return <WorkspaceShell name={ctx.profile.full_name} role={ctx.profile.role} active="repairs"><div className="breadcrumbs"><Link href="/workspace/repairs">Repairs</Link><ChevronRight size={14}/>Report</div><div className="records-title-row"><div><span className="records-eyebrow"><i/> PROPERTY MAINTENANCE</span><h1>Report repair</h1><p>The apartment will be marked under fixing. Its current status will be saved so it can be restored later.</p></div></div><section className="register editor-panel">{!choices.length&&<p className="form-alert">No apartments without an open repair are available to select.</p>}<ReportRepairForm units={choices} selected={selected}/></section></WorkspaceShell>;
}
