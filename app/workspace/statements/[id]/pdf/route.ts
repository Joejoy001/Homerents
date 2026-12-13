import {createClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {readProfile} from '@/lib/records';
import {supabaseConfig} from '@/lib/supabase-config';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const id=z.uuid().safeParse((await params).id),ctx=await readProfile();const missing=()=>new Response('Statement not found',{status:404,headers});
 if(!id.success||!ctx||ctx.profile.role==='agent')return missing();
 const {data,error}=await ctx.client.from('statements').select('pdf_path,period_start').eq('id',id.data).maybeSingle();
 if(error||data?.pdf_path!==`owners/${id.data}.pdf`)return missing();
 const config=supabaseConfig(),secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!config||!secret)return new Response('Statement downloads are not configured yet.',{status:503,headers});
 const store=createClient(config.url,secret,{auth:{persistSession:false,autoRefreshToken:false}}).storage;
 const link=await store.from('statements').createSignedUrl(data.pdf_path,60,{download:`Homerents-statement-${data.period_start}.pdf`});
 if(link.error||!link.data)return new Response('Could not download the statement.',{status:502,headers});
 return new Response(null,{status:303,headers:{...headers,Location:link.data.signedUrl}});
}
