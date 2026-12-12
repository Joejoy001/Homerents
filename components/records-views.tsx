import Image from 'next/image';
import Link from 'next/link';
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Building2, CalendarDays, ChevronRight, DoorOpen, House, MapPin, Pencil, Plus, Search, UsersRound } from 'lucide-react';
import { display,lagosDate,money,canEdit,statuses,type Records,type Role,type Section } from '@/lib/records-model';
const images=['/ibadan-residence.jpg','/saville-residence.jpg','/cedar-residence.jpg'];
const includes=(text:string,query:string)=>text.toLowerCase().includes(query.trim().toLowerCase());
const qp=(base:string,values:Record<string,string>)=>`${base}?${new URLSearchParams(Object.entries(values).filter(([,value])=>value)).toString()}`;
export function Status({status}:{status:string}){return <span className={`status-label status-${status}`}><i/>{display(status)}</span>;}
function Empty({title='Nothing here yet',body='New records will appear here.'}:{title?:string;body?:string}){return <div className="records-empty"><span><House size={22}/></span><h3>{title}</h3><p>{body}</p></div>;}
export function Portfolio({records,role,demo=false,query='',current='',filter='',saved=false}:{records:Records;role:Role;demo?:boolean;query?:string;current?:string;filter?:string;saved?:boolean}){
 const base=demo?'/records-preview':'/workspace/properties';const defaults=demo?{section:'properties'}:{section:''};
 const occupants=new Map(records.occupants.map(item=>[item.id,item.full_name]));
 const tenants=new Map(records.stays.filter(stay=>stay.status==='active').map(stay=>[stay.unit_id,occupants.get(stay.occupant_id)??'']));
 const tenant=(id:string)=>records.tenantNames?.[id]||tenants.get(id)||'';
 const unitMatches=records.units.filter(unit=>includes(`${unit.unit_label} ${tenant(unit.id)}`,query));
 const properties=records.properties.filter(property=>includes(`${property.name} ${property.address}`,query)||unitMatches.some(unit=>unit.property_id===property.id));
 const property=properties.find(item=>item.id===current)||properties[0];
 const propertyUnits=records.units.filter(unit=>unit.property_id===property?.id);
 const visible=propertyUnits.filter(unit=>(!filter||unit.status===filter)&&(!query||includes(`${property?.name} ${property?.address}`,query)||unitMatches.some(item=>item.id===unit.id)));
 const rented=records.units.filter(u=>u.status==='rented').length;
 const coverage=records.units.length?Math.round(rented/records.units.length*100):0;
 return <>
 <div className="records-title-row"><div><span className="records-eyebrow"><i/> PORTFOLIO REGISTER</span><h1>My properties</h1><p>Browse properties, unit availability and current occupants.</p></div><div className="records-actions">
 {role==='manager'&&!demo&&<><Link className="desk-button secondary" href="/workspace/import"><ArrowDownToLine size={16}/>Import CSV</Link><Link className="desk-button" href="/workspace/properties/edit"><Plus size={16}/>Add property</Link></>}
 {demo&&<a className="desk-button secondary" href="#unit-register"><DoorOpen size={16}/>Unit register<ArrowRight size={14}/></a>}
 </div></div>
 {saved&&<p role="status" className="form-status">Property saved.</p>}
 <section className="summary-strip" aria-label="Portfolio totals">
  <div><span className="metric-icon"><Building2 size={18}/></span><span><span>Properties</span><strong>{records.properties.length}</strong></span></div>
  <div><span className="metric-icon"><DoorOpen size={18}/></span><span><span>Total units</span><strong>{records.units.length}</strong></span></div>
  <div><span className="metric-icon"><House size={18}/></span><span><span>Available units</span><strong>{records.units.filter(u=>u.status==='available').length}</strong></span></div>
  <div><span className="metric-icon"><UsersRound size={18}/></span><span><span>Occupancy</span><strong>{coverage}%</strong></span></div>
 </section>
 <section aria-label="Property collection" className="collection">
 <div className="collection-heading"><div><h2>Property collection</h2><span>{properties.length} {properties.length===1?'property':'properties'}{query?' found':''}</span></div><form className="desk-search" action={base} method="get"><Search size={16}/>{demo&&<input type="hidden" name="section" value="properties"/>}<input type="search" name="q" aria-label="Search property, unit or occupant" placeholder="Search properties or tenants…" defaultValue={query} maxLength={100}/><button type="submit">Search</button></form></div>
 {properties.length?<div className="collection-grid">{properties.map(item=>{
    const children=records.units.filter(unit=>unit.property_id===item.id); const active=property?.id===item.id;
    return <Link href={qp(base,{...defaults,property:item.id,q:query})} aria-current={active?'true':undefined} className="property-tile" key={item.id}>
      <div className="tile-picture"><Image src={images[records.properties.findIndex(p=>p.id===item.id)%images.length]} alt="" fill unoptimized sizes="(max-width: 700px) 100vw, 32vw" className="object-cover"/><span className="illustrative">{demo?'Demo property':'Illustration'}</span><span className="tile-arrow"><ArrowUpRight size={15}/></span></div>
      <div className="tile-details"><strong>{item.name}</strong><small><MapPin size={13}/>{item.address}</small><div><span><b>{children.length}</b> units</span><span><b>{children.filter(unit=>unit.status==='available').length}</b> available</span>{active&&<span className="selected-chip"><i/> Selected</span>}</div></div>
    </Link>;
 })}</div>:<Empty title={query?'No matching properties':'No properties yet'} body={query?'Try a different property, unit label or tenant name.':'Once a property is added, you’ll see its units and availability here.'}/>}
 </section>
 {property&&<section className="register" id="unit-register"><header className="register-heading"><div><span className="records-eyebrow">UNIT REGISTER</span><h2>{property.name}</h2><p>{visible.length} of {propertyUnits.length} units · {property.address}</p></div><div className="records-actions">{!demo&&canEdit(role,'properties',true)&&<Link className="desk-button secondary" href={qp('/workspace/properties/edit',{id:property.id})}><Pencil size={15}/>Edit property</Link>}{!demo&&canEdit(role,'units')&&<Link className="desk-button" href={qp('/workspace/units/edit',{property:property.id})}><Plus size={15}/>Add unit</Link>}</div></header>
 <nav className="register-filters" aria-label="Unit status filters">{['',...statuses].map(status=><Link className={filter===status?'chosen':''} key={status} href={qp(base,{...defaults,property:property.id,q:query,status})+'#unit-register'}>{status?display(status):'All units'}</Link>)}</nav>
 {visible.length?<div className="table-cover"><table className="record-table"><thead><tr><th>Unit</th><th>Occupant</th><th>Billing cycle</th><th>Rent per cycle</th><th>Status</th>{!demo&&canEdit(role,'units',true)&&<th><span className="sr-only">Actions</span></th>}</tr></thead><tbody>{visible.map(unit=><tr key={unit.id}>
 <td data-label="Unit"><b>{unit.unit_label}</b><small>{display(unit.unit_type)}</small></td><td data-label="Occupant">{tenant(unit.id)||'—'}</td><td data-label="Billing cycle">{display(unit.billing_cycle)}</td><td data-label="Rent per cycle" className="amount-cell">{money(unit.amount)}</td><td data-label="Status"><Status status={unit.status}/>{unit.available_from&&<small>From {lagosDate(unit.available_from)}</small>}</td>
 {!demo&&canEdit(role,'units',true)&&<td data-label="Actions"><Link className="table-action" href={qp('/workspace/units/edit',{id:unit.id})} aria-label={`Edit unit ${unit.unit_label}`}><Pencil size={14}/><span>Edit</span></Link></td>}</tr>)}</tbody></table></div>:<Empty title="No units match" body="Change the status filter or add a unit to this property."/>}
 </section>}
 </>;
}
const listMeta={owners:{title:'Owners',desc:'Manage owner contacts, commission rates and statement preferences.',singular:'owner'},occupants:{title:'Occupants',desc:'Manage tenant and guest contact details.',singular:'occupant'},stays:{title:'Stays',desc:'Manage upcoming, active and ended stays. Deadlines are noon in Lagos.',singular:'stay'},units:{title:'Units',desc:'Browse unit labels, rent rates and current availability.',singular:'unit'}};
export function RecordsList({section,records,role,demo=false,q='',notice}:{section:Exclude<Section,'properties'>;records:Records;role:Role;demo?:boolean;q?:string;notice?:string}){
 const info=listMeta[section];const base=demo?'/records-preview':`/workspace/${section}`;
 const unitNames=new Map(records.units.map(u=>[u.id,u.unit_label]));const guestNames=new Map(records.occupants.map(o=>[o.id,o.full_name]));const propertyNames=new Map(records.properties.map(p=>[p.id,p.name]));
 let headers:string[]=[];let rows:{id:string;cells:React.ReactNode[];text:string;editable?:boolean}[]=[];
 if(section==='owners'){headers=['Owner','Email','Commission','Statements','Owner ID'];rows=records.owners.map(o=>({id:o.id,text:`${o.name} ${o.email}`,cells:[<b key="name">{o.name}</b>,o.email,`${Number((o.commission_rate*100).toFixed(4))}%`,display(o.statement_frequency),<code key="id" className="owner-id" title={o.id}>{o.id}</code>]}));}
 if(section==='occupants'){headers=['Occupant','Email','Phone'];rows=records.occupants.map(o=>({id:o.id,text:`${o.full_name} ${o.email} ${o.phone}`,cells:[<b key="name">{o.full_name}</b>,o.email,o.phone]}));}
 if(section==='stays'){headers=['Occupant','Unit','Start date','Expiry date','Status'];rows=records.stays.map(s=>({id:s.id,editable:s.status!=='ended',text:`${guestNames.get(s.occupant_id)} ${unitNames.get(s.unit_id)} ${s.status}`,cells:[<b key="name">{guestNames.get(s.occupant_id)??'—'}</b>,unitNames.get(s.unit_id)??'—',lagosDate(s.start_at),`${lagosDate(s.expires_at)} · 12:00`,<Status key="status" status={s.status}/>]}));}
 if(section==='units'){headers=['Unit','Property','Cycle','Rent','Status'];rows=records.units.map(u=>({id:u.id,text:`${u.unit_label} ${propertyNames.get(u.property_id)} ${u.status}`,cells:[<b key="name">{u.unit_label}</b>,propertyNames.get(u.property_id)??'—',display(u.billing_cycle),money(u.amount),<Status key="status" status={u.status}/>]}));}
 rows=rows.filter(row=>includes(row.text,q));
 const editable=!demo&&canEdit(role,section,true);
 return <><div className="breadcrumbs"><Link href={demo?'/records-preview':'/workspace'}>Workspace</Link><ChevronRight size={14}/>{info.title}</div><div className="records-title-row"><div><span className="records-eyebrow"><i/> WORKSPACE RECORDS</span><h1>{info.title}</h1><p>{info.desc}</p></div><div className="records-actions">{!demo&&canEdit(role,section)&&<Link href={`${base}/edit`} className="desk-button"><Plus size={16}/>Add {info.singular}</Link>}</div></div>
 {notice&&<p role="status" className="form-status">{notice}</p>}
 <section className="register standalone-register"><header className="register-heading"><div><h2>{info.title} register</h2><p>{rows.length} {rows.length===1?'record':'records'}{q?' found':''}</p></div><form className="desk-search" action={base} method="get"><Search size={16}/>{demo&&<input type="hidden" name="section" value={section}/>}<input type="search" name="q" aria-label={`Search ${info.title.toLowerCase()}`} placeholder={`Search ${info.title.toLowerCase()}…`} defaultValue={q} maxLength={100}/><button type="submit">Search</button></form></header>
 {rows.length?<div className="table-cover"><table className="record-table"><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}{editable&&<th><span className="sr-only">Actions</span></th>}</tr></thead><tbody>{rows.map(row=><tr key={row.id}>{row.cells.map((cell,index)=><td key={headers[index]} data-label={headers[index]}>{cell}</td>)}{editable&&<td data-label="Actions">{row.editable!==false&&<Link className="table-action" href={qp(`${base}/edit`,{id:row.id})}><Pencil size={14}/>Edit</Link>}</td>}</tr>)}</tbody></table></div>:<Empty title={q?'No matching records':'Nothing here yet'}/>}</section></>;
}
