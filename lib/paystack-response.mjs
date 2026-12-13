// Also inlined into the n8n workflows. Never trust event data as proof of payment.
export function paystackEvent(raw){
 const e=JSON.parse(raw.toString('utf8'));
 if(e?.event!=='charge.success'||typeof e?.data?.reference!=='string'||!/^HR-[0-9a-f]{32}$/.test(e.data.reference))return {action:'ignore'};
 return {action:'verify',reference:e.data.reference};
}
export function verifiedCharge(api,reference,mode){
 const d=api?.data;
 if(!/^HR-[0-9a-f]{32}$/.test(reference)||!['test','live'].includes(mode)||api?.status!==true||d?.status!=='success'||d?.reference!==reference||d?.currency!=='NGN'||d?.domain!==mode||d?.channel!==(mode==='test'?'card':'bank_transfer')||!Number.isSafeInteger(d?.amount)||d.amount<=0||d.amount>99999999999999||typeof d?.paid_at!=='string'||!Number.isFinite(Date.parse(d.paid_at)))throw Error('Paystack verification did not match the expected charge.');
 let meta=d.metadata;if(typeof meta==='string'){try{meta=JSON.parse(meta);}catch{throw Error('Paystack payment metadata is missing.');}}
 const payment=meta?.payment_id;if(typeof payment!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(payment))throw Error('Paystack payment metadata is missing.');
 return {p_reference:reference,p_payment:payment,p_kobo:d.amount,p_currency:d.currency,p_mode:mode,p_paid_at:d.paid_at};
}
export function paystackCheckoutUrl(url){
 return typeof url==='string'&&url===url.trim()&&/^https:\/\/checkout\.paystack\.com\/[A-Za-z0-9_-]{1,200}$/.test(url);
}
