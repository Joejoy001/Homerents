import Link from 'next/link';
import {notFound} from 'next/navigation';
import {z} from 'zod';
import {requireWorkspace} from '@/lib/records';
import {WorkspaceShell} from '@/components/workspace-shell';
import {OwnerLoginForm} from '@/components/finance-settings-forms';
export const metadata={title:'Set up owner login'};
export default async function OwnerLogin({searchParams}:{searchParams:Promise<{id?:string}>}){
 const [ctx,query]=await Promise.all([requireWorkspace(),searchParams]);const id=z.uuid().safeParse(query.id);if(ctx.profile.role!=='manager'||!id.success)notFound();
 const [{data:owner,error},{data:exists,error:lookup}]=await Promise.all([ctx.client.from('owners').select('name,email').eq('id',id.data).maybeSingle(),ctx.client.rpc('manager_owner_login_exists',{p_owner:id.data})]);
 if(!owner||error||lookup)notFound();
 return <WorkspaceShell role={ctx.profile.role} name={ctx.profile.full_name} active="owners"><div className="breadcrumbs"><Link href={`/workspace/owners?id=${id.data}`}>Owner details</Link> / Portal access</div><div className="records-title-row"><div><span className="records-eyebrow"><i/> OWNER PORTAL</span><h1>Set up owner login</h1><p>{owner.name} · {owner.email}</p></div></div><section className="register detail-panel"><h2>{exists?'Login already set up':'First-time owner access'}</h2><p>Have the owner choose <strong>Forgot password</strong> on the public Homerents sign-in page to set their password using this email inbox. No password is displayed or sent by staff.</p>{!exists&&(!process.env.SUPABASE_SERVICE_ROLE_KEY?<p className="form-alert">Owner account setup is not configured yet.</p>:<OwnerLoginForm id={id.data}/>)}</section></WorkspaceShell>;
}
