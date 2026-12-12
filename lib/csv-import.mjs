import { parse } from 'csv-parse/sync';
import { z } from 'zod';
export const csvHeaders=['owner_id','property_name','property_address','unit_label','unit_type','billing_cycle','amount','status','available_from'];
export const csvTemplate=csvHeaders.join(',')+'\r\n00000000-1122-4000-9000-000000000001,Example Court,"Bodija, Ibadan",A-01,regular,monthly,250000.00,available,\r\n';
const date=z.iso.date();
const schema=z.object({owner_id:z.uuid(),property_name:z.string().min(1).max(140),property_address:z.string().min(1).max(250),unit_label:z.string().min(1).max(60),unit_type:z.enum(['regular','shortlet']),billing_cycle:z.enum(['daily','weekly','monthly','yearly']),amount:z.string().regex(/^\d{1,12}(\.\d{1,2})?$/).refine(v=>Number(v)>0),status:z.enum(['available','rented','under_renovation','under_fixing']).or(z.literal('')).transform(v=>v||'available'),available_from:date.or(z.literal('')).transform(v=>v||null)});
export function parseUnitImport(source){
 if(typeof source!=='string'||Buffer.byteLength(source)>250_000)throw new Error('Choose a UTF-8 CSV smaller than 250 KB.');
 let headerValid=false;let parsed;
 try{parsed=parse(source,{bom:true,trim:true,skip_empty_lines:true,max_record_size:1500,info:true,columns:(columns)=>{headerValid=JSON.stringify(columns)===JSON.stringify(csvHeaders);return columns;}});}catch(error){throw new Error(`Invalid CSV format${Number.isInteger(error?.lines)?` near line ${error.lines}`:''}.`);}
 if(!headerValid)throw new Error('The header does not match the template. Download it and keep the column names and order.');
 if(!parsed.length||parsed.length>500)throw new Error('Provide between 1 and 500 data rows.');
 const seen=new Set();
 return parsed.map(({record,info})=>{
  if(Object.values(record).some(value=>/[\u0000-\u001f\u007f]/.test(value)))throw new Error(`Row ending at line ${info.lines} contains a control character.`);
  const result=schema.safeParse(record);
  if(!result.success)throw new Error(`Row ending at line ${info.lines}: check ${result.error.issues[0].path[0]}.`);
  const item=result.data;const key=JSON.stringify([item.owner_id.toLowerCase(),item.property_name.toLowerCase(),item.unit_label.toLowerCase()]);
  if(seen.has(key))throw new Error(`Row ending at line ${info.lines}: duplicate unit label for this property.`);
  seen.add(key);return item;
 });
}
