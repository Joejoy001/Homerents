import {notFound} from 'next/navigation';
import {OwnerFinance} from '@/components/finance-dashboards';
import {WorkspaceShell} from '@/components/workspace-shell';
import {readRecords,requireWorkspace} from '@/lib/records';
import {ownerPropertyCollections,type OwnerSummary} from '@/lib/business-finance';
export const metadata={title:'Owner portal'};
export default async function OwnerPortal(){
 const ctx=await requireWorkspace();if(ctx.profile.role!=='owner')notFound();
 const [{data,error},records,propertyTotals]=await Promise.all([ctx.client.rpc('owner_portal_summary').single(),readRecords(ctx),ownerPropertyCollections(ctx)]);
 if(error||!data)throw new Error('Could not load the owner portal.');
 return <WorkspaceShell role="owner" name={ctx.profile.full_name} active="owner-portal"><OwnerFinance summary={data as OwnerSummary} records={records} propertyTotals={propertyTotals}/></WorkspaceShell>;
}
