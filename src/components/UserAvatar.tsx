import { useEffect, useState } from 'react';

interface UserAvatarProps {
  photoUrl?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px] rounded-lg',
  sm: 'w-8 h-8 text-xs rounded-lg',
  md: 'w-10 h-10 text-sm rounded-xl',
  lg: 'w-14 h-14 text-lg rounded-2xl',
  xl: 'w-20 h-20 text-2xl rounded-2xl',
};

function getInitials(name: string): string {
  const parts = (name || 'U')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export function UserAvatar({
  photoUrl,
  name,
  size = 'md',
  className = '',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const cleanUrl = (photoUrl || '').trim();

  useEffect(() => {
    setImgFailed(false);
  }, [cleanUrl]);

  const sizeClass = SIZE_CLASSES[size];

  if (cleanUrl && !imgFailed) {
    return (
      <img
        src={cleanUrl}
        alt={name || 'User profile'}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} object-cover shrink-0 border border-slate-200/80 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-800 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name || 'User profile'}
      className={`${sizeClass} shrink-0 flex items-center justify-center font-bold bg-gradient-to-br from-blue-600 to-slate-800 text-white border border-slate-200/40 dark:border-slate-700/60 select-none ${className}`}
    >
      {getInitials(name)}
    </div>
  );
}
