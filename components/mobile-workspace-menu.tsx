'use client';
import { useRef } from 'react';
import Link from 'next/link';
import { Menu } from 'lucide-react';
export function MobileWorkspaceMenu({links,active}:{links:{key:string;label:string;href:string}[];active:string}){
 const menu=useRef<HTMLDetailsElement>(null);
 return <details className="mobile-menu" ref={menu}><summary aria-label="Open navigation"><Menu size={17}/></summary><nav aria-label="Mobile workspace">{links.map(({key,label,href})=><Link key={key} aria-current={active===key?'page':undefined} href={href} onClick={()=>{if(menu.current)menu.current.open=false;}}>{label}</Link>)}</nav></details>;
}
