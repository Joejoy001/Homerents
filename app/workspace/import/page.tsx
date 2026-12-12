import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight,Download } from 'lucide-react';
import { requireWorkspace } from '@/lib/records';
import { ImportForm } from '@/components/record-forms';
import { WorkspaceShell } from '@/components/workspace-shell';
export const metadata={title:'Import property records'};
export const dynamic='force-dynamic';
export default async function Import(){const {profile}=await requireWorkspace();if(profile.role!=='manager')notFound();return <WorkspaceShell role={profile.role} name={profile.full_name} active="properties"><div className="breadcrumbs"><Link href="/workspace/properties">Properties</Link><ChevronRight size={14}/>Import CSV</div><div className="records-title-row"><div><span className="records-eyebrow"><i/> BULK DATA ENTRY</span><h1>Import properties &amp; units</h1><p>Add many units at once. Existing records are not overwritten.</p></div><a href="/workspace/import/template" className="desk-button secondary"><Download size={16}/>Download template</a></div><section className="register editor-panel"><div className="import-instructions"><h2>Prepare your CSV</h2><ol><li>Download the template and keep the header row unchanged.</li><li>Replace the sample owner ID with the UUID from the <Link href="/workspace/owners">Owners register</Link>.</li><li>Enter one unit per row. Use plain naira amounts without a currency symbol or commas.</li></ol><p>If any row fails, no rows are saved.</p></div><ImportForm/></section></WorkspaceShell>;}
