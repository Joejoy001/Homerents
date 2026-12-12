import Link from 'next/link';
export function Brand() {
 return <Link href="/" className="brand" aria-label="Homerents home"><span className="brand-mark"><svg viewBox="0 0 28 28" fill="none" aria-hidden="true"><path d="M4 13.5 14 5l10 8.5V24H4V13.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M10.5 24V17h7v7M14 5v6" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/></svg></span>Homerents<span className="brand-dot">.</span></Link>;
}
