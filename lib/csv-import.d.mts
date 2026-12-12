export const csvHeaders: string[];
export const csvTemplate: string;
export type ImportRow={owner_id:string;property_name:string;property_address:string;unit_label:string;unit_type:string;billing_cycle:string;amount:string;status:string;available_from:string|null};
export function parseUnitImport(source:string):ImportRow[];
