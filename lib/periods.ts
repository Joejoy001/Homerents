export const lagosClock=(at=Date.now())=>new Date(at+3600000).toISOString().slice(0,16);
export const quarterStart=(at=Date.now())=>{const day=lagosClock(at);const m=1+3*Math.floor((Number(day.slice(5,7))-1)/3);return `${day.slice(0,4)}-${String(m).padStart(2,'0')}-01`;};
export const dateLabel=(s:string)=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z'));
export const periodLabel=(start:string,end:string)=>`${dateLabel(start)} – ${dateLabel(new Date(Date.parse(end+'T00:00:00Z')-86400000).toISOString().slice(0,10))}`;
export const quarterLabel=(start:string)=>`Q${Math.ceil(Number(start.slice(5,7))/3)} ${start.slice(0,4)}`;
export const shiftQuarter=(start:string,n:number)=>{const d=new Date(start+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+n*3);return d.toISOString().slice(0,10);};
