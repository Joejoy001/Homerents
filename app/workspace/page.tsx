import { redirect } from 'next/navigation';
import { requireWorkspace } from '@/lib/records';
export default async function Workspace(){const ctx=await requireWorkspace();redirect(ctx.profile.role==='owner'?'/workspace/owner-portal':'/workspace/properties');}
