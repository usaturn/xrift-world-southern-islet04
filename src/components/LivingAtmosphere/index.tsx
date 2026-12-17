import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useServerClock, useXRift } from '@xrift/world-components'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  RGBAFormat,
  UnsignedByteType,
} from 'three'
import { createRng } from '../../utils/islandMath'

interface BirdConfig {
  radiusX: number
  radiusZ: number
  centerX: number
  centerZ: number
  altitude: number
  speed: number
  phase: number
  flapFreq: number
  scale: number
}

const SEABIRDS: BirdConfig[] = [
  { radiusX: 24, radiusZ: 18, centerX: 2, centerZ: -2, altitude: 13.5, speed: 0.24, phase: 0.0, flapFreq: 5.2, scale: 1.15 },
  { radiusX: 30, radiusZ: 22, centerX: -4, centerZ: 3, altitude: 17.5, speed: -0.19, phase: 2.1, flapFreq: 4.8, scale: 1.05 },
  { radiusX: 19, radiusZ: 15, centerX: 5, centerZ: 6, altitude: 10.8, speed: 0.28, phase: 4.2, flapFreq: 5.8, scale: 1.0 },
  { radiusX: 36, radiusZ: 28, centerX: 0, centerZ: -6, altitude: 21.5, speed: 0.16, phase: 1.3, flapFreq: 4.4, scale: 1.2 },
  { radiusX: 22, radiusZ: 26, centerX: -6, centerZ: 2, altitude: 15.2, speed: -0.22, phase: 3.7, flapFreq: 5.0, scale: 1.08 },
]

interface FishConfig {
  orbitX: number
  orbitZ: number
  radius: number
  depth: number
  speed: number
  phase: number
  scale: number
}

export const LivingAtmosphere: React.FC = () => {
  const { baseUrl } = useXRift()
  const { now } = useServerClock()
  const wildlifeGltf = useGLTF(`${baseUrl}wildlife.glb`)

  const birdMat = useMemo(
    () =>
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.52,
        metalness: 0.0,
      }),
    [],
  )

  const fishMat = useMemo(
    () =>
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.2,
        metalness: 0.22,
        envMapIntensity: 1.2,
      }),
    [],
  )

  // Articulated seabird clones (body + independent left/right wings!)
  const birdInstances = useMemo(() => {
    const bodyGeo = (wildlifeGltf.scene.getObjectByName('SeabirdBody') as Mesh | undefined)?.geometry
    const wingLObj = wildlifeGltf.scene.getObjectByName('SeabirdWingL') as Mesh | undefined
    const wingRObj = wildlifeGltf.scene.getObjectByName('SeabirdWingR') as Mesh | undefined
    return {
      bodyGeo: bodyGeo,
      wingLGeo: wingLObj?.geometry,
      wingRGeo: wingRObj?.geometry,
      wingLPos: wingLObj ? ([wingLObj.position.x, wingLObj.position.y, wingLObj.position.z] as [number, number, number]) : ([-0.048, 0.025, -0.03] as [number, number, number]),
      wingRPos: wingRObj ? ([wingRObj.position.x, wingRObj.position.y, wingRObj.position.z] as [number, number, number]) : ([0.048, 0.025, -0.03] as [number, number, number]),
      fishGeo: (wildlifeGltf.scene.getObjectByName('ReefFish') as Mesh | undefined)?.geometry,
    }
  }, [wildlifeGltf.scene])

  const fishes = useMemo<FishConfig[]>(() => {
    const rng = createRng(55221)
    const list: FishConfig[] = []
    // Two gentle shallow-water schools: one near the rocky reef cove, one in the sunny front shallows
    for (let i = 0; i < 14; i++) {
      const groupA = i < 8
      list.push({
        orbitX: groupA ? -8.5 + (rng() - 0.5) * 2.2 : 6.2 + (rng() - 0.5) * 2.2,
        orbitZ: groupA ? 8.2 + (rng() - 0.5) * 2.2 : 11.4 + (rng() - 0.5) * 2.2,
        radius: 1.4 + rng() * 1.8,
        depth: -0.38 - rng() * 0.42,
        speed: (groupA ? 0.55 : -0.48) * (0.85 + rng() * 0.35),
        phase: rng() * Math.PI * 2,
        scale: 0.85 + rng() * 0.55,
      })
    }
    return list
  }, [])

  // Sunlit coastal breeze motes & subtle rocky-headland sea-spray mist (soft circular radial sprite)
  const { mistGeo, mistMat, mistTex, mistBase } = useMemo(() => {
    const count = 80
    const rng = createRng(88219)
    const pos = new Float32Array(count * 3)
    const base = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const isSpray = i < 36
      const x = isSpray ? -11.5 + (rng() - 0.5) * 7.5 : (rng() - 0.5) * 24.0
      const y = isSpray ? 0.25 + rng() * 1.6 : 0.6 + rng() * 5.2
      const z = isSpray ? -1.5 + (rng() - 0.5) * 7.0 : (rng() - 0.5) * 20.0
      pos[i * 3] = x
      pos[i * 3 + 1] = y
      pos[i * 3 + 2] = z
      base[i * 3] = x
      base[i * 3 + 1] = y
      base[i * 3 + 2] = z
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(pos, 3))

    // Soft radial falloff sprite so mist motes are delicate glowing circles, never hard squares
    const s = 32
    const data = new Uint8Array(s * s * 4)
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const dx = (x + 0.5) / s * 2 - 1
        const dy = (y + 0.5) / s * 2 - 1
        const r = Math.hypot(dx, dy)
        const a = Math.max(0, 1 - r)
        const soft = Math.round(a * a * 255)
        const idx = (y * s + x) * 4
        data[idx] = 255
        data[idx + 1] = 255
        data[idx + 2] = 255
        data[idx + 3] = soft
      }
    }
    const tex = new DataTexture(data, s, s, RGBAFormat, UnsignedByteType)
    tex.needsUpdate = true

    const mat = new PointsMaterial({
      color: '#ffffff',
      map: tex,
      size: 0.14,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    return { mistGeo: geo, mistMat: mat, mistTex: tex, mistBase: base }
  }, [])

  const birdRefs = useRef<(Group | null)[]>([])
  const wingLRefs = useRef<(Mesh | null)[]>([])
  const wingRRefs = useRef<(Mesh | null)[]>([])
  const fishRefs = useRef<(Mesh | null)[]>([])
  const mistRef = useRef<Points>(null)

  useEffect(() => {
    return () => {
      birdMat.dispose()
      fishMat.dispose()
      mistGeo.dispose()
      mistMat.dispose()
      mistTex.dispose()
    }
  }, [birdMat, fishMat, mistGeo, mistMat, mistTex])

  useFrame(() => {
    const t = (now() * 0.001) % 36000

    // --- Animate Soaring & Flapping Seabirds ---
    for (let i = 0; i < SEABIRDS.length; i++) {
      const grp = birdRefs.current[i]
      if (!grp) continue
      const b = SEABIRDS[i]
      const a = t * b.speed + b.phase

      // Natural sweeping thermal loop with gentle altitude wave
      const x = b.centerX + Math.cos(a) * b.radiusX + Math.sin(a * 2.0) * 2.5
      const z = b.centerZ + Math.sin(a) * b.radiusZ
      const y = b.altitude + Math.sin(a * 1.5 + b.phase) * 1.6

      // Velocity tangent for natural forward yaw & inward banking roll
      const vx = (-Math.sin(a) * b.radiusX + Math.cos(a * 2.0) * 5.0) * b.speed
      const vz = Math.cos(a) * b.radiusZ * b.speed
      const yaw = Math.atan2(vx, vz)

      grp.position.set(x, y, z)
      // Blender +Y forward became Three.js -Z forward in glTF export -> rotate by yaw + PI
      grp.rotation.set(
        Math.cos(a * 1.5 + b.phase) * 0.08,
        yaw + Math.PI,
        (b.speed > 0 ? -1 : 1) * 0.24 + Math.sin(a * 2.0) * 0.08,
      )

      // Natural alternating flap-burst then outstretched thermal glide!
      const glideCycle = Math.sin(t * 0.45 + b.phase * 1.7)
      const flapAmp = glideCycle > -0.15 ? 0.52 * Math.min(1, (glideCycle + 0.15) * 2.5) : 0.05
      const flapAngle = Math.sin(t * b.flapFreq + b.phase) * flapAmp + 0.08

      const wL = wingLRefs.current[i]
      const wR = wingRRefs.current[i]
      if (wL) wL.rotation.z = flapAngle
      if (wR) wR.rotation.z = -flapAngle
    }

    // --- Animate Shallow-Water Tropical Reef Fish ---
    for (let i = 0; i < fishes.length; i++) {
      const m = fishRefs.current[i]
      if (!m) continue
      const f = fishes[i]
      const a = t * f.speed + f.phase
      const fx = f.orbitX + Math.cos(a) * f.radius
      const fz = f.orbitZ + Math.sin(a) * f.radius * 0.78
      const fy = f.depth + Math.sin(t * 1.4 + f.phase) * 0.06
      const vx = -Math.sin(a) * f.radius * f.speed
      const vz = Math.cos(a) * f.radius * 0.78 * f.speed
      const yaw = Math.atan2(vx, vz)
      // Subtle swimming body wiggle
      const wiggle = Math.sin(t * 9.5 + f.phase * 3.0) * 0.12
      m.position.set(fx, fy, fz)
      m.rotation.set(0, yaw + Math.PI + wiggle, 0)
    }

    // --- Gentle Coastal Sea-Spray & Sunlit Breeze Drift ---
    if (mistRef.current) {
      const attr = mistRef.current.geometry.getAttribute('position') as BufferAttribute
      const arr = attr.array as Float32Array
      for (let i = 0; i < arr.length; i += 3) {
        const idx = i / 3
        arr[i] = mistBase[i] + Math.sin(t * 0.35 + idx * 0.7) * 0.85
        arr[i + 1] = mistBase[i + 1] + Math.cos(t * 0.48 + idx * 1.1) * 0.25
        arr[i + 2] = mistBase[i + 2] + Math.cos(t * 0.3 + idx * 0.9) * 0.85
      }
      attr.needsUpdate = true
    }
  })

  return (
    <group>
      {/* Articulated Soaring Seabirds */}
      {birdInstances.bodyGeo &&
        SEABIRDS.map((b, i) => (
          <group
            key={`seabird-${i}`}
            ref={(el) => {
              birdRefs.current[i] = el
            }}
            scale={b.scale}
          >
            <mesh geometry={birdInstances.bodyGeo} material={birdMat} castShadow />
            {birdInstances.wingLGeo && (
              <mesh
                ref={(el) => {
                  wingLRefs.current[i] = el
                }}
                geometry={birdInstances.wingLGeo}
                material={birdMat}
                position={birdInstances.wingLPos}
                castShadow
              />
            )}
            {birdInstances.wingRGeo && (
              <mesh
                ref={(el) => {
                  wingRRefs.current[i] = el
                }}
                geometry={birdInstances.wingRGeo}
                material={birdMat}
                position={birdInstances.wingRPos}
                castShadow
              />
            )}
          </group>
        ))}

      {/* Shallow-Water Tropical Reef Fish */}
      {birdInstances.fishGeo &&
        fishes.map((f, i) => (
          <mesh
            key={`fish-${i}`}
            ref={(el) => {
              fishRefs.current[i] = el
            }}
            geometry={birdInstances.fishGeo}
            material={fishMat}
            scale={f.scale}
          />
        ))}

      {/* Subtle Sunlit Breeze Motes & Headland Spray */}
      <points ref={mistRef} geometry={mistGeo} material={mistMat} />
    </group>
  )
}
