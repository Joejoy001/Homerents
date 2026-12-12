import { readProfile } from '@/lib/records';
import { csvTemplate } from '@/lib/csv-import.mjs';
export async function GET(){
 const current=await readProfile();if(current?.profile.role!=='manager')return new Response(null,{status:404});
 return new Response(csvTemplate,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="homerents-units-template.csv"','Cache-Control':'private, no-store'}});
}
