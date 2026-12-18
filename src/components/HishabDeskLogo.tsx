import { useState } from 'react';
import appIconImg from '../assets/images/hishabdesk_app_icon_1797602782797.jpg';

export const SUPPORT_PHONE_RAW = '01411170955';
export const SUPPORT_PHONE_DISPLAY = '01411-170955';
export const SUPPORT_TEL_HREF = 'tel:+8801411170955';
export const SUPPORT_WHATSAPP_HREF = 'https://wa.me/8801411170955';

interface HishabDeskLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const LOGO_SIZES: Record<NonNullable<HishabDeskLogoProps['size']>, string> = {
  sm: 'w-8 h-8 rounded-lg',
  md: 'w-10 h-10 rounded-xl',
  lg: 'w-12 h-12 rounded-2xl',
  xl: 'w-16 h-16 rounded-2xl',
};

export function HishabDeskLogo({ size = 'md', className = '' }: HishabDeskLogoProps) {
  const [imgError, setImgError] = useState(false);
  const sizeClass = LOGO_SIZES[size];

  if (!imgError) {
    return (
      <img
        src={appIconImg}
        alt="HishabDesk App Icon"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} object-cover shrink-0 border border-slate-700/60 shadow-xs ${className}`}
      />
    );
  }

  return (
    <div
      aria-label="HishabDesk"
      className={`${sizeClass} shrink-0 bg-slate-900 text-white font-bold flex items-center justify-center border border-slate-700 ${className}`}
    >
      <span className="tracking-tight text-xs font-extrabold">
        H<span className="text-blue-400">D</span>
      </span>
    </div>
  );
}
