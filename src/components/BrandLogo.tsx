interface BrandLogoProps {
  onClick?: () => void;
  className?: string;
  responsiveShort?: boolean;
}

export function BrandLogo({
  onClick,
  className = '',
  responsiveShort = false,
}: BrandLogoProps) {
  const baseClassName = `flex min-h-[40px] min-w-0 max-w-full items-center overflow-hidden text-left font-editorial text-lg font-semibold tracking-tight text-[#141923] sm:min-h-[44px] ${className}`;
  const label = responsiveShort ? (
    <>
      EduMentor<span className="hidden sm:inline"> AI</span>
    </>
  ) : (
    'EduMentor AI'
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-label="EduMentor AI" className={baseClassName}>
        <span className="block truncate whitespace-nowrap text-ellipsis">{label}</span>
      </button>
    );
  }

  return (
    <span aria-label="EduMentor AI" className={baseClassName}>
      <span className="block truncate whitespace-nowrap text-ellipsis">{label}</span>
    </span>
  );
}
