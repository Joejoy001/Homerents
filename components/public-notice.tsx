import Link from 'next/link';
import type { ReactNode } from 'react';

export function PublicNotice({icon,eyebrow,title,children,homeLink=false}:{icon:ReactNode;eyebrow:string;title:string;children:ReactNode;homeLink?:boolean}) {
  return <main className="notice-page">
    <section className="notice-panel" aria-labelledby="notice-title">
      <span className="notice-icon" aria-hidden="true">{icon}</span>
      <span className="records-eyebrow"><i /> {eyebrow}</span>
      <h1 id="notice-title">{title}</h1>
      {children}
      {homeLink&&<Link className="desk-button" href="/">Back to Homerents</Link>}
    </section>
  </main>;
}
