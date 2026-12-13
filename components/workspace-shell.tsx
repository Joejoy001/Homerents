import Link from 'next/link';
import { Building2, ChevronDown, CircleHelp, Layers3, LogOut } from 'lucide-react';
import { MobileWorkspaceMenu } from './mobile-workspace-menu';
import { Brand } from './brand';
import { signOut } from '@/lib/auth-actions';
import { recordPath } from '@/lib/workspace-links';
import { display,type Role } from '@/lib/records-model';
export function WorkspaceShell({ children,role,name,active,demo=false }:{children:React.ReactNode;role:Role;name:string;active:string;demo?:boolean}){
 const nav=[...(role==='owner'?[['owner-portal','Overview']]:[]),['properties','Properties'],...(!demo?[['repairs','Repairs']]:[]),...(role!=='owner'?[['due','Due soon']]:[]),...(role==='manager'?[['owners','Owners'],['finances','Finances']]:[]),...(!demo&&role!=='agent'?[['statements','Statements'],['payouts','Payouts']]:[]),...(role!=='owner'?[['occupants','Tenants'],['stays','Stays'],...(!demo?[['payments','Payments']]:[])]:[])];
 const base=demo?'/records-preview':'/workspace';
 const links=nav.map(([key,label])=>({key,label,href:demo?`${base}?section=${key}`:key==='occupants'?recordPath('occupants'):`${base}/${key}`}));
 return <div className="desk-bg"><div className="desk"><header className="desk-header"><a className="workspace-skip" href="#workspace-main">Skip to main content</a>
  <div className="desk-brand"><MobileWorkspaceMenu links={links} active={active}/><Brand/></div>
  <nav className="desk-nav" aria-label="Workspace">{links.map(({key,label,href})=><Link key={key} aria-current={active===key?'page':undefined} href={href}>{label}</Link>)}</nav>
  <details className="account-menu"><summary aria-label="Workspace account"><span className="initials">{name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase()}</span><span className="account-name"><b>{name}</b><span>{display(role)} workspace</span></span><ChevronDown size={13}/></summary><div className="account-popup"><span className="account-name"><b>{name}</b><span>{display(role)} workspace</span></span>{demo?<Link href="/"><LogOut size={15}/>Back to sign in</Link>:<form action={signOut}><button type="submit"><LogOut size={15}/>Sign out</button></form>}</div></details>
 </header>
 {demo&&<div className="demo-ribbon"><Layers3 size={14}/> <span><strong>Demo workspace</strong> · Fictional records only</span></div>}
 <main id="workspace-main" className="desk-main" tabIndex={-1}>{children}</main>
 <footer className="desk-footer"><span><Building2 size={14}/>Homerents Property Management</span><span>Africa/Lagos · WAT</span><span><CircleHelp size={14}/>Workspace access</span></footer>
 </div></div>;
}
