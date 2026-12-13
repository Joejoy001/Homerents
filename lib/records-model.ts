export type Role='manager'|'admin'|'agent'|'owner';
export type Section='properties'|'owners'|'occupants'|'stays'|'units';
export type Owner={id:string;name:string;email:string;phone:string|null;commission_rate:number;statement_frequency:string};
export type Property={id:string;owner_id:string;name:string;address:string};
export type Unit={id:string;property_id:string;unit_label:string;unit_type:string;billing_cycle:string;amount:number;status:string;available_from:string|null;bedrooms:number|null;dwelling_type:string|null};
export type Occupant={id:string;full_name:string;email:string;phone:string};
export type Stay={id:string;unit_id:string;occupant_id:string;status:string;start_at:string;expires_at:string;ended_at:string|null};
export type Records={owners:Owner[];properties:Property[];units:Unit[];occupants:Occupant[];stays:Stay[];tenantNames?:Record<string,string>};
export const sections=['properties','owners','occupants','stays','units'] as const;
export const labels: Record<Section,string>={properties:'Property',owners:'Owner',occupants:'Occupant',stays:'Stay',units:'Unit'};
export const fields:Record<Section,string>={properties:'id,owner_id,name,address',owners:'id,name,email,phone,commission_rate,statement_frequency',units:'id,property_id,unit_label,unit_type,billing_cycle,amount,status,available_from,bedrooms,dwelling_type',occupants:'id,full_name,email,phone',stays:'id,unit_id,occupant_id,status,start_at,expires_at,ended_at'};
export const statuses=['available','rented','under_renovation','under_fixing'] as const;
export const cycles=['daily','weekly','monthly','yearly'] as const;
export const typeOptions=['regular','shortlet'] as const;
export const money=(n:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2,minimumFractionDigits:0}).format(n);
export const display=(value:string)=>value.replaceAll('_',' ').replace(/^./,letter=>letter.toUpperCase());
export const lagosDate=(value:string)=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'Africa/Lagos'}).format(new Date(value));
export function canRead(role:Role,section:Section){return section==='properties'||section==='units'||(section==='owners'?role==='manager':role!=='owner');}
export function canEdit(role:Role,section:Section,existing=false){return role==='manager'||((role==='admin'||role==='agent')&&(section==='stays'||section==='occupants'))||(role==='agent'&&section==='units'&&existing);}

export const dwellingTypes=['flat','studio','duplex','bungalow','house','room','other'] as const;
export const unitSpec=(unit:Unit)=>[unit.dwelling_type?display(unit.dwelling_type):null,unit.bedrooms==null?null:unit.bedrooms===0?'Studio layout':`${unit.bedrooms} ${unit.bedrooms===1?'bedroom':'bedrooms'}`].filter(Boolean).join(' · ');
export const dueWindowMs=7*24*60*60*1000;
export function activeDeadlines(stays:Stay[],now:number){
 return stays.flatMap(stay=>{
  const deadline=Date.parse(stay.expires_at),started=Date.parse(stay.start_at);
  return stay.status==='active'&&started<=now&&Number.isFinite(deadline)?[{stay,deadline}]:[];
 });
}
function countdown(ms:number){
 const total=Math.floor(ms/60000),days=Math.floor(total/1440),hours=Math.floor(total%1440/60),minutes=total%60;
 const part=(n:number,unit:string)=>`${n} ${unit}${n===1?'':'s'}`;
 if(days)return [part(days,'day'),hours?part(hours,'hr'):null].filter(Boolean).join(' ');
 if(hours)return [part(hours,'hr'),minutes?part(minutes,'min'):null].filter(Boolean).join(' ');
 return total?part(total,'min'):'less than 1 min';
}
export function deadlineStatus(deadline:number,now:number){
 const ms=deadline-now;
 if(ms<0)return {kind:'expired',label:'Expired',relative:`${countdown(-ms)} overdue`} as const;
 if(ms===0)return {kind:'now',label:'Due now',relative:'Deadline reached'} as const;
 return {kind:ms<=dueWindowMs?'soon':'scheduled',label:ms<=dueWindowMs?'Due soon':'Scheduled',relative:`In ${countdown(ms)}`} as const;
}
export function dueRows(records:Records,now:number){
 const units=new Map(records.units.map(unit=>[unit.id,unit]));
 const properties=new Map(records.properties.map(property=>[property.id,property]));
 const occupants=new Map(records.occupants.map(occupant=>[occupant.id,occupant]));
 return activeDeadlines(records.stays,now).flatMap(({stay,deadline})=>{
  const unit=units.get(stay.unit_id),property=unit&&properties.get(unit.property_id);
  if(deadline>now+dueWindowMs||!unit||!property)return [];
  return [{stay,unit,property,occupant:occupants.get(stay.occupant_id),deadline,overdue:deadline<=now}];
 }).sort((a,b)=>a.deadline-b.deadline||a.stay.id.localeCompare(b.stay.id));
}
