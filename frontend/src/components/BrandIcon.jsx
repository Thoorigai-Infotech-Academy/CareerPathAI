export default function BrandIcon({
  Icon,
  AccentIcon,
  colors,
  size = 22,
  badgeSize,
  className = '',
}) {
  const [primaryColor = '#38bdf8', secondaryColor = primaryColor] = colors || [];

  return (
    <span
      className={`brand-icon${badgeSize ? ' is-badge' : ''}${className ? ` ${className}` : ''}`}
      aria-hidden="true"
      style={{ '--brand-icon-badge-size': badgeSize ? `${badgeSize}px` : undefined }}
    >
      <Icon className="brand-icon-svg" size={size} color={primaryColor} strokeWidth={2.2} />
      {AccentIcon && (
        <AccentIcon
          className="brand-icon-accent"
          size={14}
          color={secondaryColor}
          strokeWidth={2.6}
        />
      )}
    </span>
  );
}
