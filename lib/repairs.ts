import 'server-only';
import {fetchPages,requireWorkspace} from './records';
export type Repair={id:string;unit_id:string;description:string;status:'reported'|'fixed';reported_at:string;fixed_at:string|null;total_cost:number|string|null;receipt_path?:string|null};
export type RepairUnit={id:string;unit_label:string;property_id:string;status:string};
export type RepairProperty={id:string;name:string;address:string;owner_id:string};
export const canEditRepair=(role:string)=>role==='manager'||role==='agent';
export const lagosDay=(date:Date)=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Africa/Lagos'}).format(date);
export async function repairWorkspace({client,profile}:Awaited<ReturnType<typeof requireWorkspace>>){
 const owner=profile.role==='owner';
 const [repairs,units,properties,owners]=await Promise.all([
  fetchPages<Repair>((from,to)=>owner?client.rpc('owner_repairs').order('id').range(from,to):client.from('repairs').select('id,unit_id,description,status,reported_at,fixed_at,total_cost,receipt_path').order('id').range(from,to)),
  fetchPages<RepairUnit>((from,to)=>client.from('units').select('id,unit_label,property_id,status').order('id').range(from,to)),
  fetchPages<RepairProperty>((from,to)=>client.from('properties').select('id,name,address,owner_id').order('id').range(from,to)),
  profile.role==='manager'||profile.role==='admin'?fetchPages<{owner_id:string;owner_name:string}>((from,to)=>client.rpc('repair_owner_labels').order('owner_id').range(from,to)):Promise.resolve([]),
 ]);
 return {repairs,units,properties,owners};
}
