import { AuthShell } from '@/components/auth-shell';
import { AuthForm } from '@/components/auth-form';
export const metadata = { title: 'Reset password' };
export default async function Reset({ searchParams }: {searchParams: Promise<{expired?: string}>}) {
 const { expired } = await searchParams;
 return <AuthShell><section className="form-body"><span className="eyebrow"><i/> ACCOUNT RECOVERY</span><h1>Reset password</h1><p className="intro">We’ll send a reset link to the email associated with your account.</p>{expired === '1' && <p className="form-alert" role="alert">That reset link is invalid or expired. Request a new one below.</p>}<AuthForm mode="reset"/></section></AuthShell>;
}
