import type { BoardType } from '@/types'

// The vehicle category (board type) labels, used everywhere a booking's car is described.
export const VEHICLE_CATEGORY_LABEL: Record<BoardType, string> = {
  own: 'Own Board – Private Car',
  t_board: 'T Board – Commercial Car',
}

export const VEHICLE_CATEGORY_OPTIONS: { value: BoardType; label: string }[] = [
  { value: 'own', label: VEHICLE_CATEGORY_LABEL.own },
  { value: 't_board', label: VEHICLE_CATEGORY_LABEL.t_board },
]

/** The category label for a booking; anything other than T Board is a private car. */
export function vehicleCategoryLabel(boardType?: string | null): string {
  return boardType === 't_board' ? VEHICLE_CATEGORY_LABEL.t_board : VEHICLE_CATEGORY_LABEL.own
}
