import { ArrowUpRight, CircleHelp } from 'lucide-react';
import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { AuthForm } from '@/components/auth-form';
export default async function Login({ searchParams }: {searchParams: Promise<{reset?: string}>}) {
 const { reset } = await searchParams;
 const showDemo=process.env.HOMERENTS_DEMO_PREVIEW==='1'&&process.env.VERCEL!=='1';
 return <AuthShell><section className="form-body"><span className="eyebrow"><i/> ACCOUNT ACCESS</span><h1>Welcome back</h1><p className="intro">Sign in to your Homerents workspace.</p>{reset === 'done' && <p role="status" className="form-status">Password updated. Sign in with your new password.</p>}<AuthForm mode="login"/><div className="form-help"><CircleHelp size={17}/><span>Need access? <strong>Contact your property manager.</strong></span><ArrowUpRight size={13} aria-hidden="true"/></div>{showDemo&&<Link href="/records-preview" className="return-link preview-link">Explore fictional records <ArrowUpRight size={14}/></Link>}</section></AuthShell>;
}
