import { ArrowUpRight, BarChart3, CalendarDays, CircleCheck, KeyRound, LockKeyhole, WalletCards } from 'lucide-react';
import { Brand } from './brand';
export function AuthShell({ children }: { children: React.ReactNode }) {
 return <main className="signin-shell">
  <div className="signin-left">
   <header className="signin-brand"><Brand/></header>
   <div className="signin-body">{children}</div>
   <footer className="signin-footer"><span>© {new Date().getFullYear()} Homerents</span><span><LockKeyhole size={13}/> Private workspace</span></footer>
  </div>
  <div className="signin-art" aria-hidden="true">
   <div className="art-grid"/>
   <div className="art-tag"><i/> THE PROPERTY WORKSPACE</div>
   <div className="art-stack">
    <div className="art-card art-card-soft art-card-top"><span className="art-icon"><KeyRound size={17}/></span><div><b>Property records</b><small>Organised by owner and unit</small></div><ArrowUpRight size={15}/></div>
    <div className="art-card art-card-main">
     <div className="art-card-heading"><span className="art-icon"><BarChart3 size={18}/></span><span className="art-chip"><CalendarDays size={12}/> Sample activity</span></div>
     <span className="art-metric-label">Rent collection</span><div className="art-metric">₦1.24m <span><ArrowUpRight size={14}/> Demo</span></div>
     <div className="art-graph"><div className="art-axis"><span>100</span><span>75</span><span>50</span><span>25</span><span>0</span></div><div className="art-bars">{[29,49,70,90].map((height,i)=><div key={height} style={{'--bar-height':`${height}%`,'--bar-index':i} as React.CSSProperties}><span/></div>)}</div></div>
     <div className="art-months"><span>Sep</span><span>Oct</span><span>Nov</span><span>Dec</span></div>
    </div>
    <div className="art-card art-card-soft art-card-bottom"><span className="art-icon"><WalletCards size={17}/></span><div><b>Payment confirmed</b><small>Invoice ready to send</small></div><CircleCheck size={17}/></div>
   </div>
   <div className="art-caption"><span>Properties. People. Payments.</span><small>All in one workspace.</small></div>
  </div>
 </main>;
}
