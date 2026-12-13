import {createHmac,timingSafeEqual} from 'node:crypto';
export const maxPaystackBody=262144;
export function safeToken(header,secret){
 if(typeof header!=='string'||typeof secret!=='string'||secret.length<32)return false;
 const a=Buffer.from(header),b=Buffer.from(secret);return a.length===b.length&&timingSafeEqual(a,b);
}
const digestMatch=(digest,hex)=>typeof hex==='string'&&/^[a-f0-9]{128}$/.test(hex)&&timingSafeEqual(digest,Buffer.from(hex,'hex'));
export function verifyPaystackSignature(raw,{modern,legacy},{signingSecret,legacyKey},now=Math.floor(Date.now()/1000)){
 if(!Buffer.isBuffer(raw)||!raw.length||raw.length>maxPaystackBody)return false;
 if(modern!==undefined){
  if(typeof signingSecret!=='string'||!/^whsec_\S+$/.test(signingSecret)||typeof modern!=='string'||modern.length>4096)return false;
  const fields=modern.split(',').map(part=>part.trim());const timestamp=fields.filter(part=>part.startsWith('t='));
  if(timestamp.length!==1||!/^t=[1-9]\d{0,14}$/.test(timestamp[0]))return false;
  const t=timestamp[0].slice(2);if(Math.abs(now-Number(t))>300)return false;
  const digest=createHmac('sha512',signingSecret).update(t+'.').update(raw).digest();
  return fields.some(part=>{const match=/^v1=whk_[A-Za-z0-9_-]{1,128}:([a-f0-9]{128})$/.exec(part);return !!match&&digestMatch(digest,match[1]);});
 }
 return typeof legacyKey==='string'&&/^sk_(test|live)_\S+$/.test(legacyKey)&&digestMatch(createHmac('sha512',legacyKey).update(raw).digest(),legacy);
}
