import Link from 'next/link';
import {notFound} from 'next/navigation';
import {z} from 'zod';
import {ChevronRight} from 'lucide-react';
import {FinishRepairForm} from '@/components/repair-forms';
import {WorkspaceShell} from '@/components/workspace-shell';
import {requireWorkspace} from '@/lib/records';
import {canEditRepair,lagosDay} from '@/lib/repairs';
export const metadata={title:'Close repair'};
export default async function FinishRepairPage({params}:{params:Promise<{id:string}>}){
 const [ctx,{id}]=await Promise.all([requireWorkspace(),params]);if(!canEditRepair(ctx.profile.role)||!z.uuid().safeParse(id).success)notFound();
 const {data:repair,error}=await ctx.client.from('repairs').select('description,reported_at,status').eq('id',id).maybeSingle();if(error||!repair||repair.status!=='reported')notFound();
 return <WorkspaceShell name={ctx.profile.full_name} role={ctx.profile.role} active="repairs"><div className="breadcrumbs"><Link href="/workspace/repairs">Repairs</Link><ChevronRight size={14}/>Close</div><div className="records-title-row"><div><span className="records-eyebrow"><i/> PROPERTY MAINTENANCE</span><h1>Close repair</h1><p>{repair.description}</p></div></div><section className="register editor-panel"><FinishRepairForm id={id} min={lagosDay(new Date(repair.reported_at))} max={lagosDay(new Date())} acceptPhotos={!!process.env.SUPABASE_SERVICE_ROLE_KEY}/></section></WorkspaceShell>;
}
