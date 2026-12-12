import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { readProfile } from '@/lib/records';
import { supabaseConfig } from '@/lib/supabase-config';
const headers={'Cache-Control':'private, no-store'};
export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const id=z.uuid().safeParse((await params).id);const current=await readProfile();
 if(!id.success||!current||current.profile.role==='owner')return new Response('Invoice not found',{status:404,headers});
 // Authorize with the user's RLS-constrained client before using service credentials.
 const {data,error}=await current.client.from('payments').select('invoice_pdf_path,invoice_number').eq('id',id.data).eq('status','paid').maybeSingle();
 if(error||data?.invoice_pdf_path!==`payments/${id.data}.pdf`||!/^INV-\d{6,}$/.test(data.invoice_number||''))return new Response('Invoice not found',{status:404,headers});
 const config=supabaseConfig();const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!config||!secret)return new Response('Invoice downloads are not configured yet.',{status:503,headers});
 const storage=createClient(config.url,secret,{auth:{persistSession:false,autoRefreshToken:false}}).storage;
 const link=await storage.from('invoices').createSignedUrl(data.invoice_pdf_path,60,{download:`${data.invoice_number}.pdf`});
 if(link.error||!link.data)return new Response('Invoice could not be downloaded',{status:502,headers});
 return new Response(null,{status:303,headers:{...headers,Location:link.data.signedUrl}});
}
