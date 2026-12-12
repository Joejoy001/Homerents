// Self-contained helpers inlined into the n8n Code node. No npm packages required there.
export function renderInvoice(p) {
 const type=String(p.method);const fmt=new Intl.NumberFormat('en-NG',{minimumFractionDigits:2,maximumFractionDigits:2});
 const cash=value=>`NGN ${fmt.format(Number(value))}`;
 const stamp=value=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'Africa/Lagos'}).format(new Date(value));
 const ascii=value=>String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[–—]/g,'-').replace(/[^\x20-\x7e\xa0-\xff]/g,'?');
 const esc=value=>ascii(value).replace(/([\\()])/g,'\\$1');
 const lines=(value,limit,max)=>{const tokens=ascii(value).trim().split(/\s+/).flatMap(w=>w.match(new RegExp(`.{1,${limit}}`,'g'))||[]);const output=[];let line='';for(const word of tokens){if(line&&line.length+word.length+1>limit){output.push(line);line='';}line+=(line?' ':'')+word;}if(line)output.push(line);if(output.length>max){output.length=max;output[max-1]=output[max-1].slice(0,limit-3)+'...';}return output;};
 const command=[];
 const text=(x,y,size,value,bold=false,color='0.13 0.12 0.10')=>command.push(`${color} rg BT /${bold?'B':'F'} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${esc(value)}) Tj ET`);
 const wrapped=(x,y,size,value,columns,limit,bold=false)=>lines(value,columns,limit).forEach((line,i)=>text(x,y-i*(size+4),size,line,bold));
 command.push('0.99 0.97 0.93 rg 0 660 595 182 re f');
 wrapped(45,788,19,p.business?.business_name||'Homerents',35,2,true);wrapped(45,739,10,p.business?.business_address,46,3);wrapped(45,694,10,p.business?.business_email,55,2);
 text(402,788,25,'INVOICE',true);text(402,761,12,p.invoice_number,true);text(402,739,10,`Paid ${stamp(p.paid_at)}`);
 text(45,623,10,'BILLED TO',true,'0.49 0.31 0.17');wrapped(45,605,13,p.tenant_name,37,2,true);
 text(308,623,10,'PROPERTY / UNIT',true,'0.49 0.31 0.17');wrapped(308,605,12,`${p.property} / ${p.unit}`,37,2,true);
 text(45,546,10,'PERIOD COVERED (WAT)',true,'0.49 0.31 0.17');text(45,526,12,`${stamp(p.period_start)} - ${stamp(p.period_end)}`);
 text(308,546,10,'PAYMENT METHOD',true,'0.49 0.31 0.17');text(308,526,12,type==='transfer'?'Bank transfer':type==='cash'?'Cash':'Paystack');
 command.push('0.94 0.89 0.81 rg 45 468 505 29 re f');text(56,479,10,'DESCRIPTION',true);text(402,479,10,'AMOUNT (NGN)',true);
 text(56,442,12,'Rent');text(402,442,12,cash(p.rent));let bottom=409;
 if(Number(p.paystack_fee)>0){text(56,413,12,'Paystack fee');text(402,413,12,cash(p.paystack_fee));bottom=380;}
 command.push(`0.75 0.68 0.60 RG 0.7 w 45 ${bottom} m 550 ${bottom} l S`);
 text(56,bottom-26,13,'Total paid',true);text(402,bottom-26,13,cash(p.total),true);
 text(45,bottom-75,10,'TRANSACTION REFERENCE',true,'0.49 0.31 0.17');wrapped(45,bottom-94,10,p.reference,64,2);
 text(45,75,10,'This invoice confirms a recorded payment. All dates use Africa/Lagos.',false,'0.36 0.33 0.29');
 const stream=Buffer.from(command.join('\n')+'\n','latin1');
 const objects=[Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 4 0 R /B 5 0 R >> >> /Contents 6 0 R >>'),Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'),Buffer.concat([Buffer.from(`<< /Length ${stream.length} >>\nstream\n`),stream,Buffer.from('endstream')])];
 const pieces=[Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n','latin1')];let offset=pieces[0].length;const offsets=[];
 for(let i=0;i<objects.length;i++){offsets.push(offset);const object=Buffer.concat([Buffer.from(`${i+1} 0 obj\n`),objects[i],Buffer.from('\nendobj\n')]);pieces.push(object);offset+=object.length;}
 pieces.push(Buffer.from(`xref\n0 7\n0000000000 65535 f \n${offsets.map(x=>`${String(x).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`));return Buffer.concat(pieces);
}
export function invoiceEmail({from,to,number,pdf}) {
 const safe=value=>typeof value==='string'&&/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value)&&value.length<=254;
 if(!safe(from)||!safe(to)||!/^INV-\d{6,}$/.test(number))throw Error('The invoice sender, recipient or number is invalid.');
 const boundary=`homerents_attachment_${number}`;
 const attachment=pdf.toString('base64').match(/.{1,76}/g).join('\r\n');
 const raw=[`From: ${from}`,`To: ${to}`,`Subject: Homerents invoice ${number}`,'MIME-Version: 1.0',`Content-Type: multipart/mixed; boundary="${boundary}"`,'',`--${boundary}`,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: 7bit','',`Thank you for your payment. Your invoice ${number} is attached.`,'',`--${boundary}`,'Content-Type: application/pdf','Content-Transfer-Encoding: base64',`Content-Disposition: attachment; filename="${number}.pdf"`,'',attachment,`--${boundary}--`,''].join('\r\n');
 return Buffer.from(raw,'utf8').toString('base64url');
}
