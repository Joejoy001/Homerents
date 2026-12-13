import { MapPin } from 'lucide-react';
import { PublicNotice } from '@/components/public-notice';

export default function NotFound(){
  return <PublicNotice icon={<MapPin size={22} />} eyebrow="HOMERENTS · PAGE NOT FOUND" title="This page isn’t available" homeLink>
    <p>The link may have changed, or you may not have access. Return to Homerents or contact your property manager if you need help.</p>
  </PublicNotice>;
}
