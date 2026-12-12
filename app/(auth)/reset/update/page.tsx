import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth-shell';
import { AuthForm } from '@/components/auth-form';
import { getSupabase } from '@/lib/supabase';
export const metadata = { title: 'Choose a new password' };
export default async function UpdatePassword() {
 const client = await getSupabase();
 const user = await client?.auth.getUser();
 if (!user?.data.user) redirect('/reset?expired=1');
 return <AuthShell><section className="form-body"><span className="eyebrow"><i/> ACCOUNT RECOVERY</span><h1>New password</h1><p className="intro">Choose a password with at least 12 characters.</p><AuthForm mode="update"/></section></AuthShell>;
}
