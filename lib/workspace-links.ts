import type {Section} from './records-model';

export const recordPath=(section:Section)=>`/workspace/${section==='occupants'?'tenants':section}`;
export const propertyLink=(id:string,demo=false)=>`${demo?'/records-preview':recordPath('properties')}?property=${encodeURIComponent(id)}#unit-register`;
export const personLink=(kind:'owners'|'occupants',id:string,demo=false)=>demo?`/records-preview?section=${kind}&id=${encodeURIComponent(id)}`:`${recordPath(kind)}?id=${encodeURIComponent(id)}`;
export const tenantStayLink=(unit:string,tenant?:string)=>`${recordPath('stays')}/edit?${new URLSearchParams({unit,...(tenant?{tenant}:{})})}`;
export const tenantCreateLink=(unit:string)=>`${recordPath('occupants')}/edit?${new URLSearchParams({unit})}`;
