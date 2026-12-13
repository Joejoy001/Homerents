type SettingGroup={title:string;description:string;fields:{key:string;label:string;type?:string;numeric?:boolean}[]};
export const sectionsOfSettings:SettingGroup[]=[
 {title:'Business details',description:'Shown on invoices and owner statements.',fields:[{key:'business_name',label:'Business name'},{key:'business_email',label:'Business email',type:'email'},{key:'business_address',label:'Business address'}]},
 {title:'Bank details',description:'Reference details for staff. Updating these does not move money.',fields:[{key:'bank_name',label:'Bank name'},{key:'bank_account_name',label:'Account name'},{key:'bank_account_number',label:'Account number',numeric:true}]},
 {title:'Paystack fees',description:'Rates for new Nigerian checkouts only. Existing quotes and payments do not change.',fields:[{key:'paystack_percent',label:'Percentage rate (%)',numeric:true},{key:'paystack_flat',label:'Flat fee (₦)',numeric:true},{key:'paystack_flat_waived_below',label:'Waive flat fee below (₦)',numeric:true},{key:'paystack_cap',label:'Fee cap (₦)',numeric:true}]},
];
export const financeSettingKeys=sectionsOfSettings.flatMap(group=>group.fields.map(f=>f.key));
