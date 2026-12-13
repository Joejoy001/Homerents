export const maxPaystackBody:number;
export function safeToken(header:unknown,secret:unknown):boolean;
export function verifyPaystackSignature(raw:Buffer,headers:{modern?:string;legacy?:string},secrets:{signingSecret?:string;legacyKey?:string},now?:number):boolean;
