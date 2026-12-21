import { useEffect, useState } from 'react';
import { Feather } from 'lucide-react';

interface BirdPhotoProps {
  src: string;
  alt: string;
  className?: string;
  iconClassName?: string;
  eager?: boolean;
}

export function BirdPhoto({
  src,
  alt,
  className = '',
  iconClassName = 'w-5 h-5',
  eager = false,
}: BirdPhotoProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-[#E4D8C1] text-[#8E765B] ${className}`}
      >
        <Feather className={iconClassName} aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#E4D8C1] ${className}`}
    />
  );
}
