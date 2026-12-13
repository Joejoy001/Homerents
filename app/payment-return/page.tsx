import { ReceiptText } from 'lucide-react';
import { PublicNotice } from '@/components/public-notice';

export const metadata={title:'Payment submitted'};
export default function PaymentReturn(){
  return <PublicNotice icon={<ReceiptText size={22} />} eyebrow="HOMERENTS · PAYMENTS" title="Thank you">
    <p>We’ll email your invoice after your payment is verified. If you need help, contact your property manager.</p>
  </PublicNotice>;
}
