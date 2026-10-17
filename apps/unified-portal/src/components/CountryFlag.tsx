'use client';

import React from 'react';

interface CountryFlagProps {
  code: string;
  country?: string;
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'custom';
  shape?: 'rounded' | 'circle' | 'flat' | 'square';
}

const SIZE_MAP: Record<string, { width: number; height: number; class: string }> = {
  xs: { width: 16, height: 12, class: 'w-4 h-3 text-[10px]' },
  sm: { width: 20, height: 15, class: 'w-5 h-3.5 text-xs' },
  md: { width: 28, height: 20, class: 'w-7 h-5 text-sm' },
  lg: { width: 36, height: 26, class: 'w-9 h-6 text-base' },
  xl: { width: 44, height: 32, class: 'w-11 h-8 text-lg' },
  '2xl': { width: 56, height: 40, class: 'w-14 h-10 text-xl' },
  custom: { width: 32, height: 24, class: '' },
};

/**
 * High-fidelity vector SVG flags for all popular courier routes.
 * Works 100% reliably across Windows, macOS, Linux, iOS, and Android
 * without relying on Windows emoji glyph fallbacks (which render as text letters).
 */
export function renderSvgFlag(countryCode: string) {
  const code = (countryCode || '').toUpperCase().trim();

  switch (code) {
    case 'US':
    case 'USA':
      return (
        <svg viewBox="0 0 7410 3900" className="w-full h-full object-cover">
          <rect width="7410" height="3900" fill="#B22234" />
          <path d="M0,450H7410M0,1050H7410M0,1650H7410M0,2250H7410M0,2850H7410M0,3450H7410" stroke="#FFFFFF" strokeWidth="300" />
          <rect width="2964" height="2100" fill="#3C3B6E" />
          <g fill="#FFFFFF">
            <g id="us-star-row-6">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <polygon
                  key={i}
                  points="163.5,0 214,155 376,155 245,251 295,406 163.5,310 32,406 82,251 -49,155 113,155"
                  transform={`translate(${247 + i * 494}, 175) scale(0.35)`}
                />
              ))}
            </g>
            <g id="us-star-row-5" transform="translate(247, 175)">
              {[0, 1, 2, 3, 4].map((i) => (
                <polygon
                  key={i}
                  points="163.5,0 214,155 376,155 245,251 295,406 163.5,310 32,406 82,251 -49,155 113,155"
                  transform={`translate(${247 + i * 494}, 175) scale(0.35)`}
                />
              ))}
            </g>
            <use href="#us-star-row-6" y="350" />
            <use href="#us-star-row-5" y="350" />
            <use href="#us-star-row-6" y="700" />
            <use href="#us-star-row-5" y="700" />
            <use href="#us-star-row-6" y="1050" />
            <use href="#us-star-row-5" y="1050" />
            <use href="#us-star-row-6" y="1400" />
          </g>
        </svg>
      );

    case 'GB':
    case 'UK':
      return (
        <svg viewBox="0 0 60 30" className="w-full h-full object-cover">
          <clipPath id="gb-clip">
            <path d="M0,0 v30 h60 v-30 z" />
          </clipPath>
          <clipPath id="gb-diag">
            <path d="M0,0 L60,30 M60,0 L0,30" />
          </clipPath>
          <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
          <path d="M0,0 L60,30 M60,0 L0,30" stroke="#FFFFFF" strokeWidth="6" />
          <path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#gb-clip)" stroke="#C8102E" strokeWidth="4" />
          <path d="M30,0 v30 M0,15 h60" stroke="#FFFFFF" strokeWidth="10" />
          <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
        </svg>
      );

    case 'AE':
    case 'UAE':
      return (
        <svg viewBox="0 0 1200 600" className="w-full h-full object-cover">
          <rect width="1200" height="200" fill="#00732F" />
          <rect y="200" width="1200" height="200" fill="#FFFFFF" />
          <rect y="400" width="1200" height="200" fill="#000000" />
          <rect width="300" height="600" fill="#FF0000" />
        </svg>
      );

    case 'CA':
      return (
        <svg viewBox="0 0 1000 500" className="w-full h-full object-cover">
          <rect width="250" height="500" fill="#FF0000" />
          <rect x="250" width="500" height="500" fill="#FFFFFF" />
          <rect x="750" width="250" height="500" fill="#FF0000" />
          {/* Stylized Maple Leaf */}
          <path
            d="M500,75 L525,185 L565,160 L545,225 L610,215 L590,270 L635,310 L560,345 L565,365 L515,355 L520,425 L480,425 L485,355 L435,365 L440,345 L365,310 L410,270 L390,215 L455,225 L435,160 L475,185 Z"
            fill="#FF0000"
          />
        </svg>
      );

    case 'AU':
      return (
        <svg viewBox="0 0 1200 600" className="w-full h-full object-cover">
          <rect width="1200" height="600" fill="#00008B" />
          {/* Union Jack Canton */}
          <g>
            <clipPath id="au-canton">
              <rect width="600" height="300" />
            </clipPath>
            <g clipPath="url(#au-canton)">
              <path d="M0,0 L600,300 M600,0 L0,300" stroke="#FFFFFF" strokeWidth="60" />
              <path d="M0,0 L600,300 M600,0 L0,300" stroke="#CC0000" strokeWidth="40" />
              <path d="M300,0 v300 M0,150 h600" stroke="#FFFFFF" strokeWidth="100" />
              <path d="M300,0 v300 M0,150 h600" stroke="#CC0000" strokeWidth="60" />
            </g>
          </g>
          {/* Commonwealth Star */}
          <polygon
            points="300,390 320,440 370,445 330,480 345,530 300,500 255,530 270,480 230,445 280,440"
            fill="#FFFFFF"
          />
          {/* Southern Cross */}
          <g fill="#FFFFFF">
            {/* Alpha Crucis */}
            <polygon points="900,490 907,510 927,510 911,524 917,544 900,532 883,544 889,524 873,510 893,510" transform="scale(0.8) translate(220,120)" />
            {/* Beta Crucis */}
            <polygon points="750,280 757,300 777,300 761,314 767,334 750,322 733,334 739,314 723,300 743,300" transform="scale(0.8) translate(180,60)" />
            {/* Gamma Crucis */}
            <polygon points="900,120 907,140 927,140 911,154 917,174 900,162 883,174 889,154 873,140 893,140" transform="scale(0.8) translate(220,20)" />
            {/* Delta Crucis */}
            <polygon points="1020,250 1027,270 1047,270 1031,284 1037,304 1020,292 1003,304 1009,284 993,270 1013,270" transform="scale(0.8) translate(250,55)" />
            {/* Epsilon Crucis */}
            <polygon points="950,340 955,355 970,355 958,365 962,380 950,371 938,380 942,365 930,355 945,355" transform="scale(0.7) translate(400,140)" />
          </g>
        </svg>
      );

    case 'DE':
      return (
        <svg viewBox="0 0 5 3" className="w-full h-full object-cover">
          <rect id="de-black" width="5" height="1" fill="#000000" />
          <rect id="de-red" y="1" width="5" height="1" fill="#DD0000" />
          <rect id="de-gold" y="2" width="5" height="1" fill="#FFCE00" />
        </svg>
      );

    case 'SG':
      return (
        <svg viewBox="0 0 720 480" className="w-full h-full object-cover">
          <rect width="720" height="240" fill="#ED2939" />
          <rect y="240" width="720" height="240" fill="#FFFFFF" />
          <g fill="#FFFFFF" transform="translate(140, 120)">
            <path d="M 0,-70 A 70,70 0 0,0 0,70 A 58,58 0 0,1 0,-70 Z" />
            <g transform="translate(30, 0) scale(0.65)">
              <polygon points="0,-35 8,-11 33,-11 13,4 21,28 0,14 -21,28 -13,4 -33,-11 -8,-11" transform="translate(0, -32)" />
              <polygon points="0,-35 8,-11 33,-11 13,4 21,28 0,14 -21,28 -13,4 -33,-11 -8,-11" transform="translate(30, -10)" />
              <polygon points="0,-35 8,-11 33,-11 13,4 21,28 0,14 -21,28 -13,4 -33,-11 -8,-11" transform="translate(19, 25)" />
              <polygon points="0,-35 8,-11 33,-11 13,4 21,28 0,14 -21,28 -13,4 -33,-11 -8,-11" transform="translate(-19, 25)" />
              <polygon points="0,-35 8,-11 33,-11 13,4 21,28 0,14 -21,28 -13,4 -33,-11 -8,-11" transform="translate(-30, -10)" />
            </g>
          </g>
        </svg>
      );

    case 'IN':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="900" height="200" fill="#FF9933" />
          <rect y="200" width="900" height="200" fill="#FFFFFF" />
          <rect y="400" width="900" height="200" fill="#138808" />
          <circle cx="450" cy="300" r="65" fill="none" stroke="#000080" strokeWidth="6" />
          <circle cx="450" cy="300" r="14" fill="#000080" />
          <g stroke="#000080" strokeWidth="2.5">
            {[...Array(24)].map((_, i) => (
              <line
                key={i}
                x1="450"
                y1="300"
                x2="450"
                y2="238"
                transform={`rotate(${i * 15} 450 300)`}
              />
            ))}
          </g>
        </svg>
      );

    case 'FR':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="300" height="600" fill="#002395" />
          <rect x="300" width="300" height="600" fill="#FFFFFF" />
          <rect x="600" width="300" height="600" fill="#ED2939" />
        </svg>
      );

    case 'IT':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="300" height="600" fill="#009246" />
          <rect x="300" width="300" height="600" fill="#FFFFFF" />
          <rect x="600" width="300" height="600" fill="#CE2B37" />
        </svg>
      );

    case 'JP':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="900" height="600" fill="#FFFFFF" />
          <circle cx="450" cy="300" r="180" fill="#BC002D" />
        </svg>
      );

    case 'SA':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="900" height="600" fill="#006C35" />
          <path
            d="M250,380 h400 v10 h-400 z M300,360 L240,385 L300,410 Z"
            fill="#FFFFFF"
          />
          <text
            x="450"
            y="300"
            fontSize="72"
            fontWeight="bold"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="sans-serif"
          >
            لا إله إلا الله
          </text>
        </svg>
      );

    case 'NZ':
      return (
        <svg viewBox="0 0 1200 600" className="w-full h-full object-cover">
          <rect width="1200" height="600" fill="#00247D" />
          {/* Union Jack */}
          <g>
            <clipPath id="nz-canton">
              <rect width="600" height="300" />
            </clipPath>
            <g clipPath="url(#nz-canton)">
              <path d="M0,0 L600,300 M600,0 L0,300" stroke="#FFFFFF" strokeWidth="60" />
              <path d="M0,0 L600,300 M600,0 L0,300" stroke="#CC0000" strokeWidth="40" />
              <path d="M300,0 v300 M0,150 h600" stroke="#FFFFFF" strokeWidth="100" />
              <path d="M300,0 v300 M0,150 h600" stroke="#CC0000" strokeWidth="60" />
            </g>
          </g>
          {/* 4 Red Stars with White Border */}
          <g fill="#CC0000" stroke="#FFFFFF" strokeWidth="8">
            <polygon points="900,120 907,140 927,140 911,154 917,174 900,162 883,174 889,154 873,140 893,140" transform="scale(0.9) translate(100,20)" />
            <polygon points="1020,220 1027,240 1047,240 1031,254 1037,274 1020,262 1003,274 1009,254 993,240 1013,240" transform="scale(0.9) translate(110,30)" />
            <polygon points="900,440 907,460 927,460 911,474 917,494 900,482 883,494 889,474 873,460 893,460" transform="scale(0.9) translate(100,50)" />
            <polygon points="780,260 787,280 807,280 791,294 797,314 780,302 763,314 769,294 753,280 773,280" transform="scale(0.85) translate(130,50)" />
          </g>
        </svg>
      );

    case 'MY':
      return (
        <svg viewBox="0 0 1400 700" className="w-full h-full object-cover">
          <rect width="1400" height="700" fill="#CC0000" />
          {[1, 3, 5, 7, 9, 11, 13].map((i) => (
            <rect key={i} y={i * 50} width="1400" height="50" fill="#FFFFFF" />
          ))}
          <rect width="700" height="400" fill="#000066" />
          <circle cx="330" cy="200" r="130" fill="#FFCC00" />
          <circle cx="365" cy="200" r="115" fill="#000066" />
          <polygon
            points="480,200 440,215 470,240 430,245 445,280 410,265 410,305 385,275 370,310 355,275 330,305 330,265 295,280 310,245 270,240 300,215 260,200 300,185 270,160 310,155 295,120 330,135 330,95 355,125 370,90 385,125 410,95 410,135 445,120 430,155 470,160 440,185"
            fill="#FFCC00"
          />
        </svg>
      );

    case 'NL':
      return (
        <svg viewBox="0 0 9 6" className="w-full h-full object-cover">
          <rect width="9" height="2" fill="#AE1C28" />
          <rect y="2" width="9" height="2" fill="#FFFFFF" />
          <rect y="4" width="9" height="2" fill="#21468B" />
        </svg>
      );

    case 'ES':
      return (
        <svg viewBox="0 0 750 500" className="w-full h-full object-cover">
          <rect width="750" height="125" fill="#AA151B" />
          <rect y="125" width="750" height="250" fill="#F1BF00" />
          <rect y="375" width="750" height="125" fill="#AA151B" />
          <circle cx="200" cy="250" r="45" fill="#AA151B" opacity="0.3" />
        </svg>
      );

    case 'CH':
      return (
        <svg viewBox="0 0 500 500" className="w-full h-full object-cover">
          <rect width="500" height="500" fill="#D52B1E" />
          <rect x="200" y="100" width="100" height="300" fill="#FFFFFF" />
          <rect x="100" y="200" width="300" height="100" fill="#FFFFFF" />
        </svg>
      );

    case 'TH':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="900" height="100" fill="#A51931" />
          <rect y="100" width="900" height="100" fill="#F4F5F8" />
          <rect y="200" width="900" height="200" fill="#2D2A4A" />
          <rect y="400" width="900" height="100" fill="#F4F5F8" />
          <rect y="500" width="900" height="100" fill="#A51931" />
        </svg>
      );

    case 'ID':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="900" height="300" fill="#FF0000" />
          <rect y="300" width="900" height="300" fill="#FFFFFF" />
        </svg>
      );

    case 'KR':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="900" height="600" fill="#FFFFFF" />
          <circle cx="450" cy="300" r="140" fill="#CD2E3A" />
          <path d="M450,160 A 70,70 0 0,0 450,300 A 70,70 0 0,1 450,440 A 140,140 0 0,1 450,160 Z" fill="#0047A0" />
        </svg>
      );

    case 'BH':
      return (
        <svg viewBox="0 0 900 540" className="w-full h-full object-cover">
          <rect width="900" height="540" fill="#CE1126" />
          <polygon
            points="0,0 270,0 360,54 270,108 360,162 270,216 360,270 270,324 360,378 270,432 360,486 270,540 0,540"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'QA':
      return (
        <svg viewBox="0 0 1000 500" className="w-full h-full object-cover">
          <rect width="1000" height="500" fill="#8A1538" />
          <polygon
            points="0,0 280,0 360,27.7 280,55.5 360,83.3 280,111.1 360,138.8 280,166.6 360,194.4 280,222.2 360,250 280,277.7 360,305.5 280,333.3 360,361.1 280,388.8 360,416.6 280,444.4 360,472.2 280,500 0,500"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'KW':
      return (
        <svg viewBox="0 0 1200 600" className="w-full h-full object-cover">
          <rect width="1200" height="200" fill="#007A3D" />
          <rect y="200" width="1200" height="200" fill="#FFFFFF" />
          <rect y="400" width="1200" height="200" fill="#CE1126" />
          <polygon points="0,0 300,200 300,400 0,600" fill="#000000" />
        </svg>
      );

    case 'BE':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="300" height="600" fill="#000000" />
          <rect x="300" width="300" height="600" fill="#FDDA24" />
          <rect x="600" width="300" height="600" fill="#EF3340" />
        </svg>
      );

    case 'BR':
      return (
        <svg viewBox="0 0 1000 700" className="w-full h-full object-cover">
          <rect width="1000" height="700" fill="#009C3B" />
          <polygon points="500,70 930,350 500,630 70,350" fill="#FFDF00" />
          <circle cx="500" cy="350" r="160" fill="#002776" />
        </svg>
      );

    case 'KE':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="900" height="170" fill="#000000" />
          <rect y="170" width="900" height="30" fill="#FFFFFF" />
          <rect y="200" width="900" height="200" fill="#990000" />
          <rect y="400" width="900" height="30" fill="#FFFFFF" />
          <rect y="430" width="900" height="170" fill="#006600" />
        </svg>
      );

    case 'OM':
      return (
        <svg viewBox="0 0 1200 600" className="w-full h-full object-cover">
          <rect width="1200" height="200" fill="#FFFFFF" />
          <rect y="200" width="1200" height="200" fill="#DB161B" />
          <rect y="400" width="1200" height="200" fill="#008000" />
          <rect width="300" height="600" fill="#DB161B" />
        </svg>
      );

    case 'ZA':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="900" height="300" fill="#E03C31" />
          <rect y="300" width="900" height="300" fill="#001489" />
          <polygon points="0,0 450,300 0,600" fill="#000000" />
          <path d="M0,0 L450,300 L0,600" stroke="#FFB81C" strokeWidth="50" fill="none" />
          <path d="M0,70 L345,300 L0,530" fill="#000000" />
          <path d="M0,200 L400,200 L900,200 M0,400 L400,400 L900,400" stroke="#FFFFFF" strokeWidth="30" fill="none" />
          <path d="M0,250 L450,250 L900,250 M0,350 L450,350 L900,350" stroke="#007749" strokeWidth="60" fill="none" />
        </svg>
      );

    case 'SE':
      return (
        <svg viewBox="0 0 1600 1000" className="w-full h-full object-cover">
          <rect width="1600" height="1000" fill="#006AA7" />
          <rect x="500" width="200" height="1000" fill="#FECC00" />
          <rect y="400" width="1600" height="200" fill="#FECC00" />
        </svg>
      );

    case 'CN':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="900" height="600" fill="#EE1C25" />
          <polygon points="150,90 168,144 225,144 179,178 196,232 150,198 104,232 121,178 75,144 132,144" fill="#FFFF00" />
        </svg>
      );

    case 'HK':
      return (
        <svg viewBox="0 0 900 600" className="w-full h-full object-cover">
          <rect width="900" height="600" fill="#EC1B2E" />
          <circle cx="450" cy="300" r="140" fill="none" stroke="#FFFFFF" strokeWidth="12" />
        </svg>
      );

    default:
      return (
        <div className="w-full h-full bg-slate-200 text-slate-700 flex items-center justify-center font-medium">
          {code.slice(0, 2)}
        </div>
      );
  }
}

export default function CountryFlag({
  code,
  country,
  className = '',
  size = 'md',
  shape = 'rounded',
}: CountryFlagProps) {
  const sizeConfig = SIZE_MAP[size] || SIZE_MAP.md;

  const shapeClass = 'overflow-hidden';

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 border border-black/10 shadow-xs select-none ${sizeConfig.class} ${shapeClass} ${className}`}
      style={{
        width: size === 'custom' ? undefined : sizeConfig.width,
        height: size === 'custom' ? undefined : sizeConfig.height,
        aspectRatio: '4 / 3',
      }}
      title={country || code}
      aria-label={`${country || code} Flag`}
    >
      {renderSvgFlag(code)}
    </span>
  );
}
