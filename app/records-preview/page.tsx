import { notFound } from 'next/navigation';
import { WorkspaceShell } from '@/components/workspace-shell';
import { Portfolio, RecordsList } from '@/components/records-views';
import { sections,statuses,type Section } from '@/lib/records-model';
import fixture from '@/data/records-demo.json';
export const dynamic='force-dynamic';
export const metadata={title:'Fictional records preview'};
export default async function Preview({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(process.env.VERCEL==='1'||process.env.HOMERENTS_DEMO_PREVIEW!=='1')notFound();
 const {section,q,property,status}=await searchParams;
 const active:Section=sections.find(s=>s===section)||'properties';const query=typeof q==='string'?q.slice(0,100):'';
 return <WorkspaceShell name="Joseph (Demo)" role="manager" active={active} demo>{active==='properties'?<Portfolio records={fixture} role="manager" demo query={query} current={typeof property==='string'?property:''} filter={statuses.find(s=>s===status)||''}/>:<RecordsList section={active} records={fixture} role="manager" demo q={query}/>}</WorkspaceShell>;
}
