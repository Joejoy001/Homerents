import { deadlineStatus,lagosDate } from '@/lib/records-model';
export function Deadline({at,now}:{at?:number;now:number}){
 if(at===undefined)return <span className="deadline-empty">No active stay</span>;
 const {kind,label,relative}=deadlineStatus(at,now), timestamp=new Date(at).toISOString();
 return <div className="deadline-cell"><span className={`deadline-chip deadline-${kind}`}>{label}</span><strong>{relative}</strong><time dateTime={timestamp}>{lagosDate(timestamp)} · 12 noon WAT</time></div>;
}
