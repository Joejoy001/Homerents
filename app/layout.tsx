import type { Metadata } from 'next';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/inter';
import './globals.css';
import './workspace-theme.css';
export const metadata: Metadata = { title: { default: 'Homerents | Property Management', template: '%s | Homerents' }, description: 'The private property management workspace for Homerents.', robots: { index: false, follow: false } };
export default function Layout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="en-NG"><body>{children}</body></html>;
}
