'use client';
import {useActionState,useState} from 'react';
import Link from 'next/link';
import { Check, Wrench } from 'lucide-react';
import { closeRepair,reportRepair } from '@/lib/repair-actions';
const Back=()=> <Link href="/workspace/repairs" className="desk-button secondary">Cancel</Link>;
export function ReportRepairForm({units,selected}:{units:{id:string;label:string}[];selected:string}){
 const [state,submit,busy]=useActionState(reportRepair,{});
 return <form action={submit} className="record-form"><div className="record-fields"><label>Apartment<select required name="unit" defaultValue={selected}><option value="" disabled>Select an apartment</option>{units.map(unit=><option key={unit.id} value={unit.id}>{unit.label}</option>)}</select></label><label>What needs fixing?<input type="text" name="description" minLength={3} maxLength={600} required placeholder="Example: Kitchen tap leaking"/><small>Don’t include tenant contact details.</small></label></div>{state.error&&<p className="form-alert" role="alert">{state.error}</p>}<div className="records-actions"><Back/><button className="desk-button" type="submit" disabled={busy||!units.length}><Wrench size={15}/>{busy?'Reporting…':'Report repair'}</button></div></form>;
}
export function FinishRepairForm({id,min,max,acceptPhotos}:{id:string;min:string;max:string;acceptPhotos:boolean}){
 const [state,submit,busy]=useActionState(closeRepair,{});const [cost,setCost]=useState('');const paid=Number(cost)>0;
 return <form action={submit} className="record-form"><input type="hidden" name="id" value={id}/><div className="record-fields"><label>Total repair cost (₦)<input name="cost" type="number" inputMode="decimal" min="0" max="999999999999.99" step="0.01" required value={cost} onChange={e=>setCost(e.target.value)} placeholder="0.00"/><small>Enter 0 if there was no cost.</small></label><label>Date fixed (Lagos)<input type="date" name="fixedOn" required min={min} max={max} defaultValue={max}/></label>{acceptPhotos&&<label>Receipt photo<input name="receipt" type="file" accept="image/jpeg,image/png,image/webp" required={paid}/><small>Required for paid repairs. JPG, PNG or WebP up to 3 MB.</small></label>}</div>{!acceptPhotos&&<p className="form-alert">Receipt uploads are not configured yet. Only no-cost repairs can be closed here.</p>}{state.error&&<p className="form-alert" role="alert">{state.error}</p>}<div className="records-actions"><Back/><button className="desk-button" type="submit" disabled={busy||(paid&&!acceptPhotos)}><Check size={15}/>{busy?'Saving…':'Save and mark fixed'}</button></div></form>;
}
