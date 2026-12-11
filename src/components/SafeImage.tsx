import React, { useEffect, useState } from 'react';
import { resolveApiMediaUrl } from '../lib/apiBase';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  loading?: 'eager' | 'lazy';
  decoding?: 'async' | 'sync' | 'auto';
  fetchPriority?: 'high' | 'low' | 'auto';
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackTitle,
  loading = 'lazy',
  decoding = 'async',
  fetchPriority = 'auto',
}: SafeImageProps) {
  const [errored, setErrored] = useState(false);

  const resolvedSrc = resolveApiMediaUrl(src);

  useEffect(() => {
    setErrored(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || errored) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#FFF1F6] via-[#F8F8F8] to-[#FCE4EE] text-center p-4 select-none ${className}`}
        aria-label={alt}
      >
        <img
          src="/assets/cbj-crest.png"
          alt="CBJ Crest"
          loading="lazy"
          decoding="async"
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
      src={resolvedSrc}
      alt={alt}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={className}
    />
  );
}
