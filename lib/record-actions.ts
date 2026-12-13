'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { readProfile } from './records';
import { canEdit, cycles, dwellingTypes, sections, statuses, typeOptions } from './records-model';
import { propertyLink,recordPath,tenantStayLink } from './workspace-links';
import { parseUnitImport } from './csv-import.mjs';
export type FormState={error?:string;success?:string};
const text=(max:number)=>z.string().trim().min(1).max(max).refine(v=>!/[\u0000-\u001f\u007f]/u.test(v));
const email=z.email().max(254);
const phone=z.string().trim().regex(/^\+?[0-9 ()-]{6,25}$/);
const amount=z.string().regex(/^\d{1,12}(\.\d{1,2})?$/).refine(v=>Number(v)>0);
const rate=z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).refine(n=>Number(n)<=100).transform(n=>(Number(n)/100).toFixed(6));
const available=z.object({status:z.enum(statuses),available_from:z.iso.date().or(z.literal('')).transform(v=>v||null)});
const schemas={
 owners:z.object({name:text(140),email,phone:phone.or(z.literal('')).transform(v=>v||null),commission_rate:rate,statement_frequency:z.enum(['quarterly','monthly'])}),
 properties:z.object({name:text(140),address:text(250),owner_id:z.uuid().optional()}),
 units:available.extend({unit_label:text(60),unit_type:z.enum(typeOptions),billing_cycle:z.enum(cycles),amount,bedrooms:z.string().regex(/^(0|[1-9]|[12][0-9]|30)$/).or(z.literal('')).transform(v=>v===''?null:Number(v)),dwelling_type:z.enum(dwellingTypes).or(z.literal('')).transform(v=>v||null),property_id:z.uuid().optional()}),
 occupants:z.object({full_name:text(140),email,phone}),
 stays:z.object({unit_id:z.uuid().optional(),occupant_id:z.uuid(),status:z.enum(['upcoming','active']),start_at:z.string().regex(/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}$/).refine(v=>z.iso.date().safeParse(v.slice(0,10)).success&&z.iso.time().safeParse(v.slice(11)).success),expires_at:z.iso.date()})
};
function message(code:string|undefined){
 if(code==='23505')return 'A record with this name or label already exists, or this unit already has an active stay.';
 if(code==='23503')return 'A linked record does not exist. Refresh the form and try again.';
 if(code==='23514')return 'The entry conflicts with a database rule. Check the dates and record details.';
 if(code==='42501')return 'You don’t have permission to make this change.';
 return 'The change could not be saved. Try again.';
}
export async function saveRecord(_:FormState,form:FormData):Promise<FormState> {
 const context=await readProfile();
 if(!context)return {error:'Sign in to save records.'};
 const {client,profile}=context;
 const mode=z.object({section:z.enum(sections),id:z.uuid().or(z.literal(''))}).safeParse(Object.fromEntries(form));
 if(!mode.success)return {error:'Invalid record.'};
 const {section,id}=mode.data;
 if(!canEdit(profile.role,section,!!id))return {error:'You don’t have permission to edit this record.'};
 const values=Object.fromEntries(form);
 const parsed=(profile.role==='agent'&&section==='units'?available:schemas[section]).safeParse(values);
 if(!parsed.success)return {error:`Check the ${String(parsed.error.issues[0]?.path[0]??'record').replace('occupant_id','tenant').replaceAll('_',' ')} field and try again.`};
 const payload:Record<string,unknown>={...parsed.data};
 const unitContext=z.uuid().safeParse(values.returnUnit);
 const contextual=unitContext.success&&(section==='stays'||(section==='occupants'&&!id));
 if(contextual&&section==='stays'&&!id&&payload.unit_id!==unitContext.data)return{error:'The unit has changed. Open Assign tenant again from Properties.'};
 const parent=section==='properties'?'owner_id':section==='units'?'property_id':section==='stays'?'unit_id':null;
 if(parent){if(id)delete payload[parent];else if(!payload[parent])return {error:'Select the linked record.'};}
 if(section==='stays'){
  const start=Date.parse(`${payload.start_at}:00+01:00`), end=Date.parse(`${payload.expires_at}T12:00:00+01:00`);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return {error:'Expiry at noon Lagos time must fall after the start.'};
  payload.start_at=new Date(start).toISOString();payload.expires_at=new Date(end).toISOString();
 }
 const op=id?client.from(section).update(payload).eq('id',id):client.from(section).insert(payload);
 const {data,error}=await op.select(section==='stays'?'id,unit_id':'id').maybeSingle<{id:string;unit_id?:string}>();
 if(error||!data)return {error:message(error?.code)};
 revalidatePath('/workspace','layout');
 if(contextual&&section==='occupants'){
  redirect(`${tenantStayLink(unitContext.data,data.id)}&tenantSaved=1`);
 }
 if(contextual&&section==='stays'&&data.unit_id===unitContext.data){
  const unit=await client.from('units').select('property_id').eq('id',data.unit_id).maybeSingle();
  if(unit.data?.property_id)redirect(`${recordPath('properties')}?${new URLSearchParams({property:unit.data.property_id,linked:'1'})}#unit-register`);
 }
 if(section==='units'&&!id&&typeof payload.property_id==='string')redirect(propertyLink(payload.property_id));
 redirect(`${recordPath(section)}?saved=1`);
}
export async function endStay(_:FormState,form:FormData):Promise<FormState> {
 const current=await readProfile();const id=z.uuid().safeParse(form.get('id'));
 if(!current||current.profile.role==='owner'||!id.success)return{error:'You don’t have permission to end this stay.'};
 const {data,error}=await current.client.rpc('end_active_stay',{stay_uuid:id.data});
 if(error||!data)return {error:error?.code==='23514'?'This stay cannot end before it starts.':'Only an active stay can be ended.'};
 revalidatePath('/workspace','layout');redirect('/workspace/stays?ended=1');
}
export async function importUnits(_:FormState,form:FormData):Promise<FormState>{
 const current=await readProfile();if(current?.profile.role!=='manager')return {error:'Only a manager can import properties and units.'};
 const file=form.get('csv');if(!(file instanceof File)||!file.size||file.size>250_000)return {error:'Choose a CSV file smaller than 250 KB.'};
 let rows;try{rows=parseUnitImport(await file.text());}catch(error){return {error:error instanceof Error?error.message:'Could not read the CSV.'};}
 const {data,error}=await current.client.rpc('import_property_units',{input_rows:rows});
 if(error){
  if(error.code==='23505')return {error:'A unit or property conflicts with an existing record. No rows were imported.'};
  if(error.code==='23503')return {error:'An owner ID was not found. No rows were imported.'};
  if(error.code==='23514')return {error:'Check property addresses and required fields. No rows were imported.'};
  return {error:'Import failed. No rows were imported.'};
 }
 revalidatePath('/workspace','layout');return {success:`Imported ${data} ${data===1?'unit':'units'}.`};
}
