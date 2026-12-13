import {notFound} from 'next/navigation';
import {requireWorkspace} from '@/lib/records';
import {financeSettingKeys} from '@/lib/finance-settings';
import {WorkspaceShell} from '@/components/workspace-shell';
import {BusinessSettingsForm} from '@/components/finance-settings-forms';
export const metadata={title:'Business settings'};
export default async function Settings(){
 const ctx=await requireWorkspace();if(ctx.profile.role!=='manager')notFound();
 const {data,error}=await ctx.client.from('settings').select('key,value').in('key',financeSettingKeys);
 if(error||!data)throw new Error('Could not load business settings.');
 const values:Record<string,string>=Object.fromEntries(data.map(row=>[row.key,row.value]));
 if(values.paystack_percent)values.paystack_percent=String(Number((Number(values.paystack_percent)*100).toFixed(6)));
 return <WorkspaceShell role={ctx.profile.role} name={ctx.profile.full_name} active="finances"><div className="records-title-row"><div><span className="records-eyebrow"><i/> MANAGER SETTINGS</span><h1>Business settings</h1><p>Configure business details, bank details and fees for future Paystack links.</p></div></div><BusinessSettingsForm values={values}/></WorkspaceShell>;
}
