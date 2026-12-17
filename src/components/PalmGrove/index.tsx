import { useGLTF, useTexture } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { CylinderCollider, RigidBody } from '@react-three/rapier'
import { Grabbable, useServerClock, useXRift } from '@xrift/world-components'
import { useEffect, useMemo, useRef } from 'react'
import {
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
} from 'three'
import { getIslandHeight } from '../../utils/islandMath'

interface PalmPlacement {
  id: string
  variant: 'tall' | 'curved' | 'young'
  x: number
  z: number
  rotY: number
  scale: number
  phase: number
}

// Curated picturesque tropical palm grove framing the crescent beach & knoll
const PALM_PLACEMENTS: PalmPlacement[] = [
  // Hero leaning beach palm curving gracefully out over the southern crescent cove
  { id: 'palm-hero-lean', variant: 'curved', x: -3.2, z: 1.8, rotY: -0.95, scale: 1.06, phase: 0.0 },
  // Tall majestic center-back palm rising above the central knoll
  { id: 'palm-center-tall', variant: 'tall', x: -0.8, z: -2.4, rotY: 1.25, scale: 1.12, phase: 1.7 },
  // Second tall palm slightly east-north leaning gently toward the sunrise lagoon
  { id: 'palm-east-tall', variant: 'tall', x: 3.6, z: -1.6, rotY: -2.15, scale: 0.98, phase: 3.1 },
  // Graceful curved palm overhanging the eastern sand spit & driftwood bench
  { id: 'palm-east-lean', variant: 'curved', x: 5.8, z: 0.9, rotY: -0.25, scale: 0.92, phase: 4.4 },
  // Younger coastal palm nestled behind the rocky headland
  { id: 'palm-west-young', variant: 'young', x: -5.4, z: -2.2, rotY: 2.35, scale: 1.04, phase: 2.3 },
  // Low lush young palm near the central grove creating layered vertical canopy depth
  { id: 'palm-grove-young', variant: 'young', x: 1.4, z: -4.2, rotY: 0.65, scale: 0.95, phase: 5.2 },
]

interface FallenFrondPlacement {
  x: number
  z: number
  rotY: number
  scale: number
}

const FALLEN_FRONDS: FallenFrondPlacement[] = [
  { x: -1.9, z: 2.6, rotY: 0.7, scale: 1.05 },
  { x: 2.9, z: 1.4, rotY: 2.4, scale: 0.92 },
  { x: -3.8, z: -1.1, rotY: -1.2, scale: 0.88 },
  { x: 4.8, z: -0.6, rotY: 1.85, scale: 1.0 },
]

const STATIC_COCONUTS = [
  { x: -2.4, z: 1.5, rot: [0.6, 0.4, 1.1] as [number, number, number], scale: 1.05 },
  { x: -1.2, z: -1.1, rot: [1.2, 0.8, 0.2] as [number, number, number], scale: 0.95 },
  { x: 3.2, z: -0.5, rot: [0.9, 2.1, 0.4] as [number, number, number], scale: 1.02 },
  { x: 4.9, z: 1.6, rot: [0.4, 1.3, 1.4] as [number, number, number], scale: 0.96 },
]

function injectWindSway(
  mat: MeshStandardMaterial,
  uniforms: { uTime: { value: number } },
  mode: 'trunk' | 'frond',
  phase: number,
) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime
    shader.uniforms.uPhase = { value: phase }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform float uPhase;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        mode === 'trunk'
          ? /* glsl */ `
          #include <begin_vertex>
          // Smooth height-squared trunk sway in gentle ocean trade winds
          float hT = clamp(transformed.y / 7.5, 0.0, 1.0);
          float swayMain = sin(uTime * 0.72 + uPhase) * 0.14 + sin(uTime * 1.35 + uPhase * 1.7) * 0.045;
          transformed.x += swayMain * hT * hT;
          transformed.z += cos(uTime * 0.58 + uPhase * 0.9) * 0.085 * hT * hT;
          `
          : /* glsl */ `
          #include <begin_vertex>
          // Layered canopy motion: trunk sway + slow frond bounce + fast individual leaflet flutter!
          float hF = clamp(transformed.y / 7.5, 0.0, 1.0);
          float swayTrunk = sin(uTime * 0.72 + uPhase) * 0.14 + sin(uTime * 1.35 + uPhase * 1.7) * 0.045;
          float radDist = length(transformed.xz);
          float frondWeight = smoothstep(0.18, 2.8, radDist);
          float gust = sin(uTime * 1.45 + uPhase + transformed.x * 0.65 + transformed.z * 0.55);
          float flutter = sin(uTime * 3.8 + uPhase * 2.1 + transformed.x * 3.2 - transformed.z * 2.9);

          transformed.x += swayTrunk * hF * hF + gust * 0.085 * frondWeight + flutter * 0.018 * frondWeight;
          transformed.y += (gust * 0.065 + flutter * 0.022) * frondWeight;
          transformed.z += cos(uTime * 0.58 + uPhase * 0.9) * 0.085 * hF * hF + gust * 0.055 * frondWeight;
          `,
      )
  }
  mat.customProgramCacheKey = () => `palm-wind-${mode}-${phase.toFixed(2)}`
}

export const PalmGrove: React.FC = () => {
  const { baseUrl } = useXRift()
  const { now } = useServerClock()

  const tallGltf = useGLTF(`${baseUrl}palm_tall.glb`)
  const curvedGltf = useGLTF(`${baseUrl}palm_curved.glb`)
  const youngGltf = useGLTF(`${baseUrl}palm_young.glb`)
  const propsGltf = useGLTF(`${baseUrl}beach_props.glb`)

  const [barkAlbedo, barkNormal] = useTexture([`${baseUrl}bark_albedo.jpg`, `${baseUrl}bark_normal.png`])

  useMemo(() => {
    barkAlbedo.colorSpace = SRGBColorSpace
    for (const tex of [barkAlbedo, barkNormal]) {
      tex.wrapS = RepeatWrapping
      tex.wrapT = RepeatWrapping
      tex.anisotropy = 4
      tex.needsUpdate = true
    }
  }, [barkAlbedo, barkNormal])

  const sharedTimeRef = useRef({ uTime: { value: 0 } })

  // Build individually animated clones with rich PBR bark & translucent sunlit palm frond materials
  const palmNodes = useMemo(() => {
    const sources = {
      tall: tallGltf.scene,
      curved: curvedGltf.scene,
      young: youngGltf.scene,
    }

    const built: { placement: PalmPlacement; y: number; scene: Group; materials: MeshStandardMaterial[] }[] = []

    for (const p of PALM_PLACEMENTS) {
      const clone = sources[p.variant].clone(true)
      const mats: MeshStandardMaterial[] = []

      clone.traverse((child) => {
        if (!(child instanceof Mesh)) return
        child.castShadow = true
        child.receiveShadow = true

        if (child.name === 'Trunk') {
          const m = new MeshStandardMaterial({
            map: barkAlbedo,
            normalMap: barkNormal,
            normalScale: new Vector2(1.15, 1.15),
            roughness: 0.9,
            metalness: 0.0,
            color: '#e5dac8',
          })
          injectWindSway(m, sharedTimeRef.current, 'trunk', p.phase)
          child.material = m
          mats.push(m)
        } else if (child.name === 'FrondsGreen') {
          const m = new MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.36,
            metalness: 0.0,
            side: DoubleSide,
            envMapIntensity: 0.9,
          })
          injectWindSway(m, sharedTimeRef.current, 'frond', p.phase)
          child.material = m
          mats.push(m)
        } else if (child.name === 'FrondsDry') {
          const m = new MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.72,
            metalness: 0.0,
            side: DoubleSide,
          })
          injectWindSway(m, sharedTimeRef.current, 'frond', p.phase + 0.5)
          child.material = m
          mats.push(m)
        } else if (child.name === 'CoconutsGreen' || child.name === 'CoconutsBrown') {
          const m = new MeshStandardMaterial({
            vertexColors: true,
            roughness: child.name === 'CoconutsGreen' ? 0.42 : 0.82,
            metalness: 0.0,
          })
          injectWindSway(m, sharedTimeRef.current, 'trunk', p.phase)
          child.material = m
          mats.push(m)
        }
      })

      built.push({
        placement: p,
        y: getIslandHeight(p.x, p.z) - 0.06,
        scene: clone,
        materials: mats,
      })
    }

    return built
  }, [tallGltf.scene, curvedGltf.scene, youngGltf.scene, barkAlbedo, barkNormal])

  // Extract fallen coconut & dried frond geometries from beach_props.glb
  const propGeos = useMemo(() => {
    const cocoMesh = propsGltf.scene.getObjectByName('CoconutWhole') as Mesh | undefined
    const frondMesh = propsGltf.scene.getObjectByName('PalmFrondFallen') as Mesh | undefined
    return {
      cocoGeo: cocoMesh?.geometry,
      frondGeo: frondMesh?.geometry,
    }
  }, [propsGltf.scene])

  const fallenMats = useMemo(
    () => ({
      coco: new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.0 }),
      frond: new MeshStandardMaterial({ vertexColors: true, roughness: 0.76, side: DoubleSide }),
    }),
    [],
  )

  useEffect(() => {
    return () => {
      for (const item of palmNodes) {
        for (const m of item.materials) m.dispose()
      }
      fallenMats.coco.dispose()
      fallenMats.frond.dispose()
    }
  }, [palmNodes, fallenMats])

  useFrame(() => {
    sharedTimeRef.current.uTime.value = (now() * 0.001) % 36000
  })

  const grabbableCocoY = getIslandHeight(-0.3, 4.6) + 0.11

  return (
    <group>
      {/* Realistic wind-swaying coconut palm trees */}
      {palmNodes.map(({ placement, y, scene }) => (
        <group
          key={placement.id}
          position={[placement.x, y, placement.z]}
          rotation={[0, placement.rotY, 0]}
          scale={placement.scale}
        >
          <primitive object={scene} />
          {/* Trunk base collider so players don't clip through palm trunks */}
          <RigidBody type="fixed" colliders={false}>
            <CylinderCollider args={[1.6, 0.28]} position={[0, 1.6, 0]} />
          </RigidBody>
        </group>
      ))}

      {/* Fallen dried palm fronds resting naturally on the sandy knoll */}
      {propGeos.frondGeo &&
        FALLEN_FRONDS.map((f, idx) => (
          <mesh
            key={`fallen-frond-${idx}`}
            geometry={propGeos.frondGeo}
            material={fallenMats.frond}
            position={[f.x, getIslandHeight(f.x, f.z) + 0.02, f.z]}
            rotation={[0, f.rotY, 0]}
            scale={f.scale}
            castShadow
            receiveShadow
          />
        ))}

      {/* Fallen coconuts resting half-nestled in the dry sand */}
      {propGeos.cocoGeo &&
        STATIC_COCONUTS.map((c, idx) => (
          <mesh
            key={`fallen-coco-${idx}`}
            geometry={propGeos.cocoGeo}
            material={fallenMats.coco}
            position={[c.x, getIslandHeight(c.x, c.z) + 0.08, c.z]}
            rotation={c.rot}
            scale={c.scale}
            castShadow
            receiveShadow
          />
        ))}

      {/* One Grabbable fallen coconut near the main beach so visitors can pick it up */}
      {propGeos.cocoGeo && (
        <Grabbable
          id="grabbable-coconut"
          transform={{
            position: { x: -0.3, y: grabbableCocoY, z: 4.6 },
            rotation: { x: 0.7, y: 0.5, z: 0.9 },
          }}
        >
          <mesh geometry={propGeos.cocoGeo} material={fallenMats.coco} castShadow receiveShadow />
        </Grabbable>
      )}
    </group>
  )
}
