export function paystackEvent(raw:Buffer):{action:'ignore'}|{action:'verify';reference:string};
export function verifiedCharge(api:unknown,reference:string,mode:string):{p_reference:string;p_payment:string;p_kobo:number;p_currency:string;p_mode:string;p_paid_at:string};
export function paystackCheckoutUrl(url:unknown):url is string;
