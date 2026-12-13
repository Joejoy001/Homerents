import { BarChart3, CalendarDays, LockKeyhole } from 'lucide-react';
import { Brand } from './brand';

const sampleBars = [
  { height: 29, color: '#f5bb8e' },
  { height: 49, color: '#f0a771' },
  { height: 70, color: '#e98949' },
  { height: 90, color: '#c6632d' },
];

export function AuthShell({ children }: { children: React.ReactNode }) {
  return <main className="signin-shell">
    <div className="signin-left">
      <header className="signin-brand"><Brand /></header>
      <div className="signin-body">{children}</div>
      <footer className="signin-footer"><span>© {new Date().getFullYear()} Homerents</span><span><LockKeyhole size={13} /> Private workspace</span></footer>
    </div>
    <div className="signin-art" aria-hidden="true">
      <div className="art-grid" />
      <div className="art-tag"><i /> THE PROPERTY WORKSPACE</div>
      <div className="art-stack">
        <div className="art-card">
          <div className="art-card-heading"><span className="art-icon"><BarChart3 size={18} /></span><span className="art-chip"><CalendarDays size={12} /> Sample activity</span></div>
          <span className="art-metric-label">Rent collection</span>
          <div className="art-metric">₦1.24m</div>
          <div className="art-bars">{sampleBars.map(({height,color}) => <div key={height}><span style={{height:`${height}%`,backgroundColor:color}} /></div>)}</div>
          <div className="art-months"><span>Sep</span><span>Oct</span><span>Nov</span><span>Dec</span></div>
        </div>
      </div>
      <div className="art-caption"><span>Properties. People. Payments.</span><small>All in one workspace.</small></div>
    </div>
  </main>;
}
