import React from 'react'
import { CarType } from '@/types'

export interface VehicleBodyTypeOption {
  type: CarType
  label: string
  subtitle: string
  seats: string
  examples: string
  imageSrc: string
  renderImage: (selected: boolean) => React.ReactNode
}

export const VEHICLE_BODY_TYPES: VehicleBodyTypeOption[] = [
  {
    type: 'micro',
    label: 'Micro',
    subtitle: 'Ultra-compact city car',
    seats: '2-4 Seats',
    examples: 'Smart Fortwo, Comet EV, Nano',
    imageSrc: '/images/cars/micro.png',
    renderImage: () => (
      <img
        src="/images/cars/micro.png"
        alt="Micro Car"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'hatchback',
    label: 'Hatchback',
    subtitle: 'Compact & agile',
    seats: '4-5 Seats',
    examples: 'Polo, Swift, i20, Baleno, Tiago',
    imageSrc: '/images/cars/hatchback.png',
    renderImage: () => (
      <img
        src="/images/cars/hatchback.png"
        alt="Hatchback"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'crossover',
    label: 'Crossover',
    subtitle: 'Urban & high ground clearance',
    seats: '5 Seats',
    examples: 'Creta, Seltos, Grand Vitara, Fronx',
    imageSrc: '/images/cars/crossover.png',
    renderImage: () => (
      <img
        src="/images/cars/crossover.png"
        alt="Crossover"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'sedan',
    label: 'Sedan',
    subtitle: 'Classic elegance & boot space',
    seats: '5 Seats',
    examples: 'City, Verna, Dzire, Slavia, Ciaz',
    imageSrc: '/images/cars/sedan.png',
    renderImage: () => (
      <img
        src="/images/cars/sedan.png"
        alt="Sedan"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'coupe',
    label: 'Coupe',
    subtitle: 'Sporty aerodynamic styling',
    seats: '2-4 Seats',
    examples: 'BMW 4 Series, Mercedes C-Coupe, Audi A5',
    imageSrc: '/images/cars/coupe.png',
    renderImage: () => (
      <img
        src="/images/cars/coupe.png"
        alt="Coupe"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'coupe_suv',
    label: 'Coupe SUV',
    subtitle: 'Sloping roofline with SUV stance',
    seats: '5 Seats',
    examples: 'BMW X4, Mercedes GLC Coupe, Tata Curvv',
    imageSrc: '/images/cars/coupe_suv.png',
    renderImage: () => (
      <img
        src="/images/cars/coupe_suv.png"
        alt="Coupe SUV"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'suv',
    label: 'SUV',
    subtitle: 'Full-size power & capability',
    seats: '5-7 Seats',
    examples: 'Range Rover, Fortuner, Scorpio-N, XUV700',
    imageSrc: '/images/cars/suv.png',
    renderImage: () => (
      <img
        src="/images/cars/suv.png"
        alt="SUV"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'off_roader',
    label: 'Off-Roader',
    subtitle: '4x4 terrain specialist',
    seats: '4-5 Seats',
    examples: 'Mahindra Thar, Jeep Wrangler, Jimny, Gurkha',
    imageSrc: '/images/cars/off_roader.png',
    renderImage: () => (
      <img
        src="/images/cars/off_roader.png"
        alt="Off-Roader"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'pickup',
    label: 'Pick-Up',
    subtitle: 'Utility cargo bed & haulage',
    seats: '2-5 Seats',
    examples: 'Toyota Hilux, Isuzu D-Max, V-Cross',
    imageSrc: '/images/cars/pickup.png',
    renderImage: () => (
      <img
        src="/images/cars/pickup.png"
        alt="Pick-Up"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'muv',
    label: 'MUV',
    subtitle: 'Multi-utility family carrier',
    seats: '6-8 Seats',
    examples: 'Toyota Innova, Ertiga, Carnival, Carens',
    imageSrc: '/images/cars/muv.png',
    renderImage: () => (
      <img
        src="/images/cars/muv.png"
        alt="MUV"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'wagon',
    label: 'Wagon / Estate',
    subtitle: 'Extended estate boot space',
    seats: '5 Seats',
    examples: 'Volvo V90, Audi Avant, Octavia Combi',
    imageSrc: '/images/cars/wagon.png',
    renderImage: () => (
      <img
        src="/images/cars/wagon.png"
        alt="Wagon / Estate"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
  {
    type: 'van',
    label: 'Van',
    subtitle: 'High capacity group & executive transport',
    seats: '7-12 Seats',
    examples: 'Force Urbania, Ford Transit, Traveller',
    imageSrc: '/images/cars/van.png',
    renderImage: () => (
      <img
        src="/images/cars/van.png"
        alt="Van"
        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
        loading="lazy"
      />
    ),
  },
]

export const CAR_MODEL_SUGGESTIONS_BY_TYPE: Record<string, string[]> = {
  micro: ['MG - Comet EV', 'Tata - Nano', 'Smart - Fortwo', 'Bajaj - Qute'],
  hatchback: ['Volkswagen - Polo', 'Suzuki - Swift', 'Hyundai - i20', 'Suzuki - Baleno', 'Tata - Altroz'],
  crossover: ['Hyundai - Creta', 'Kia - Seltos', 'Suzuki - Grand Vitara', 'Suzuki - Fronx', 'Tata - Nexon'],
  sedan: ['Honda - City', 'Hyundai - Verna', 'Skoda - Slavia', 'Volkswagen - Virtus', 'Suzuki - Dzire'],
  coupe: ['BMW - 4 Series', 'Mercedes - C-Coupe', 'Audi - A5', 'Ford - Mustang'],
  coupe_suv: ['Tata - Curvv', 'BMW - X4', 'Mercedes - GLC Coupe', 'Citroen - Basalt'],
  suv: ['Toyota - Fortuner', 'Range Rover', 'Mahindra - Scorpio-N', 'Mahindra - XUV700', 'Tata - Safari'],
  off_roader: ['Mahindra - Thar', 'Suzuki - Jimny', 'Force - Gurkha', 'Jeep - Wrangler'],
  pickup: ['Toyota - Hilux', 'Isuzu - D-Max V-Cross', 'Tata - Yodha', 'Mahindra - Bolero Camper'],
  muv: ['Toyota - Innova Crysta', 'Toyota - Innova Hycross', 'Suzuki - Ertiga', 'Kia - Carnival', 'Kia - Carens'],
  wagon: ['Volvo - V90 Cross Country', 'Audi - A6 Avant', 'Skoda - Octavia Combi'],
  van: ['Force - Urbania', 'Force - Traveller', 'Tata - Winger', 'Ford - Transit'],
}

export const ALL_CAR_MODEL_SUGGESTIONS: string[] = [
  'Suzuki - Swift',
  'Hyundai - Creta',
  'Honda - City',
  'Toyota - Innova',
  'Mahindra - Thar',
  'Mahindra - Scorpio-N',
  'Toyota - Fortuner',
  'Tata - Nexon',
  'Kia - Seltos',
  'MG - Comet EV',
  'Tata - Curvv',
  'Force - Urbania',
]

export function getCarImage(type?: string): string {
  const normalized = (type || 'sedan').toLowerCase().replace(/\s+/g, '_')
  switch (normalized) {
    case 'micro':
      return '/images/cars/micro.png'
    case 'hatchback':
      return '/images/cars/hatchback.png'
    case 'crossover':
      return '/images/cars/crossover.png'
    case 'sedan':
      return '/images/cars/sedan.png'
    case 'coupe':
      return '/images/cars/coupe.png'
    case 'coupe_suv':
    case 'coupe-suv':
      return '/images/cars/coupe_suv.png'
    case 'suv':
    case 'luxury':
      return '/images/cars/suv.png'
    case 'off_roader':
    case 'off-roader':
    case 'offroader':
      return '/images/cars/off_roader.png'
    case 'pickup':
    case 'pick-up':
    case 'pick_up':
      return '/images/cars/pickup.png'
    case 'muv':
    case 'mpv':
      return '/images/cars/muv.png'
    case 'wagon':
    case 'estate':
    case 'wagon/estate':
    case 'wagon_estate':
      return '/images/cars/wagon.png'
    case 'van':
      return '/images/cars/van.png'
    default:
      return '/images/cars/sedan.png'
  }
}

export function getCarLabel(type?: string): string {
  const match = VEHICLE_BODY_TYPES.find((v) => v.type === type)
  if (match) return match.label
  if (!type) return 'Sedan'
  return type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, ' ')
}
