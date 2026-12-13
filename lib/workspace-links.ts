export const propertyLink=(id:string,demo=false)=>`${demo?'/records-preview':'/workspace/properties'}?property=${encodeURIComponent(id)}#unit-register`;
export const personLink=(kind:'owners'|'occupants',id:string,demo=false)=>demo?`/records-preview?section=${kind}&id=${encodeURIComponent(id)}`:`/workspace/${kind}?id=${encodeURIComponent(id)}`;

