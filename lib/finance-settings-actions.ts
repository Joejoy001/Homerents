'use server';
import {randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {readProfile} from './records';
import {financeSettingKeys} from './finance-settings';
import {supabaseConfig} from './supabase-config';
export type SettingsState={error?:string;success?:string};
export async function saveBusinessSettings(_:SettingsState,form:FormData):Promise<SettingsState>{
 const ctx=await readProfile();if(ctx?.profile.role!=='manager')return{error:'Only a manager can change financial settings.'};
 const values:Record<string,string>={};for(const key of financeSettingKeys){const v=form.get(key);if(typeof v!=='string'||v.length>250)return{error:'Check the business settings fields.'};values[key]=v.trim();}
 if(!/^\d{1,2}(\.\d{1,6})?$/.test(values.paystack_percent)||Number(values.paystack_percent)>=100)return{error:'Enter a Paystack percentage from 0 up to, but not including, 100.'};
 values.paystack_percent=(Number(values.paystack_percent)/100).toFixed(8);
 const {data,error}=await ctx.client.rpc('save_business_settings',{p_values:values});
 if(error||!data)return{error:error?.code==='23514'?error.message:'Could not save those settings.'};
 revalidatePath('/workspace','layout');return{success:'Business settings saved.'};
}
export async function createOwnerLogin(_:SettingsState,form:FormData):Promise<SettingsState>{
 const ctx=await readProfile(),id=z.uuid().safeParse(form.get('owner'));
 if(ctx?.profile.role!=='manager'||!id.success)return{error:'Only a manager can set up an owner login.'};
 const config=supabaseConfig(),secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!config||!secret)return{error:'Owner account setup is not configured yet.'};
 const [{data:owner,error},{data:exists,error:lookup}]=await Promise.all([ctx.client.from('owners').select('email').eq('id',id.data).maybeSingle(),ctx.client.rpc('manager_owner_login_exists',{p_owner:id.data})]);
 const email=z.email().max(254).safeParse(owner?.email?.trim().toLowerCase());
 if(error||lookup||!email.success)return{error:'Check the owner’s contact email and try again.'};
 if(exists)return{error:'This owner already has a portal login. They can use Forgot password.'};
 const admin=createClient(config.url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
 // A random password is never shared. The owner proves mailbox access by resetting it.
 const created=await admin.auth.admin.createUser({email:email.data,password:randomBytes(32).toString('hex'),email_confirm:true});
 if(!created.data.user||created.error)return{error:'Could not create a new login. If this email already has an Auth account, ask the project administrator to review it; accounts are never auto-linked.'};
 const {data,error:linkError}=await admin.rpc('link_owner_portal_account',{p_actor:ctx.profile.id,p_owner:id.data,p_account:created.data.user.id});
 if(linkError||!data)return{error:'The login could not be linked. Ask the project administrator to review the new Auth account before retrying.'};
 revalidatePath('/workspace/owners');redirect(`/workspace/owners?id=${id.data}&login=ready`);
}
