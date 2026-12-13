export const maxReceiptBytes=3*1024*1024;
export function receiptImageType(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<12||bytes.length>maxReceiptBytes)return null;
 const starts=(items,at=0)=>items.every((value,i)=>bytes[at+i]===value);
 if(starts([0xff,0xd8,0xff]))return {type:'image/jpeg',extension:'jpg'};
 if(starts([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))return {type:'image/png',extension:'png'};
 if(starts([0x52,0x49,0x46,0x46])&&starts([0x57,0x45,0x42,0x50],8))return {type:'image/webp',extension:'webp'};
 return null;
}
export function receiptPathBelongsTo(path,repair){
 if(typeof path!=='string'||typeof repair!=='string'||!/^[-a-f0-9]{36}$/.test(repair))return false;
 const parts=path.split('/');return parts.length===4&&parts[0]==='repairs'&&parts[1]===repair&&/^[a-f0-9-]{36}$/.test(parts[2])&&/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(parts[3])&&path.trim()===path;
}
