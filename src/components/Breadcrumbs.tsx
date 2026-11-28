import React from 'react';
import { ChevronRight } from 'lucide-react';
import { BreadcrumbItem } from '../lib/seo';

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  navigate: (route: string) => void;
}

export const Breadcrumbs: React.FC<BreadcrumbsProps> = ({ items, navigate }) => {
  if (!items || items.length === 0) return null;

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(path);
  };

  return (
    <nav aria-label="Breadcrumb" className="text-xs text-[#78716C]">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.path}-${index}`} className="inline-flex items-center gap-1.5">
              {index > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#A8A29E]" aria-hidden="true" />}
              {isLast ? (
                <span className="text-[#44403C] font-medium" aria-current="page">
                  {item.label}
                </span>
              ) : (
                <a
                  href={item.path}
                  onClick={(e) => handleLinkClick(e, item.path)}
                  className="hover:text-[#14532D] hover:underline underline-offset-2 transition-colors"
                >
                  {item.label}
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
