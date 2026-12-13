import { notFound } from 'next/navigation';
import { PaymentDue } from '@/components/dashboard-views';
import { WorkspaceShell } from '@/components/workspace-shell';
import { readRecords,requireWorkspace } from '@/lib/records';
export const metadata={title:'Due for payment'};
export default async function DuePage({searchParams}:{searchParams:Promise<{deadline?:string|string[]}>}){
 const [ctx,{deadline}]=await Promise.all([requireWorkspace(),searchParams]);if(ctx.profile.role==='owner')notFound();
 return <WorkspaceShell role={ctx.profile.role} name={ctx.profile.full_name} active="due"><PaymentDue records={await readRecords(ctx)} now={Date.now()} filter={typeof deadline==='string'?deadline:undefined}/></WorkspaceShell>;
}
