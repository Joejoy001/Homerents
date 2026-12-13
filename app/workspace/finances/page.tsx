import { notFound } from 'next/navigation';
import Link from 'next/link';
import {money} from '@/lib/records-model';
import { ManagerFinance } from '@/components/finance-dashboards';
import { WorkspaceShell } from '@/components/workspace-shell';
import { requireWorkspace } from '@/lib/records';
import { managerBalances, type QuarterTotals } from '@/lib/business-finance';
import { quarterStart } from '@/lib/periods';
export const metadata={title:'Financial overview'};
export default async function FinancesPage({searchParams}:{searchParams:Promise<{quarter?:string|string[]}>}){
 const [ctx,{quarter}]=await Promise.all([requireWorkspace(),searchParams]);if(ctx.profile.role!=='manager')notFound();
 const current=quarterStart();const selected=typeof quarter==='string'&&/^20\d{2}-(01|04|07|10)-01$/.test(quarter)&&quarter<=current&&quarter>='2000-01-01'?quarter:current;
 const [{data,error},owners,{data:collection,error:collectionError}]=await Promise.all([ctx.client.rpc('manager_quarter_finance',{p_start:selected}).single(),managerBalances(ctx),ctx.client.rpc('manager_collection_snapshot').single<{pending_rent:number;pending_count:number;month_rent:number;month_count:number}>()]);
 if(error||!data||collectionError||!collection)throw new Error('Could not load the financial overview.');
 return <WorkspaceShell role={ctx.profile.role} name={ctx.profile.full_name} active="finances"><ManagerFinance totals={data as QuarterTotals} quarter={selected} current={current} owners={owners}/><section className="register detail-panel collection-activity"><h2>Payment activity</h2><p><strong>{money(Number(collection.month_rent))}</strong> confirmed rent this month across {collection.month_count} payments.</p><p><strong>{money(Number(collection.pending_rent))}</strong> across {collection.pending_count} recorded payments still pending confirmation, all dates. These are not included in collected rent.</p><Link className="record-link" href="/workspace/payments?view=history">View payment history</Link></section></WorkspaceShell>;
}
