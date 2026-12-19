interface RavenWordmarkProps {
  size?: 'hero' | 'search' | 'compact';
  inverted?: boolean;
  onClick?: () => void;
}

export function RavenWordmark({ size = 'hero', inverted = false, onClick }: RavenWordmarkProps) {
  const sizeClass =
    size === 'hero'
      ? 'text-[44px] sm:text-[52px] font-semibold tracking-[-0.045em] leading-none'
      : size === 'search'
        ? 'text-[22px] font-semibold tracking-[-0.04em] leading-none'
        : 'text-[17px] font-semibold tracking-[-0.035em] leading-none';

  const colorClass = inverted
    ? 'text-white'
    : 'text-[#0F172A] dark:text-[#F8FAFC]';

  const content = (
    <span className={`font-display select-none whitespace-nowrap ${sizeClass} ${colorClass}`}>
      Raven
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label="Raven — Domovská stránka"
        className="inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/60 rounded-md transition-opacity hover:opacity-80 cursor-pointer"
      >
        {content}
      </button>
    );
  }

  return content;
}
