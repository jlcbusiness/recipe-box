import { CookingPot } from 'lucide-react';

export function RecipeWillNotTryIcon({
  className,
  size,
  iconSize = size,
  whiteFill = false,
}: {
  className: string;
  iconSize?: number;
  size: number;
  whiteFill?: boolean;
}) {
  const iconOffset = (size - iconSize) / 2;
  const crossOffset = iconSize / 12;

  return (
    <svg
      aria-hidden="true"
      className={`recipe-will-not-try-icon ${className}`}
      focusable="false"
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      xmlns="http://www.w3.org/2000/svg"
    >
      {whiteFill && (
        <CookingPot
          aria-hidden="true"
          className="recipe-will-not-try-white-underlay"
          fill="white"
          focusable="false"
          height={iconSize}
          stroke="white"
          strokeWidth={4}
          width={iconSize}
          x={iconOffset}
          y={iconOffset}
        />
      )}
      <CookingPot
        aria-hidden="true"
        className="recipe-made-pot recipe-will-not-try-pot"
        fill={whiteFill ? 'white' : undefined}
        focusable="false"
        height={iconSize}
        style={{ height: iconSize, width: iconSize }}
        strokeWidth={4 / 3}
        width={iconSize}
        x={iconOffset}
        y={iconOffset}
      />
      <text
        className="recipe-made-unavailable-x"
        dominantBaseline="central"
        fontSize={iconSize}
        textAnchor="middle"
        x={size / 2}
        y={size / 2 + crossOffset}
      >
        ✘
      </text>
    </svg>
  );
}
