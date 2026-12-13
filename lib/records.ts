import 'server-only';
import { redirect } from 'next/navigation';
import { getSupabase } from './supabase';
import { fields, canRead, type Records, type Role, type Section } from './records-model';
export async function readProfile() {
 const client=await getSupabase();
 if(!client)return null;
 const {data:{user}}=await client.auth.getUser();
 if(!user)return null;
 const {data,error}=await client.from('profiles').select('id,role,full_name').eq('id',user.id).maybeSingle();
 if(error||!data)return null;
 return {client, profile:data as {id:string;role:Role;full_name:string}};
}
export async function requireWorkspace(){const current=await readProfile();if(!current)redirect('/');return current;}
export async function fetchPages<T>(read:(from:number,to:number)=>PromiseLike<{data:unknown[]|null;error:unknown}>):Promise<T[]> {
 const collected:T[]=[]; const batch=400;
 for(let offset=0;;offset+=batch){
  const {data,error}=await read(offset,offset+batch-1);
  if(error || !data)throw new Error('Could not load workspace records.');
  collected.push(...data as T[]); if(data.length<batch)return collected;
 }
}
export async function readRecords({client,profile}:Awaited<ReturnType<typeof requireWorkspace>>):Promise<Records>{
 function list<K extends Section>(table:K):Promise<Records[K]> {
  if(!canRead(profile.role,table))return Promise.resolve([] as unknown as Records[K]);
  return fetchPages<Records[K][number]>((from,to)=>client.from(table).select(fields[table]).order('id').range(from,to)) as Promise<Records[K]>;
 }
 const [owners,properties,units,occupants,stays,safeNames]=await Promise.all([list('owners'),list('properties'),list('units'),list('occupants'),list('stays'),profile.role==='owner'?fetchPages<{unit_id:string;tenant_name:string}>((from,to)=>client.rpc('owner_tenant_names').order('unit_id').range(from,to)):Promise.resolve([])]);
 return {owners,properties,units,occupants,stays,tenantNames:Object.fromEntries(safeNames.map(name=>[name.unit_id,name.tenant_name]))};
}

export function readStayAmountsOwed({client}:Awaited<ReturnType<typeof requireWorkspace>>){
 return fetchPages<{stay_id:string;cycles_owed:number;amount_owed:number}>((from,to)=>client.rpc('staff_stay_amounts_owed').order('stay_id').range(from,to));
}
