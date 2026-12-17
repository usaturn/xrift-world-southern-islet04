import { Vector3 } from 'three'
import { HEIGHTMAP_MAX_Y, HEIGHTMAP_MIN_Y } from '../constants'

/**
 * Deterministic 2D value-noise & FBM identical in TypeScript and Python baker
 * so terrain geometry, Rapier collider, prop grounding, crab locomotion,
 * and GLSL heightmap match to millimeter precision.
 */
function fract(x: number): number {
  return x - Math.floor(x)
}

function hash2(ix: number, iz: number): number {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123
  return fract(s)
}

export function noise2D(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)

  const a = hash2(ix, iz)
  const b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1)
  const d = hash2(ix + 1, iz + 1)

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0
  let amp = 0.5
  let freq = 1.0
  for (let i = 0; i < octaves; i++) {
    value += amp * (noise2D(x * freq, z * freq) * 2 - 1)
    freq *= 2.03
    amp *= 0.5
  }
  return value
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * Computes exact island / seabed elevation y (meters relative to mean sea level y=0)
 * at world coordinate (x, z).
 */
export function getIslandHeight(x: number, z: number): number {
  // Asymmetric island center offset slightly north-west for broader southern crescent beach
  const cx = x + 0.6
  const cz = z + 1.1

  const theta = Math.atan2(cz, cx)
  // Elongated organic islet silhouette: wider E-W, sheltered cove on SE, reef shoulder on WNW, sand spit on ESE
  const rx = 16.4
  const rz = 13.0
  const ex = cx / rx
  const ez = cz / rz
  let rNorm = Math.sqrt(ex * ex + ez * ez)

  // Organic coastline modulation
  const coveIndent = 0.16 * Math.exp(-Math.pow(theta - 1.18, 2) / 0.34)
  const westHeadland = -0.14 * Math.exp(-Math.pow(Math.atan2(Math.sin(theta - 2.75), Math.cos(theta - 2.75)), 2) / 0.28)
  const eastSpit = -0.15 * Math.exp(-Math.pow(Math.atan2(Math.sin(theta - 0.38), Math.cos(theta - 0.38)), 2) / 0.24)
  const coastWarp =
    0.055 * Math.sin(theta * 2.0 + 0.5) +
    0.038 * Math.cos(theta * 3.0 - 0.8) +
    0.022 * Math.sin(theta * 5.0 + 1.4) +
    coveIndent +
    westHeadland +
    eastSpit

  rNorm += coastWarp

  // Primary island dome (smoothly rises to ~2.15m at the central knoll)
  // Slope is purposely gentle around rNorm in [0.72..1.05] for a wide swash zone
  const mainDome = 2.05 * Math.exp(-Math.pow(Math.max(0, rNorm) / 0.78, 2.35))

  // Secondary gentle back dune slightly behind center (palm grove knoll)
  const dxKnoll = (x + 1.4) / 8.5
  const dzKnoll = (z + 2.6) / 6.8
  const knoll = 0.52 * Math.exp(-(dxKnoll * dxKnoll + dzKnoll * dzKnoll))

  // Rocky reef headland bump on WNW
  const dxRock = (x + 10.2) / 5.4
  const dzRock = (z + 1.8) / 4.8
  const headlandBump = 0.68 * Math.exp(-(dxRock * dxRock + dzRock * dzRock))

  // Subtle beach berm & wide shallow turquoise sandbar shelf
  const lagoonDist = Math.sqrt((x * 0.88) ** 2 + (z * 0.96) ** 2)
  // Seabed baseline: shallow turquoise flat (-0.65m .. -2.3m) out to ~30m, then drops to -11.5m
  const shelfDrop = smoothstep(13.0, 29.0, lagoonDist)
  const deepDrop = smoothstep(28.0, 56.0, lagoonDist)
  const seabed = -0.42 - 1.75 * shelfDrop - 9.2 * deepDrop

  // Blend island mass above seabed
  const islandMask = 1.0 - smoothstep(0.62, 1.38, rNorm)
  let h = seabed * (1.0 - islandMask) + (mainDome + knoll + headlandBump - 0.28) * islandMask

  // Ensure smooth shallow beach transition around the swash zone (h near 0)
  const shoreBand = Math.exp(-Math.pow(h / 0.65, 2))
  // Organic sand ripples and cross-shore micro-undulations (creates realistic wavy swash & puddles)
  const microUndulation =
    fbm2D(x * 0.14 + 3.1, z * 0.14 - 1.7, 3) * (0.14 * (1.0 - shoreBand * 0.62) + 0.045 * shoreBand)
  const fineRipples =
    Math.sin(x * 0.72 + z * 0.45 + fbm2D(x * 0.25, z * 0.25, 2) * 2.2) * 0.014 * (1.0 - deepDrop)

  h += microUndulation + fineRipples

  // Tiny natural crab-burrow dimples are handled visually; clamp to heightmap encoding range
  return Math.max(HEIGHTMAP_MIN_Y, Math.min(HEIGHTMAP_MAX_Y, h))
}

/**
 * Numerical surface normal of the island terrain at (x, z)
 */
export function getIslandNormal(x: number, z: number, target = new Vector3()): Vector3 {
  const eps = 0.12
  const hL = getIslandHeight(x - eps, z)
  const hR = getIslandHeight(x + eps, z)
  const hD = getIslandHeight(x, z - eps)
  const hU = getIslandHeight(x, z + eps)
  return target.set(hL - hR, 2 * eps, hD - hU).normalize()
}

/**
 * Shared shoreline swash elevation (meters) matching GLSL shaders in IslandTerrain & OceanWaves.
 * Waves arrive primarily from SSE and refract around the island perimeter, surging rapidly up
 * the sand and draining smoothly back.
 */
export function getShoreSwashHeight(x: number, z: number, timeSec: number): number {
  const len = Math.hypot(x, z) + 1e-4
  const nx = x / len
  const nz = z / len
  // Primary swell comes from SSE (0.38, 0.925)
  const dirPhase = (nx * 0.38 + nz * 0.925) * 1.35
  const c1 = timeSec * 0.78 - dirPhase
  const c2 = timeSec * 0.51 + dirPhase * 0.55 + 1.9
  // Skewed wave surge: steeper run-up, gentler draw-down
  const s1 = Math.pow(0.5 + 0.5 * Math.sin(c1 + 0.32 * Math.sin(c1)), 1.4)
  const s2 = 0.5 + 0.5 * Math.sin(c2 + 0.2 * Math.sin(c2))
  const combined = s1 * 0.72 + s2 * 0.28
  // Swash sweeps between -0.09m and +0.34m vertical elevation (~2.5-3.8m horizontal travel on beach!)
  return -0.09 + combined * 0.43
}

/**
 * Simple seeded PRNG (Mulberry32) for reproducible organic scattering
 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
