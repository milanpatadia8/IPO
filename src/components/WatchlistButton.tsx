import React from 'react';
import { Bookmark } from 'lucide-react';
import { useWatchlist } from '../lib/watchlist';

interface WatchlistButtonProps {
  slug: string;
  companyName?: string;
  variant?: 'icon' | 'button';
}

export const WatchlistButton: React.FC<WatchlistButtonProps> = ({
  slug,
  companyName,
  variant = 'icon',
}) => {
  const { isWatched, toggleWatchlist } = useWatchlist();
  const saved = isWatched(slug);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWatchlist(slug);
  };

  if (variant === 'button') {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${companyName || slug} from watchlist` : `Save ${companyName || slug} to watchlist`}
        className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
          saved
            ? 'bg-[#EEF6F0] border-[#B7DEC3] text-[#14532D]'
            : 'bg-white border-[#DFD6C7] text-[#1C1917] hover:bg-[#FAF4E8]'
        }`}
      >
        <Bookmark className={`w-4 h-4 ${saved ? 'fill-[#14532D] text-[#14532D]' : 'text-[#78716C]'}`} />
        <span>{saved ? 'Saved' : 'Watchlist'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={saved}
      title={saved ? 'Remove from saved IPOs' : 'Save IPO to watchlist'}
      aria-label={saved ? `Remove ${companyName || slug} from watchlist` : `Save ${companyName || slug} to watchlist`}
      className={`p-1.5 rounded-md border transition-colors shrink-0 ${
        saved
          ? 'bg-[#EEF6F0] border-[#C6E2CE] text-[#14532D]'
          : 'border-transparent text-[#A8A29E] hover:text-[#1C1917] hover:bg-[#F4EFE6]'
      }`}
    >
      <Bookmark className={`w-3.5 h-3.5 ${saved ? 'fill-[#14532D]' : ''}`} />
    </button>
  );
};
