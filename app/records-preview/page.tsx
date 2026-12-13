import { notFound } from 'next/navigation';
import { CollectionSnapshot, PaymentDue, PersonDetails, demoClock } from '@/components/dashboard-views';
import { WorkspaceShell } from '@/components/workspace-shell';
import { Portfolio, RecordsList } from '@/components/records-views';
import { sections,statuses,type Section } from '@/lib/records-model';
import fixture from '@/data/records-demo.json';
export const dynamic='force-dynamic';
export const metadata={title:'Fictional records preview'};
export default async function Preview({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(process.env.VERCEL==='1'||process.env.HOMERENTS_DEMO_PREVIEW!=='1')notFound();
 const {section,q,property,status,id,deadline}=await searchParams;
 const active:Section|'due'|'finances'=section==='due'||section==='finances'?section:sections.find(s=>s===section)||'properties';const query=typeof q==='string'?q.slice(0,100):'';
 if((active==='owners'||active==='occupants')&&typeof id==='string'&&!fixture[active].some(row=>row.id===id))notFound();
 return <WorkspaceShell name="Joseph (Demo)" role="manager" active={active} demo>{active==='due'?<PaymentDue records={fixture} now={demoClock} filter={typeof deadline==='string'?deadline:undefined} demo/>:active==='finances'?<CollectionSnapshot totals={{month_rent:1288000,month_count:6,pending_rent:320000,pending_count:1}} month="Dec 2026" demo/>:(active==='owners'||active==='occupants')&&typeof id==='string'?<PersonDetails kind={active} id={id} records={fixture} demo/>:active==='properties'?<Portfolio now={demoClock} records={fixture} role="manager" demo query={query} current={typeof property==='string'?property:''} filter={statuses.find(s=>s===status)||''}/>:<RecordsList section={active} records={fixture} role="manager" demo q={query}/>}</WorkspaceShell>;
}
