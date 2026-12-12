import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth-shell';
import { signOut } from '@/lib/auth-actions';
import { getSupabase } from '@/lib/supabase';
import { LogOut } from 'lucide-react';
export const metadata = { title: 'Workspace' };
export default async function Workspace() {
 const client = await getSupabase();
 if (!client) redirect('/');
 const { data: { user } } = await client.auth.getUser();
 if (!user) redirect('/');
 const { data: profile } = await client.from('profiles').select('role,full_name').eq('id', user.id).maybeSingle();
 return <AuthShell><section className="form-body"><span className="eyebrow"><i/> WORKSPACE</span>{profile ? <><h1>Hello, {profile.full_name.split(' ')[0]}</h1><p className="intro">You’re signed in as <strong className="capitalize">{profile.role}</strong>.</p><p className="intro">This is the foundation preview. Property and payment screens are not available yet.</p></> : <><h1>Access pending</h1><p className="intro">Ask your manager to assign your workspace role.</p></>}<form action={signOut}><button className="primary-button" type="submit">Sign out<LogOut size={17}/></button></form></section></AuthShell>;
}
