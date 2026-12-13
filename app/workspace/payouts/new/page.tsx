import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireWorkspace} from '@/lib/records';
import {ownerLabels} from '@/lib/business-finance';
import {lagosClock,quarterStart} from '@/lib/periods';
import {WorkspaceShell} from '@/components/workspace-shell';
import {PayoutForm} from '@/components/business-finance-forms';
export const metadata={title:'Record payout'};
export default async function NewPayout(){
 const ctx=await requireWorkspace();if(!['manager','admin'].includes(ctx.profile.role))notFound();
 return <WorkspaceShell active="payouts" name={ctx.profile.full_name} role={ctx.profile.role}><div className="breadcrumbs"><Link href="/workspace/payouts">Payouts</Link> / Record</div><div className="records-title-row"><div><span className="records-eyebrow"><i/> MONEY OUT</span><h1>Record payout</h1><p>This records a payment that has already happened. It does not move money.</p></div></div><section className="register editor-panel"><PayoutForm owners={await ownerLabels(ctx)} now={lagosClock()} quarter={quarterStart()}/></section></WorkspaceShell>;
}
