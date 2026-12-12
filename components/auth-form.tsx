'use client';
import { useActionState, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, Mail } from 'lucide-react';
import { signIn, requestReset, changePassword } from '@/lib/auth-actions';
export function AuthForm({ mode }: { mode: 'login' | 'reset' | 'update' }) {
  const [state, submit, pending] = useActionState(mode === 'login' ? signIn : mode === 'reset' ? requestReset : changePassword, {});
  const [visible, show] = useState(false);
  return <form action={submit} className="auth-form">
   {mode !== 'update' && <label className="field">Email address<span className="field-input"><Mail size={17}/><input type="email" name="email" autoComplete="email" placeholder="you@example.com" required maxLength={254}/></span></label>}
   {mode !== 'reset' && <div className="field"><div className="field-heading"><label htmlFor="password">{mode === 'update' ? 'New password' : 'Password'}</label>{mode === 'login' && <Link href="/reset">Forgot password?</Link>}</div><span className="field-input"><KeyRound size={17}/><input id="password" name="password" type={visible ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder={mode === 'login' ? 'Enter your password' : 'At least 12 characters'} required minLength={mode === 'update' ? 12 : undefined} maxLength={mode === 'update' ? 128 : 256}/><button className="icon-button" type="button" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => show(!visible)}>{visible ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span></div>}
   {mode === 'update' && <label className="field">Confirm password<span className="field-input"><KeyRound size={17}/><input type={visible ? 'text' : 'password'} name="confirmation" autoComplete="new-password" placeholder="Confirm your password" required minLength={12} maxLength={128}/></span></label>}
   {state.error && <p role="alert" className="form-alert">{state.error}</p>}
   {state.success && <p role="status" className="form-status">{state.success}</p>}
   <button className="primary-button" type="submit" disabled={pending}>{pending ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'reset' ? 'Send reset link' : 'Update password'}<ArrowRight size={17}/></button>
   {mode !== 'login' && <Link className="return-link" href="/"><ArrowLeft size={15}/> Back to sign in</Link>}
  </form>;
}
