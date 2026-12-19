interface RavenLogoProps {
  className?: string;
  onClick?: () => void;
  ariaLabel?: string;
}

/**
 * Minimalist perched raven silhouette matching the custom Raven Browser identity.
 */
export function RavenLogo({
  className = 'w-8 h-8 text-white',
  onClick,
  ariaLabel = 'Raven — Domovská stránka',
}: RavenLogoProps) {
  const svg = (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={onClick ? true : undefined}
    >
      {/* Sleek perched raven silhouette facing upper-right with folded wing notch and tapered tail */}
      <path
        d="M52.5 13.8C50.2 12.2 47.4 11.4 44.6 11.7C41.4 12.1 38.9 14.1 36.8 16.5C33.4 20.4 29.8 25.1 26.2 30.2C22.4 35.6 18.6 41.2 14.4 46.8C12.8 49.0 11.5 51.3 10.6 53.3C10.3 54.0 11.1 54.6 11.7 54.2C15.9 51.5 21.1 48.2 26.5 44.3C31.9 40.4 37.3 36.0 41.0 31.2C43.7 27.7 45.2 23.7 45.9 19.8C46.1 18.6 46.5 17.6 47.4 17.0C48.8 16.0 51.2 15.8 53.4 16.2C54.1 16.3 54.5 15.5 54.0 15.0C53.6 14.5 53.1 14.2 52.5 13.8ZM35.8 29.8C32.2 33.9 27.6 38.0 22.8 41.6C21.8 42.3 20.8 41.1 21.6 40.2C26.1 35.2 30.8 29.9 34.4 25.4C35.2 24.4 36.7 25.3 36.2 26.6C36.0 27.7 36.2 29.3 35.8 29.8Z"
        fill="currentColor"
      />
      <path
        d="M27.8 45.5L23.5 51.6C23.1 52.2 23.7 53.0 24.4 52.7L30.8 49.4C31.3 49.1 31.5 48.5 31.3 47.9L30.2 44.6L27.8 45.5Z"
        fill="currentColor"
        opacity="0.92"
      />
    </svg>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className="inline-flex items-center justify-center rounded-xl transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 cursor-pointer"
      >
        {svg}
      </button>
    );
  }

  return svg;
}
