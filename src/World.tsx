import { useThree } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { SpawnPoint } from '@xrift/world-components'
import { Suspense, useEffect, useMemo } from 'react'
import { AnimatedCrabs } from './components/AnimatedCrabs'
import { BeachFlora } from './components/BeachFlora'
import { BeachTreasures } from './components/BeachTreasures'
import { CoastalRocks } from './components/CoastalRocks'
import { IslandTerrain, IslandTerrainCollider } from './components/IslandTerrain'
import { LivingAtmosphere } from './components/LivingAtmosphere'
import { OceanAmbience } from './components/OceanAmbience'
import { OceanWaves } from './components/OceanWaves'
import { PalmGrove } from './components/PalmGrove'
import { TropicalSky } from './components/TropicalSky'
import { SUN_DIRECTION, WORLD_CONFIG } from './constants'
import { getIslandHeight } from './utils/islandMath'
import { createTropicalEnvironmentMap } from './utils/pmremEnv'

export interface WorldProps {
  position?: [number, number, number]
  scale?: number
}

/**
 * Installs a matched PMREM sky/sun/cloud/lagoon environment map onto scene.environment
 * so PBR materials (wet sand, refractive glass bottles, shells, wet rocks, palm fronds)
 * exhibit photorealistic reflections without external network fetches.
 */
const TropicalEnvironment: React.FC = () => {
  const { gl, scene } = useThree()

  useEffect(() => {
    const prevEnv = scene.environment
    const envTex = createTropicalEnvironmentMap(gl)
    scene.environment = envTex
    return () => {
      scene.environment = prevEnv
      envTex.dispose()
    }
  }, [gl, scene])

  return null
}

/**
 * Invisible wading perimeter ring at r = 27m so visitors can walk the whole island
 * and wade into the shallow turquoise lagoon without falling off the seabed collider.
 */
const WadingBoundary: React.FC = () => {
  const segments = useMemo(() => {
    const count = 24
    const r = WORLD_CONFIG.boundaryRadius
    const chord = (2 * Math.PI * r) / count + 0.6
    return Array.from({ length: count }, (_, i) => {
      const ang = (i / count) * Math.PI * 2
      return {
        x: Math.cos(ang) * r,
        z: Math.sin(ang) * r,
        rotY: -ang + Math.PI / 2,
        halfWidth: chord * 0.5,
      }
    })
  }, [])

  return (
    <RigidBody type="fixed" colliders={false}>
      {segments.map((s, idx) => (
        <CuboidCollider
          key={idx}
          args={[s.halfWidth, 4.5, 0.35]}
          position={[s.x, 1.5, s.z]}
          rotation={[0, s.rotY, 0]}
        />
      ))}
    </RigidBody>
  )
}

export const World: React.FC<WorldProps> = ({ position = [0, 0, 0], scale = 1 }) => {
  const sunLightPos = useMemo(
    () => [SUN_DIRECTION.x * 55, SUN_DIRECTION.y * 55, SUN_DIRECTION.z * 55] as [number, number, number],
    [],
  )

  // Spawn on the sunny SE-E beach looking NW across the crescent beach, wet sand, palms, bottles, shells & waves
  const spawnX = 4.4
  const spawnZ = 6.2
  const spawnY = useMemo(() => getIslandHeight(spawnX, spawnZ) + 0.08, [])

  return (
    <group position={position} scale={scale}>
      {/* ========== Sky, PMREM Environment & Natural Tropical Lighting ========== */}
      <TropicalEnvironment />
      <TropicalSky />

      {/* Warm tropical sky-to-sand hemisphere bounce */}
      <hemisphereLight args={['#76c4f8', '#d9ba8c', 0.76]} />

      {/* Primary sunlit key directional light aligned with the sky solar disk */}
      <directionalLight
        position={sunLightPos}
        color="#fff2d8"
        intensity={2.28}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={5}
        shadow-camera-far={130}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-bias={-0.00035}
        shadow-normalBias={0.032}
      />

      {/* Soft turquoise lagoon rim bounce from the southern shallow reef */}
      <directionalLight position={[-18, 9, 28]} color="#7ce4e8" intensity={0.38} />

      {/* ========== Synchronous Ground Collider & Wading Boundary (always ready on frame 0!) ========== */}
      <IslandTerrainCollider />
      <WadingBoundary />

      {/* ========== Island Terrain, Ocean Waves, Flora, Crabs & Beach Treasures ========== */}
      <Suspense fallback={null}>
        <IslandTerrain />
        <OceanWaves />
        <PalmGrove />
        <CoastalRocks />
        <BeachFlora />
        <AnimatedCrabs />
        <BeachTreasures />
        <LivingAtmosphere />
        <OceanAmbience />
      </Suspense>

      {/* ========== Player Spawn Point ========== */}
      <SpawnPoint position={[spawnX, spawnY, spawnZ]} yaw={38} />
    </group>
  )
}
