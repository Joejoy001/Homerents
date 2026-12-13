import Link from 'next/link';
import { ArrowRight, Banknote, Building2, CalendarClock, Clock3, DoorOpen, MapPin, ReceiptText } from 'lucide-react';
import { dueRows, display, lagosDate, money, unitSpec, type Records } from '@/lib/records-model';
import { propertyLink, personLink } from '@/lib/workspace-links';
import { Deadline } from './payment-deadline';
import { Status } from './records-views';

export const demoClock=Date.parse('2026-12-12T12:00:00+01:00');

export function PaymentDue({records,now,demo=false,filter}:{records:Records;now:number;demo?:boolean;filter?:string}){
 const all=dueRows(records,now);
 const past=all.filter(row=>row.overdue).length;
 const view=filter==='soon'||filter==='expired'?filter:'';
 const rows=all.filter(row=>view==='soon'?!row.overdue:view==='expired'?row.overdue:true);
 const tiers=[['','All deadlines'],['soon','Due soon'],['expired','Due now & expired']];
 const link=(key:string)=>demo?`/records-preview?section=due${key?`&deadline=${key}`:''}`:key?`/workspace/due?deadline=${key}`:'/workspace/due';
 return <><div className="records-title-row"><div><span className="records-eyebrow"><i/> RENT DEADLINES</span><h1>Due for payment</h1><p>Active stays due in the next 7 days, plus stays at or past their deadline. All times are Lagos time.</p></div><Link className="desk-button secondary" href={demo?'/records-preview':'/workspace/properties'}><Building2 size={16}/>Properties</Link></div>
 <section className="summary-strip" aria-label="Deadline totals"><div><span className="metric-icon"><CalendarClock size={18}/></span><span><span>Due in next 7 days</span><strong>{all.length-past}</strong></span></div><div><span className="metric-icon"><Clock3 size={18}/></span><span><span>Due now &amp; expired</span><strong>{past}</strong></span></div></section>
 <section className="register"><header className="register-heading"><div><h2>Apartment deadlines</h2><p>Earliest deadlines first{demo?` · Demo date: ${lagosDate(new Date(now).toISOString())}`:''}</p></div></header>
 <nav className="register-filters" aria-label="Payment deadline filters">{tiers.map(([key,label])=><Link key={key} className={view===key?'chosen':''} aria-current={view===key?'page':undefined} href={link(key)}>{label}</Link>)}</nav>
 {rows.length?<div className="table-cover"><table className="record-table"><thead><tr><th>Apartment</th><th>Occupant</th><th>Payment deadline</th><th>Rent per cycle</th></tr></thead><tbody>{rows.map(({stay,unit,property,occupant,deadline})=><tr key={stay.id}><td data-label="Apartment"><Link className="record-link" href={propertyLink(property.id,demo)}>{property.name} · {unit.unit_label}</Link><small>{property.address}</small></td><td data-label="Occupant">{occupant?<Link className="record-link" href={personLink('occupants',occupant.id,demo)}>{occupant.full_name}</Link>:'—'}</td><td data-label="Payment deadline"><Deadline at={deadline} now={now}/></td><td data-label="Rent per cycle">{money(unit.amount)}<small>{display(unit.billing_cycle)}</small></td></tr>)}</tbody></table></div>:<div className="records-empty"><h3>{view==='expired'?'No active stays at or past their deadline':view==='soon'?'No active stays due in the next 7 days':'No apartment deadlines in this window'}</h3><p>Active stays will appear here as their payment deadlines approach.</p></div>}</section></>;
}

export function PersonDetails({kind,id,records,demo=false,editable=false,loginReady=false}:{kind:'occupants'|'owners';id:string;records:Records;demo?:boolean;editable?:boolean;loginReady?:boolean}){
 const occupant=kind==='occupants'?records.occupants.find(person=>person.id===id):undefined;
 const owner=kind==='owners'?records.owners.find(person=>person.id===id):undefined;
 const person=occupant||owner;if(!person)return null;
 const properties=new Map(records.properties.map(property=>[property.id,property]));
 const units=new Map(records.units.map(unit=>[unit.id,unit]));
 const linked=owner?records.properties.filter(property=>property.owner_id===owner.id):[];
 const stays=occupant?records.stays.filter(stay=>stay.occupant_id===occupant.id).sort((a,b)=>(a.status==='active'?0:a.status==='upcoming'?1:2)-(b.status==='active'?0:b.status==='upcoming'?1:2)||Date.parse(b.start_at)-Date.parse(a.start_at)):[];
 const back=demo?`/records-preview?section=${kind}`:`/workspace/${kind}`;
 return <><div className="breadcrumbs"><Link href={back}>{kind==='owners'?'Owners':'Occupants'}</Link> / Details</div><div className="records-title-row"><div><span className="records-eyebrow"><i/> {owner?'OWNER PROFILE':'OCCUPANT PROFILE'}</span><h1>{occupant?.full_name??owner?.name}</h1><p>{owner?'Contact details and properties linked to this owner.':'Contact details and the property and apartment for each stay.'}</p></div>{editable&&!demo&&<div className="records-actions">{owner&&<Link className="desk-button secondary" href={`/workspace/owners/login?id=${encodeURIComponent(id)}`}>Portal login</Link>}<Link className="desk-button secondary" href={`${back}/edit?id=${encodeURIComponent(id)}`}>Edit {owner?'owner':'occupant'}</Link></div>}</div>{owner&&loginReady&&<p className="form-status" role="status">Owner login set up. Ask the owner to choose Forgot password at sign-in.</p>}
 <section className="register detail-panel"><h2>Contact details</h2><dl><div><dt>Email</dt><dd>{person.email}</dd></div><div><dt>Phone</dt><dd>{person.phone||'Not provided'}</dd></div>{owner&&<><div><dt>Commission</dt><dd>{Number((owner.commission_rate*100).toFixed(4))}%</dd></div><div><dt>Statements</dt><dd>{display(owner.statement_frequency)}</dd></div></>}</dl></section>
 <section className="register"><header className="register-heading"><div><h2>{owner?'Owned properties':'Linked properties and stays'}</h2><p>{owner?`${linked.length} linked ${linked.length===1?'property':'properties'}`:stays.some(stay=>stay.status==='active')?'Current stays appear first.':'No active stay.'}</p></div></header>
 {owner&&linked.length>0?<ul className="detail-links">{linked.map(property=><li key={property.id}><Link href={propertyLink(property.id,demo)}><Building2 size={19}/><span><strong>{property.name}</strong><small>{property.address} · {records.units.filter(unit=>unit.property_id===property.id).length} units</small></span><ArrowRight size={16}/></Link></li>)}</ul>:occupant&&stays.length>0?<ul className="detail-links">{stays.map(stay=>{const unit=units.get(stay.unit_id),property=unit&&properties.get(unit.property_id);return <li key={stay.id}><div><DoorOpen size={19}/><span>{property&&unit?<Link className="record-link" href={propertyLink(property.id,demo)}>{property.name} · {unit.unit_label}</Link>:<strong>Apartment unavailable</strong>}{property&&<small><MapPin size={12}/> {property.address}{unit&&unitSpec(unit)?` · ${unitSpec(unit)}`:''}</small>}<small>{stay.status==='ended'&&stay.ended_at?`Ended ${lagosDate(stay.ended_at)}`:`Deadline ${lagosDate(stay.expires_at)} · 12 noon WAT`}</small></span><Status status={stay.status}/></div></li>;})}</ul>:<div className="records-empty"><h3>{owner?'No properties linked':'No stays recorded'}</h3></div>}</section></>;
}

export type CollectionTotals={month_rent:number;month_count:number;pending_rent:number;pending_count:number};
export function CollectionSnapshot({totals,month,demo=false}:{totals:CollectionTotals;month:string;demo?:boolean}){
 return <><div className="records-title-row"><div><span className="records-eyebrow"><i/> MANAGER OVERVIEW</span><h1>Financial overview</h1><p>{demo?'Illustrative amounts only.':'Confirmed and pending rent from recorded payments.'} This is a collections view, not profit, cash at bank, or owner balances.</p></div>{!demo&&<Link className="desk-button secondary" href="/workspace/payments?view=history"><ReceiptText size={16}/>Payment history</Link>}</div>
 <section className="summary-strip collections-summary" aria-label="Collection totals"><div><span className="metric-icon"><Banknote size={18}/></span><span><span>Rent collected · {month}</span><strong>{money(totals.month_rent)}</strong><small>{totals.month_count} confirmed {totals.month_count===1?'payment':'payments'}</small></span></div><div><span className="metric-icon"><Clock3 size={18}/></span><span><span>Pending confirmation · all dates</span><strong>{money(totals.pending_rent)}</strong><small>{totals.pending_count} pending {totals.pending_count===1?'payment':'payments'} · not yet counted as collected</small></span></div></section>
 <section className="register detail-panel"><h2>What these numbers include</h2><p>Confirmed rent excludes payment fees. Pending includes only payments already entered, not every unpaid rent deadline. Commission, repair costs, owner payouts and statements are part of the later financial reporting stage.</p></section></>;
}
