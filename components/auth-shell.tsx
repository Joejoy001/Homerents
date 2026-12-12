import Image from 'next/image';
import { ArrowUpRight, Building2, LockKeyhole, MapPin, ShieldCheck } from 'lucide-react';
import { Brand } from './brand';
export function AuthShell({ children }: { children: React.ReactNode }) {
 return <div className="portal-wrapper"><div className="portal">
   <header className="portal-header"><Brand/><span className="center-chip"><Building2 size={13}/> Property management</span><span className="secure-chip"><LockKeyhole size={13}/> Private workspace</span></header>
   <main className="auth-layout">
    <div className="auth-panel">{children}</div>
    <aside className="photo-panel" aria-label="Illustration of a contemporary residence in Ibadan">
      <Image src="/ibadan-residence.jpg" alt="" fill sizes="(max-width: 720px) 100vw, 58vw" unoptimized priority className="object-cover"/>
      <div className="photo-shade"/>
      <div className="photo-top"><span><MapPin size={13}/> IBADAN, NIGERIA</span><span className="photo-arrow" aria-hidden="true"><ArrowUpRight size={17}/></span></div>
      <div className="photo-copy"><span className="photo-kicker"><i/> THE PROPERTY WORKSPACE</span><p>Good homes.<br/>Well managed.</p><span className="photo-sub">Properties, rent and owner records in one place.</span></div>
    </aside>
   </main>
   <footer className="portal-footer"><span>© {new Date().getFullYear()} Homerents</span><span><ShieldCheck size={15}/> For authorised staff and property owners</span><span>Nigeria <i/> WAT</span></footer>
 </div></div>;
}
