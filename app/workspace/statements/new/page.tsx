import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireWorkspace} from '@/lib/records';
import {ownerLabels} from '@/lib/business-finance';
import {quarterStart,shiftQuarter} from '@/lib/periods';
import {WorkspaceShell} from '@/components/workspace-shell';
import {StatementForm} from '@/components/business-finance-forms';
export const metadata={title:'Generate owner statement'};
export default async function NewStatement(){
 const ctx=await requireWorkspace();if(ctx.profile.role!=='manager')notFound();
 return <WorkspaceShell active="statements" name={ctx.profile.full_name} role={ctx.profile.role}><div className="breadcrumbs"><Link href="/workspace/statements">Statements</Link> / Generate</div><div className="records-title-row"><div><span className="records-eyebrow"><i/> OWNER REPORTING</span><h1>Generate statement</h1><p>The figures and commission rate are saved for this completed period. The PDF and email are queued for n8n.</p></div></div><section className="register editor-panel"><StatementForm owners={await ownerLabels(ctx)} start={shiftQuarter(quarterStart(),-1)}/></section></WorkspaceShell>;
}
