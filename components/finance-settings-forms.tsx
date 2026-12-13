'use client';
import {useActionState} from 'react';
import Link from 'next/link';
import {saveBusinessSettings,createOwnerLogin} from '@/lib/finance-settings-actions';
import {sectionsOfSettings} from '@/lib/finance-settings';
export function BusinessSettingsForm({values}:{values:Record<string,string>}){
 const [state,submit,busy]=useActionState(saveBusinessSettings,{});
 return <form action={submit} className="record-form">{sectionsOfSettings.map(g=><section className="register detail-panel" key={g.title}><h2>{g.title}</h2><p>{g.description}</p><div className="record-fields settings-fields">{g.fields.map(f=><label key={f.key}>{f.label}<input name={f.key} type={f.type??'text'} inputMode={f.numeric?(f.key==='bank_account_number'?'numeric':'decimal'):undefined} defaultValue={values[f.key]??''} maxLength={f.key==='bank_account_number'?10:250} required={f.key==='business_name'||f.key.startsWith('paystack_')}/></label>)}</div></section>)}{state.error&&<p className="form-alert" role="alert">{state.error}</p>}{state.success&&<p className="form-status" role="status">{state.success}</p>}<div className="records-actions"><Link className="desk-button secondary" href="/workspace/finances">Back to finances</Link><button className="desk-button" type="submit" disabled={busy}>{busy?'Saving…':'Save settings'}</button></div></form>;
}
export function OwnerLoginForm({id}:{id:string}){
 const [state,submit,busy]=useActionState(createOwnerLogin,{});
 return <form className="record-form" action={submit}><input type="hidden" name="owner" value={id}/>{state.error&&<p className="form-alert" role="alert">{state.error}</p>}<div className="records-actions"><Link className="desk-button secondary" href={`/workspace/owners?id=${id}`}>Cancel</Link><button className="desk-button" type="submit" disabled={busy}>{busy?'Setting up…':'Set up owner login'}</button></div></form>;
}
