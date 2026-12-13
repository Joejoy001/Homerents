import { notFound } from 'next/navigation';
import { CollectionSnapshot, type CollectionTotals } from '@/components/dashboard-views';
import { WorkspaceShell } from '@/components/workspace-shell';
import { requireWorkspace } from '@/lib/records';
export const metadata={title:'Financial overview'};
export default async function FinancesPage(){
 const ctx=await requireWorkspace();if(ctx.profile.role!=='manager')notFound();
 const {data,error}=await ctx.client.rpc('manager_collection_snapshot').single();
 if(error||!data)throw new Error('Could not load the collections overview.');
 const month=new Intl.DateTimeFormat('en-GB',{month:'short',year:'numeric',timeZone:'Africa/Lagos'}).format();
 return <WorkspaceShell role={ctx.profile.role} name={ctx.profile.full_name} active="finances"><CollectionSnapshot totals={data as CollectionTotals} month={month}/></WorkspaceShell>;
}
