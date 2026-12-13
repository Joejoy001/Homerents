export function renderStatement(p){
 const money=n=>`NGN ${new Intl.NumberFormat('en-NG',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(n))}`;
 const date=s=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(`${s}T00:00:00Z`));
 const last=new Date(Date.parse(`${p.period_end}T00:00:00Z`)-86400000).toISOString().slice(0,10);
 const sanitize=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e\xa0-\xff]/g,'?').slice(0,85).replace(/([\\()])/g,'\\$1');
 const commands=['0.96 0.91 0.82 rg 0 658 595 184 re f','0.90 0.85 0.77 rg 45 437 505 32 re f'];
 const tx=(x,y,n,text,bold=false)=>commands.push(`0.14 0.12 0.10 rg BT /${bold?'B':'F'} ${n} Tf 1 0 0 1 ${x} ${y} Tm (${sanitize(text)}) Tj ET`);
 tx(45,790,18,p.business?.business_name||'Homerents',true);tx(45,759,10,p.business?.business_address||'');tx(45,738,10,p.business?.business_email||'');
 tx(45,695,23,'OWNER STATEMENT',true);tx(45,605,10,'PREPARED FOR',true);tx(45,583,15,p.owner_name,true);tx(45,533,10,'PERIOD (AFRICA/LAGOS)',true);tx(45,513,12,`${date(p.period_start)} - ${date(last)}`);
 tx(58,448,11,'Rent and deductions',true);tx(410,448,11,'AMOUNT (NGN)',true);
 tx(58,405,12,'Rent collected (excludes fees)');tx(400,405,12,money(p.rent_collected));
 tx(58,368,12,`Management commission (${Number((Number(p.commission_rate)*100).toFixed(4))}%)`);tx(400,368,12,money(p.commission_amount));
 tx(58,331,12,'Repairs fixed in this period');tx(400,331,12,money(p.repairs_total));
 commands.push('0.68 0.60 0.52 RG 0.7 w 45 305 m 550 305 l S');
 tx(58,277,14,'Amount owed for this period',true);tx(400,277,14,money(p.amount_owed),true);
 tx(45,83,10,'Owner payouts and prior balances are shown separately in the portal.');
 const stream=Buffer.from(commands.join('\n')+'\n','latin1');
 const records=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 4 0 R /B 5 0 R >> >> /Contents 6 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',`<< /Length ${stream.length} >>\nstream\n${stream.toString('latin1')}endstream`];
 const header='%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const offsets=[];let output=header;
 records.forEach((item,i)=>{offsets.push(Buffer.byteLength(output,'latin1'));output+=`${i+1} 0 obj\n${item}\nendobj\n`;});
 const xref=Buffer.byteLength(output,'latin1');output+=`xref\n0 7\n0000000000 65535 f \n${offsets.map(x=>`${String(x).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return Buffer.from(output,'latin1');
}
