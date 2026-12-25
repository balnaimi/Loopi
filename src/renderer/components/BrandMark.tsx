import { useId } from 'react';

export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 512 512"
      role="img"
      aria-label="Loopi"
    >
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#152232" />
          <stop offset="0.55" stopColor="#0d1721" />
          <stop offset="1" stopColor="#070d13" />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="0.25" cy="0.12" r="0.85">
          <stop offset="0" stopColor="#b6f36a" stopOpacity="0.22" />
          <stop offset="0.55" stopColor="#5eead4" stopOpacity="0.05" />
          <stop offset="1" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-ring`} x1="0.15" y1="0.1" x2="0.88" y2="0.9">
          <stop offset="0" stopColor="#d7ff91" />
          <stop offset="0.42" stopColor="#b6f36a" />
          <stop offset="1" stopColor="#53d7cb" />
        </linearGradient>
        <linearGradient id={`${id}-bars`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#b7d8e3" />
        </linearGradient>
      </defs>
      <rect x="14" y="14" width="484" height="484" rx="120" fill={`url(#${id}-bg)`} />
      <rect x="14" y="14" width="484" height="484" rx="120" fill={`url(#${id}-glow)`} />
      <rect
        x="15"
        y="15"
        width="482"
        height="482"
        rx="119"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.09"
        strokeWidth="2"
      />
      <path
        d="M 398.7 209.6 A 150 150 0 1 1 321.8 121.2"
        fill="none"
        stroke={`url(#${id}-ring)`}
        strokeWidth="34"
        strokeLinecap="round"
      />
      <path
        d="M 325.9 85.4 L 367.5 147.0 L 296.1 146.5 Z"
        fill={`url(#${id}-ring)`}
        stroke={`url(#${id}-ring)`}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <g fill={`url(#${id}-bars)`}>
        <rect x="184" y="228" width="22" height="56" rx="11" />
        <rect x="213" y="203" width="22" height="106" rx="11" />
        <rect x="242" y="176" width="22" height="160" rx="11" />
        <rect x="271" y="201" width="22" height="110" rx="11" />
        <rect x="300" y="226" width="22" height="60" rx="11" />
      </g>
    </svg>
  );
}
