export const maxReceiptBytes:number;
export function receiptImageType(bytes:Uint8Array):{type:string;extension:string}|null;
export function receiptPathBelongsTo(path:unknown,repair:string):path is string;
