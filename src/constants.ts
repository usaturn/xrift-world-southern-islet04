import { Vector3 } from 'three'

export const SUN_DIRECTION = new Vector3(0.56, 0.63, -0.54).normalize()

export const HEIGHTMAP_HALF_EXTENT = 64
export const HEIGHTMAP_MIN_Y = -12.0
export const HEIGHTMAP_MAX_Y = 4.0

export const WORLD_CONFIG = {
  /** Radius of the walkable/wading invisible barrier around the islet */
  boundaryRadius: 27,
  /** Total radius of the ocean mesh */
  oceanRadius: 860,
  /** Sky dome radius */
  skyRadius: 920,
} as const

export const ISLAND_SPAWN = {
  x: 1.6,
  z: 7.4,
  /** Looking northwest across the crescent beach, palms, shells, bottle, crabs, and reef */
  yaw: 205,
} as const
