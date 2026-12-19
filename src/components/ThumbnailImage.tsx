import { Tv } from 'lucide-react';
import { useState } from 'react';

interface ThumbnailImageProps {
  src?: string;
  alt: string;
  channelName?: string;
  className?: string;
}

export function ThumbnailImage({
  src,
  alt,
  channelName,
  className = '',
}: ThumbnailImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#171D26] via-[#11161D] to-[#0D1218] text-[#64748B] ${className}`}
        aria-label={alt}
      >
        <Tv className="h-6 w-6 opacity-50 mb-1.5" aria-hidden="true" />
        {channelName && (
          <span className="max-w-[85%] truncate px-2 text-xs font-medium text-[#94A3B8]">
            {channelName}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#11161D] ${className}`}
    />
  );
}
