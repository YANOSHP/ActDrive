import React from 'react'
import { CarType } from '@/types'

export interface VehicleBodyTypeOption {
  type: CarType
  label: string
  subtitle: string
  seats: string
  examples: string
  renderImage: (selected: boolean) => React.ReactNode
}

export const VEHICLE_BODY_TYPES: VehicleBodyTypeOption[] = [
  {
    type: 'hatchback',
    label: 'Hatchback',
    subtitle: 'Compact & nimble',
    seats: '4-5 Seats',
    examples: 'Swift, i20, Baleno, Tiago',
    renderImage: (selected: boolean) => (
      <svg
        viewBox="0 0 120 60"
        className="w-full h-12 transition-transform duration-200 group-hover:scale-105"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <ellipse cx="60" cy="54" rx="46" ry="4" fill="rgba(20, 34, 22, 0.12)" />
        {/* Hatchback body */}
        <path
          d="M18 42 L22 34 Q28 26 38 23 L62 21 Q72 21 82 28 L98 33 Q104 36 104 43 L16 43 Z"
          fill={selected ? '#daf83c' : '#ffffff'}
          stroke="#142216"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Roof & Window cabin */}
        <path
          d="M36 24 L52 14 Q66 14 74 15 L86 28 L36 24 Z"
          fill={selected ? '#c2e420' : '#dff3e3'}
          stroke="#142216"
          strokeWidth="2"
        />
        {/* Glass tint */}
        <path
          d="M40 23 L53 16 L65 16 L65 23 Z"
          fill="rgba(20, 34, 22, 0.45)"
        />
        <path
          d="M68 16 L74 16 L83 26 L68 23 Z"
          fill="rgba(20, 34, 22, 0.45)"
        />
        {/* Headlight */}
        <path d="M98 35 L103 36 L100 40 Z" fill="#ffd54f" />
        {/* Taillight */}
        <path d="M18 36 L21 35 L20 40 Z" fill="#e53935" />
        {/* Wheels */}
        <circle cx="34" cy="45" r="9" fill="#142216" />
        <circle cx="34" cy="45" r="4.5" fill="#f0faf3" stroke="#142216" strokeWidth="1.5" />
        <circle cx="86" cy="45" r="9" fill="#142216" />
        <circle cx="86" cy="45" r="4.5" fill="#f0faf3" stroke="#142216" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    type: 'sedan',
    label: 'Sedan',
    subtitle: 'Classic elegance',
    seats: '5 Seats',
    examples: 'City, Verna, Dzire, Ciaz',
    renderImage: (selected: boolean) => (
      <svg
        viewBox="0 0 120 60"
        className="w-full h-12 transition-transform duration-200 group-hover:scale-105"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <ellipse cx="60" cy="54" rx="50" ry="4" fill="rgba(20, 34, 22, 0.12)" />
        {/* Sedan 3-box body */}
        <path
          d="M10 43 L14 36 L26 34 L38 24 Q48 15 62 15 Q76 15 84 24 L96 34 L108 36 L112 43 Z"
          fill={selected ? '#daf83c' : '#ffffff'}
          stroke="#142216"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Windows */}
        <path
          d="M40 23 L48 17 L62 17 L62 23 Z"
          fill="rgba(20, 34, 22, 0.5)"
        />
        <path
          d="M66 17 L78 17 L86 25 L66 23 Z"
          fill="rgba(20, 34, 22, 0.5)"
        />
        {/* Lights */}
        <path d="M107 36 L111 37 L108 41 Z" fill="#ffd54f" />
        <path d="M11 37 L14 36 L13 41 Z" fill="#e53935" />
        {/* Wheels */}
        <circle cx="30" cy="45" r="9" fill="#142216" />
        <circle cx="30" cy="45" r="4.5" fill="#f0faf3" stroke="#142216" strokeWidth="1.5" />
        <circle cx="90" cy="45" r="9" fill="#142216" />
        <circle cx="90" cy="45" r="4.5" fill="#f0faf3" stroke="#142216" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    type: 'suv',
    label: 'SUV',
    subtitle: 'Power & high clearance',
    seats: '5-7 Seats',
    examples: 'Creta, Nexon, Brezza, Thar',
    renderImage: (selected: boolean) => (
      <svg
        viewBox="0 0 120 60"
        className="w-full h-12 transition-transform duration-200 group-hover:scale-105"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <ellipse cx="60" cy="55" rx="50" ry="4.5" fill="rgba(20, 34, 22, 0.12)" />
        {/* Roof rail */}
        <path d="M38 12 L84 12" stroke="#142216" strokeWidth="2.5" strokeLinecap="round" />
        {/* Tall SUV body */}
        <path
          d="M12 43 L16 32 L34 30 L40 16 Q46 14 62 14 L86 14 Q92 18 96 30 L108 34 L110 43 Z"
          fill={selected ? '#daf83c' : '#ffffff'}
          stroke="#142216"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Windows */}
        <path d="M42 20 L58 17 L58 28 L38 28 Z" fill="rgba(20, 34, 22, 0.55)" />
        <path d="M62 17 L82 17 L88 28 L62 28 Z" fill="rgba(20, 34, 22, 0.55)" />
        {/* Front light */}
        <path d="M106 34 L110 35 L108 39 Z" fill="#ffd54f" />
        {/* Big Off-road wheels */}
        <circle cx="30" cy="45" r="10.5" fill="#142216" />
        <circle cx="30" cy="45" r="5" fill="#f0faf3" stroke="#142216" strokeWidth="1.5" />
        <circle cx="90" cy="45" r="10.5" fill="#142216" />
        <circle cx="90" cy="45" r="5" fill="#f0faf3" stroke="#142216" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    type: 'muv',
    label: 'MUV / MPV',
    subtitle: 'Spacious family carrier',
    seats: '6-8 Seats',
    examples: 'Innova, Ertiga, Carens, Triber',
    renderImage: (selected: boolean) => (
      <svg
        viewBox="0 0 120 60"
        className="w-full h-12 transition-transform duration-200 group-hover:scale-105"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <ellipse cx="60" cy="54" rx="52" ry="4" fill="rgba(20, 34, 22, 0.12)" />
        {/* Extended 3-row body */}
        <path
          d="M10 43 L12 28 L24 22 L40 15 L78 15 L98 28 L110 34 L112 43 Z"
          fill={selected ? '#daf83c' : '#ffffff'}
          stroke="#142216"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Three row windows */}
        <path d="M26 23 L38 18 L50 18 L50 28 L24 28 Z" fill="rgba(20, 34, 22, 0.5)" />
        <path d="M54 18 L72 18 L72 28 L54 28 Z" fill="rgba(20, 34, 22, 0.5)" />
        <path d="M76 18 L86 22 L94 28 L76 28 Z" fill="rgba(20, 34, 22, 0.5)" />
        {/* Headlight */}
        <path d="M108 34 L112 35 L110 39 Z" fill="#ffd54f" />
        {/* Wheels */}
        <circle cx="28" cy="45" r="9.5" fill="#142216" />
        <circle cx="28" cy="45" r="4.5" fill="#f0faf3" stroke="#142216" strokeWidth="1.5" />
        <circle cx="92" cy="45" r="9.5" fill="#142216" />
        <circle cx="92" cy="45" r="4.5" fill="#f0faf3" stroke="#142216" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    type: 'luxury',
    label: 'Luxury',
    subtitle: 'Premium executive ride',
    seats: '4-5 Seats',
    examples: 'Mercedes, BMW, Audi, Lexus',
    renderImage: (selected: boolean) => (
      <svg
        viewBox="0 0 120 60"
        className="w-full h-12 transition-transform duration-200 group-hover:scale-105"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <ellipse cx="60" cy="54" rx="52" ry="4" fill="rgba(20, 34, 22, 0.14)" />
        {/* Low-slung Luxury aerodynamic body */}
        <path
          d="M8 43 L12 37 L28 34 L44 20 Q56 13 72 13 Q88 13 96 24 L108 34 L114 43 Z"
          fill={selected ? '#daf83c' : 'linear-gradient(135deg, #ffffff 0%, #edf4ef 100%)'}
          stroke="#142216"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Tinted panoramic cabin */}
        <path
          d="M45 20 Q56 15 72 15 Q84 15 92 23 L94 26 L42 26 Z"
          fill="rgba(20, 34, 22, 0.65)"
          stroke="#142216"
          strokeWidth="1.5"
        />
        {/* Chrome trim accent line */}
        <path d="M30 35 L106 35" stroke={selected ? '#142216' : '#c2dbca'} strokeWidth="1.5" />
        {/* Sleek LED Matrix headlights */}
        <path d="M109 34 L114 36 L111 39 Z" fill="#64b5f6" />
        <path d="M9 37 L12 36 L11 40 Z" fill="#e53935" />
        {/* Premium multi-spoke wheels */}
        <circle cx="28" cy="45" r="9" fill="#142216" />
        <circle cx="28" cy="45" r="4.5" fill="#f0faf3" stroke="#142216" strokeWidth="2" />
        <circle cx="92" cy="45" r="9" fill="#142216" />
        <circle cx="92" cy="45" r="4.5" fill="#f0faf3" stroke="#142216" strokeWidth="2" />
      </svg>
    ),
  },
  {
    type: 'crossover',
    label: 'Crossover',
    subtitle: 'Urban & versatile',
    seats: '5 Seats',
    examples: 'Fronx, Punch, Kiger, Venue',
    renderImage: (selected: boolean) => (
      <svg
        viewBox="0 0 120 60"
        className="w-full h-12 transition-transform duration-200 group-hover:scale-105"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <ellipse cx="60" cy="54" rx="48" ry="4" fill="rgba(20, 34, 22, 0.12)" />
        {/* Crossover sporty stance */}
        <path
          d="M14 43 L18 32 L32 28 L44 17 Q54 15 68 15 L80 16 L94 28 L106 34 L108 43 Z"
          fill={selected ? '#daf83c' : '#ffffff'}
          stroke="#142216"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Windows */}
        <path d="M42 20 L58 17 L58 26 L34 26 Z" fill="rgba(20, 34, 22, 0.5)" />
        <path d="M62 17 L78 17 L88 26 L62 26 Z" fill="rgba(20, 34, 22, 0.5)" />
        {/* Wheels */}
        <circle cx="32" cy="45" r="9.5" fill="#142216" />
        <circle cx="32" cy="45" r="4.5" fill="#f0faf3" stroke="#142216" strokeWidth="1.5" />
        <circle cx="88" cy="45" r="9.5" fill="#142216" />
        <circle cx="88" cy="45" r="4.5" fill="#f0faf3" stroke="#142216" strokeWidth="1.5" />
      </svg>
    ),
  },
]
