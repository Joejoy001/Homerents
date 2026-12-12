'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getSupabase } from './supabase';
const email = z.string().trim().max(254).email();
const unavailable = { error: 'This preview has not been connected to an authentication project yet.' };
export type AuthState = { error?: string; success?: string };
function appOrigin() {
  return process.env.APP_ORIGIN || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
}
export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const data = z.object({ email, password: z.string().min(1).max(256) }).safeParse(Object.fromEntries(form));
  if (!data.success) return { error: 'Enter a valid email address and your password.' };
  const client = await getSupabase();
  if (!client) return unavailable;
  const { data: result, error } = await client.auth.signInWithPassword(data.data);
  if (error || !result.user) return { error: 'Could not sign in. Check your email and password and try again.' };
  const profile = await client.from('profiles').select('id').eq('id', result.user.id).maybeSingle();
  if (!profile.data) {
    await client.auth.signOut({ scope: 'local' });
    return { error: 'This account does not yet have workspace access. Contact your property manager.' };
  }
  redirect('/workspace');
}
export async function requestReset(_: AuthState, form: FormData): Promise<AuthState> {
  const address = email.safeParse(form.get('email'));
  if (!address.success) return { error: 'Enter a valid email address.' };
  const client = await getSupabase();
  if (!client) return unavailable;
  await client.auth.resetPasswordForEmail(address.data, { redirectTo: `${appOrigin()}/auth/confirm` });
  return { success: 'If there is an account for that email, a reset link will arrive shortly.' };
}
export async function changePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const password = z.string().min(12).max(128).safeParse(form.get('password'));
  if (!password.success) return { error: 'Choose a password with at least 12 characters.' };
  if (password.data !== form.get('confirmation')) return { error: 'The passwords do not match.' };
  const client = await getSupabase();
  if (!client) return unavailable;
  const session = await client.auth.getUser();
  if (!session.data.user) return { error: 'Your session expired. Request a fresh reset link and try again.' };
  const result = await client.auth.updateUser({ password: password.data });
  if (result.error) return { error: 'Could not update the password. Try a different one or request a fresh reset link.' };
  await client.auth.signOut();
  redirect('/?reset=done');
}
export async function signOut() {
  const client = await getSupabase();
  if (client) await client.auth.signOut({ scope: 'local' });
  redirect('/');
}
