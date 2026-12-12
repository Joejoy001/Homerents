import { notFound } from 'next/navigation';
import { WorkspaceShell } from '@/components/workspace-shell';
import { Portfolio, RecordsList } from '@/components/records-views';
import { requireWorkspace,readRecords } from '@/lib/records';
import { canRead,sections,statuses,type Section } from '@/lib/records-model';
export const metadata={title:'Records'};
export default async function RecordsPage({params,searchParams}:{params:Promise<{section:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const [{section:requested},query,ctx]=await Promise.all([params,searchParams,requireWorkspace()]);
 const section=sections.find(s=>s===requested) as Section|undefined;
 if(!section||!canRead(ctx.profile.role,section))notFound();
 const records=await readRecords(ctx);const q=typeof query.q==='string'?query.q.slice(0,100):'';
 return <WorkspaceShell role={ctx.profile.role} name={ctx.profile.full_name} active={section==='units'?'properties':section}>
 {section==='properties'?<Portfolio records={records} role={ctx.profile.role} query={q} saved={query.saved==='1'} current={typeof query.property==='string'?query.property:''} filter={statuses.find(s=>s===query.status)||''}/>:<RecordsList section={section} records={records} role={ctx.profile.role} q={q} notice={query.saved==='1'?'Record saved.':query.ended==='1'?'Stay ended.':undefined}/>}</WorkspaceShell>;
}
