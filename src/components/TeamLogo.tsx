import { useEffect, useState } from 'react';
import { getTeamLogoUrl } from '../types/liveFeed';

interface TeamLogoProps {
  name: string;
  images?: string[];
  directUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
}

function getInitials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-5 h-5 text-[9px]',
  md: 'w-7 h-7 text-[10px]',
  lg: 'w-11 h-11 text-xs',
};

export function TeamLogo({ name, images, directUrl, size = 'sm' }: TeamLogoProps) {
  const url = directUrl || getTeamLogoUrl(images);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  const sizeClass = SIZE_CLASSES[size];

  if (!url || failed) {
    return (
      <span
        aria-hidden="true"
        className={`${sizeClass} inline-flex items-center justify-center rounded-full bg-blue-50 dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 font-mono font-semibold text-blue-700 dark:text-sky-300 shrink-0 select-none`}
      >
        {getInitials(name)}
      </span>
    );
  }

  return (
    <img
      src={url}
      alt={`Logo ${name}`}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`${sizeClass} object-contain shrink-0 select-none`}
    />
  );
}
