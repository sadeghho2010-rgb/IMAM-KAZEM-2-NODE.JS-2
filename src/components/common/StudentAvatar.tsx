import React, { useState, useEffect } from 'react';
import { cn } from '../../lib/utils';

interface StudentAvatarProps {
  photoUrl?: string | null;
  name?: string | null;
  className?: string;
  imgClassName?: string;
  fallback?: React.ReactNode;
  eager?: boolean;
  alt?: string;
}

/**
 * Reusable student photo avatar with automatic clean fallback when missing or failed to load.
 * Uses `eager` for printable sheets so images load cleanly before printing / PDF capture.
 */
export const StudentAvatar: React.FC<StudentAvatarProps> = ({
  photoUrl,
  name,
  className,
  imgClassName,
  fallback,
  eager = false,
  alt,
}) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    setFailedUrl(null);
  }, [photoUrl]);

  const cleanUrl = typeof photoUrl === 'string' ? photoUrl.trim() : '';
  const showImage = Boolean(cleanUrl) && failedUrl !== cleanUrl;
  const displayAlt = alt ?? (name || 'عکس طلبه');
  const initial = (name || '').trim().charAt(0) || 'ط';

  return (
    <div className={cn('overflow-hidden flex items-center justify-center shrink-0', className)}>
      {showImage ? (
        <img
          src={cleanUrl}
          alt={displayAlt}
          loading={eager ? 'eager' : 'lazy'}
          decoding={eager ? 'sync' : 'async'}
          onError={() => setFailedUrl(cleanUrl)}
          className={cn('w-full h-full object-cover', imgClassName)}
        />
      ) : (
        fallback ?? initial
      )}
    </div>
  );
};
