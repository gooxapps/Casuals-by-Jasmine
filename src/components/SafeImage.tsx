import React, { useEffect, useState } from 'react';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function SafeImage({ src, alt, className = '', fallbackTitle }: SafeImageProps) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  if (!src || errored) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#FFF1F6] via-[#F8F8F8] to-[#FCE4EE] text-center p-4 select-none ${className}`}
        aria-label={alt}
      >
        <img
          src="/assets/aistudio/image_55b8d6d3.png"
          alt="CBJ Crest"
          referrerPolicy="no-referrer"
          className="w-12 h-12 rounded-full object-contain opacity-80 mb-2"
        />
        {fallbackTitle && (
          <span className="font-editorial text-xs text-[#111111]/70 max-w-[16ch] leading-snug">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={className}
    />
  );
}
