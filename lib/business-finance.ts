import 'server-only';
import {fetchPages,requireWorkspace} from './records';
export type OwnerLabel={owner_id:string;owner_name:string};
export type Statement={id:string;owner_id:string;period_start:string;period_end:string;rent_collected:number;commission_rate:number;commission_amount:number;repairs_total:number;amount_owed:number;pdf_path:string|null;sent_at:string|null};
export type Payout={id:string;owner_id:string|null;amount:number;type:'owner_payout'|'management_fee';paid_at:string;method:string;reference:string;fee_quarter:string|null};
type Ctx=Awaited<ReturnType<typeof requireWorkspace>>;
export const ownerLabels=(ctx:Ctx)=>fetchPages<OwnerLabel>((from,to)=>ctx.client.rpc('payout_owner_labels').order('owner_id').range(from,to));
export const statements=(ctx:Ctx)=>fetchPages<Statement>((from,to)=>ctx.client.from('statements').select('id,owner_id,period_start,period_end,rent_collected,commission_rate,commission_amount,repairs_total,amount_owed,pdf_path,sent_at').order('period_start',{ascending:false}).order('id').range(from,to));
export const payouts=(ctx:Ctx)=>fetchPages<Payout>((from,to)=>ctx.client.from('payouts').select('id,owner_id,amount,type,paid_at,method,reference,fee_quarter').order('paid_at',{ascending:false}).order('id').range(from,to));
