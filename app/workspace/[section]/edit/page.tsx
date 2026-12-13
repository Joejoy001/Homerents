import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { z } from 'zod';
import { requireWorkspace,readRecords } from '@/lib/records';
import { canEdit,cycles,display,dwellingTypes,labels,sections,statuses,typeOptions } from '@/lib/records-model';
import { WorkspaceShell } from '@/components/workspace-shell';
import { propertyLink,recordPath,tenantCreateLink,tenantStayLink } from '@/lib/workspace-links';
import { RecordForm,type Field } from '@/components/record-forms';
function options(values:readonly string[]){return values.map(value=>({value,label:display(value)}));}
const dateTime=(value:string)=>new Date(Date.parse(value)+3600000).toISOString().slice(0,16);
export const metadata={title:'Edit records'};
export default async function Edit({params,searchParams}:{params:Promise<{section:string}>;searchParams:Promise<{id?:string;property?:string;unit?:string;tenant?:string;tenantSaved?:string}>}){
 const [{section:key},query,ctx]=await Promise.all([params,searchParams,requireWorkspace()]);
 const section=sections.find(s=>s===(key==='tenants'?'occupants':key));
 const id=query.id??'';
 if(!section||(id&&!z.uuid().safeParse(id).success)||!canEdit(ctx.profile.role,section,Boolean(id)))notFound();
 const data=await readRecords(ctx);
 if(id&&!data[section].some(row=>row.id===id))notFound();
 const ownerOptions=data.owners.map(row=>({value:row.id,label:row.name}));
 const propertyOptions=data.properties.map(row=>({value:row.id,label:row.name}));
 const occupantOptions=data.occupants.map(row=>({value:row.id,label:row.full_name}));
 const units=data.units.map(row=>({value:row.id,label:`${data.properties.find(p=>p.id===row.property_id)?.name??'Unit'} · ${row.unit_label}`}));
 const linkingUnit=(section==='stays'||(section==='occupants'&&!id))&&query.unit?data.units.find(unit=>unit.id===query.unit):undefined;
 const linkingProperty=linkingUnit&&data.properties.find(property=>property.id===linkingUnit.property_id);
 if(query.unit&&(section==='stays'||(section==='occupants'&&!id))&&(!linkingUnit||!linkingProperty))notFound();
 const tenantSelected=section==='stays'&&!id&&query.tenant?data.occupants.find(tenant=>tenant.id===query.tenant):undefined;
 if(section==='stays'&&!id&&query.tenant&&!tenantSelected)notFound();
 const fromProperty=!!linkingProperty&&!!linkingUnit;
 let fields:Field[]=[];let activeStay=false;let note='';
 if(section==='owners'){
  const row=data.owners.find(x=>x.id===id);
  fields=[{name:'name',label:'Owner name',value:row?.name,maxLength:140},{name:'email',label:'Email',type:'email',value:row?.email,maxLength:254},{name:'phone',label:'Phone',type:'tel',required:false,value:row?.phone??'',maxLength:25},{name:'commission_rate',label:'Commission (%)',type:'number',min:'0',max:'100',step:'0.0001',value:row?String(Number((row.commission_rate*100).toFixed(4))):'9',hint:'Default: 9% of gross rent collected.'},{name:'statement_frequency',label:'Statement frequency',options:options(['quarterly','monthly']),value:row?.statement_frequency??'quarterly'}];
 }
 if(section==='properties'){
  const row=data.properties.find(x=>x.id===id);
  fields=[...(!row?[{name:'owner_id',label:'Owner',options:ownerOptions}]:[]),{name:'name',label:'Property name',value:row?.name,maxLength:140},{name:'address',label:'Location / street address',value:row?.address,maxLength:250}];
  note=row?'This property stays linked to its original owner.':!ownerOptions.length?'Add an owner before creating a property.':'';
 }
 if(section==='units'){
  const row=data.units.find(x=>x.id===id);const agent=ctx.profile.role==='agent';
  fields=[...(!row?[{name:'property_id',label:'Property',options:propertyOptions,value:query.property}]:[]),...(!agent?[{name:'unit_label',label:'Unit label',value:row?.unit_label,maxLength:60},{name:'unit_type',label:'Rental type',options:options(typeOptions),value:row?.unit_type??'regular'},{name:'dwelling_type',label:'Apartment type',options:options(dwellingTypes),value:row?.dwelling_type??'',required:false},{name:'bedrooms',label:'Bedrooms',type:'number',min:'0',max:'30',step:'1',value:row?.bedrooms==null?'':String(row.bedrooms),required:false,hint:'Enter 0 for a studio layout.'},{name:'billing_cycle',label:'Billing cycle',options:options(cycles),value:row?.billing_cycle??'monthly'},{name:'amount',label:'Rent per cycle (₦)',type:'number',min:'0.01',max:'999999999999.99',step:'0.01',value:row?String(row.amount):undefined}]:[]),{name:'status',label:'Status',options:options(statuses),value:row?.status??'available'},{name:'available_from',label:'Available from',required:false,type:'date',value:row?.available_from??'',hint:'Optional. Dates are in Africa/Lagos.'}];
  note=agent?'Agents can change only status and availability.':!propertyOptions.length?'Add a property before creating a unit.':'';
 }
 if(section==='occupants'){
  const row=data.occupants.find(x=>x.id===id);
  if(fromProperty)note='Save this tenant’s contact details first. You’ll return to the stay with this tenant selected.';
  fields=[{name:'full_name',label:'Full name',value:row?.full_name,maxLength:140},{name:'email',label:'Email',type:'email',value:row?.email,maxLength:254},{name:'phone',label:'Phone',type:'tel',value:row?.phone,maxLength:25}];
 }
 if(section==='stays'){
  const row=data.stays.find(x=>x.id===id);if(row?.status==='ended'||(row&&linkingUnit&&row.unit_id!==linkingUnit.id))notFound();activeStay=row?.status==='active';
  fields=[...(!row?[{name:'unit_id',label:'Unit',options:linkingUnit?units.filter(u=>u.value===linkingUnit.id):units,value:linkingUnit?.id}]:[]),{name:'occupant_id',label:'Tenant',options:occupantOptions,value:row?.occupant_id??tenantSelected?.id},{name:'status',label:'Stay status',options:options(['upcoming','active']),value:row?.status??(linkingUnit&&!data.stays.some(stay=>stay.unit_id===linkingUnit.id&&stay.status==='active')?'active':'upcoming')},{name:'start_at',label:'Start time (WAT)',type:'datetime-local',value:row?dateTime(row.start_at):undefined},{name:'expires_at',label:'Expiry day',type:'date',value:row?dateTime(row.expires_at).slice(0,10):undefined,hint:'The deadline is always 12:00 noon Africa/Lagos on this day.'}];
  if(fromProperty)note=`${linkingProperty.name} · ${linkingUnit.unit_label}. An active stay shows the tenant on the unit; an upcoming stay is recorded for later.`;
  else if(!units.length||!occupantOptions.length)note='Add a unit and a tenant before creating a stay.';
  else if(!row)note='Choose a property’s unit and a tenant to link them through a stay.';
 }
 const indexLabel=section==='occupants'?'Tenants':display(section);
 const title=section==='stays'&&fromProperty?(id?'Manage stay':'Assign tenant'):`${id?'Edit':'Add'} ${labels[section].toLowerCase()}`;
 const back=fromProperty?(section==='occupants'?tenantStayLink(linkingUnit.id):propertyLink(linkingProperty.id)):recordPath(section);
 const active=fromProperty?'properties':section==='units'?'properties':section;
 return <WorkspaceShell role={ctx.profile.role} name={ctx.profile.full_name} active={active}>
  <div className="breadcrumbs"><Link href={back}>{fromProperty?(section==='occupants'?'Assign tenant':'Properties'):indexLabel}</Link><ChevronRight size={14}/>{title}</div>
  <div className="records-title-row"><div><span className="records-eyebrow"><i/> WORKSPACE RECORDS</span><h1>{title}</h1><p>{note||'Enter the record details below. Fields marked * are required.'}</p></div>{section==='stays'&&fromProperty&&!id&&<Link className="desk-button secondary" href={tenantCreateLink(linkingUnit.id)}>Add a new tenant</Link>}</div>
  {section==='stays'&&query.tenantSaved==='1'&&tenantSelected&&<p className="form-status" role="status">Tenant saved. Complete and save the stay to link them to the unit.</p>}
  <section className="register editor-panel"><RecordForm fields={fields} section={section} id={id} canEnd={activeStay} returnUnit={linkingUnit?.id} cancelHref={back} submitLabel={section==='stays'?'Save stay':section==='occupants'?'Save tenant':undefined}/></section>
 </WorkspaceShell>;
}
