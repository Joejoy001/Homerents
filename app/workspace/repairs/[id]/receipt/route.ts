import {createClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {readProfile} from '@/lib/records';
import {receiptPathBelongsTo} from '@/lib/repair-receipt.mjs';
import {supabaseConfig} from '@/lib/supabase-config';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const id=z.uuid().safeParse((await params).id),ctx=await readProfile();
 const missing=()=>new Response('Receipt not found',{status:404,headers});
 if(!id.success||!ctx||ctx.profile.role==='owner')return missing();
 const {data,error}=await ctx.client.from('repairs').select('receipt_path').eq('id',id.data).eq('status','fixed').maybeSingle();
 if(error||!receiptPathBelongsTo(data?.receipt_path,id.data))return missing();
 const path=data.receipt_path;const config=supabaseConfig(),secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!config||!secret)return new Response('Receipt downloads are not configured yet.',{status:503,headers});
 const storage=createClient(config.url,secret,{auth:{persistSession:false,autoRefreshToken:false}}).storage;
 const link=await storage.from('receipts').createSignedUrl(path,60,{download:`repair-receipt.${path.split('.').at(-1)}`});
 if(link.error||!link.data)return new Response('Could not download the receipt.',{status:502,headers});
 return new Response(null,{status:303,headers:{...headers,Location:link.data.signedUrl}});
}
