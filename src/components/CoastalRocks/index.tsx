import { useGLTF, useTexture } from '@react-three/drei'
import { RigidBody } from '@react-three/rapier'
import { useXRift } from '@xrift/world-components'
import { useEffect, useMemo } from 'react'
import { Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector2 } from 'three'
import { getIslandHeight } from '../../utils/islandMath'

interface RockPlacement {
  id: string
  meshName: 'RockBoulderA' | 'RockBoulderB' | 'RockFlatReef'
  x: number
  z: number
  yOffset: number
  rot: [number, number, number]
  scale: [number, number, number]
  collider?: boolean
}

const ROCK_PLACEMENTS: RockPlacement[] = [
  // Primary WNW volcanic/coral rocky headland rising out of the surf
  { id: 'rock-head-1', meshName: 'RockBoulderA', x: -10.4, z: -1.6, yOffset: -0.18, rot: [0.08, 0.5, -0.05], scale: [1.35, 1.25, 1.25], collider: true },
  { id: 'rock-head-2', meshName: 'RockBoulderB', x: -8.6, z: -3.2, yOffset: -0.15, rot: [-0.06, 1.8, 0.12], scale: [1.15, 1.1, 1.15], collider: true },
  { id: 'rock-head-3', meshName: 'RockFlatReef', x: -12.3, z: 0.2, yOffset: -0.05, rot: [0.05, 2.3, -0.04], scale: [1.3, 1.0, 1.2], collider: true },
  { id: 'rock-head-4', meshName: 'RockBoulderB', x: -9.5, z: 1.5, yOffset: -0.14, rot: [0.1, -0.9, 0.04], scale: [0.95, 0.85, 0.9], collider: true },
  { id: 'rock-head-5', meshName: 'RockBoulderA', x: -11.8, z: -3.8, yOffset: -0.18, rot: [-0.04, 2.8, 0.06], scale: [0.95, 0.9, 1.0], collider: true },
  // Partially submerged reef ledges in the shallow turquoise lagoon (waves foam around them!)
  { id: 'rock-reef-1', meshName: 'RockFlatReef', x: -14.8, z: -2.4, yOffset: 0.28, rot: [0.02, 0.8, -0.03], scale: [1.15, 0.85, 1.05] },
  { id: 'rock-reef-2', meshName: 'RockBoulderB', x: -13.6, z: 3.1, yOffset: 0.16, rot: [0.06, 1.4, -0.08], scale: [0.78, 0.62, 0.82] },
  // Small weathered coastal accent stones on the northeast shore
  { id: 'rock-ne-1', meshName: 'RockBoulderB', x: 9.8, z: -5.4, yOffset: -0.12, rot: [0.05, 0.9, -0.04], scale: [0.72, 0.58, 0.68], collider: true },
  { id: 'rock-ne-2', meshName: 'RockFlatReef', x: 11.4, z: -4.1, yOffset: -0.02, rot: [-0.03, 2.1, 0.05], scale: [0.68, 0.52, 0.65] },
]

export const CoastalRocks: React.FC = () => {
  const { baseUrl } = useXRift()
  const gltf = useGLTF(`${baseUrl}beach_props.glb`)
  const [rockAlbedo, rockNormal] = useTexture([`${baseUrl}rock_albedo.jpg`, `${baseUrl}rock_normal.png`])

  useMemo(() => {
    rockAlbedo.colorSpace = SRGBColorSpace
    for (const tex of [rockAlbedo, rockNormal]) {
      tex.wrapS = RepeatWrapping
      tex.wrapT = RepeatWrapping
      tex.anisotropy = 4
      tex.needsUpdate = true
    }
  }, [rockAlbedo, rockNormal])

  const geometries = useMemo(() => {
    const getGeo = (name: string) => (gltf.scene.getObjectByName(name) as Mesh | undefined)?.geometry ?? null
    return {
      RockBoulderA: getGeo('RockBoulderA'),
      RockBoulderB: getGeo('RockBoulderB'),
      RockFlatReef: getGeo('RockFlatReef'),
    }
  }, [gltf.scene])

  // Coastal rock material with physically realistic wet tide-line darkening & marine moss/algae band!
  const rockMaterial = useMemo(() => {
    const mat = new MeshStandardMaterial({
      map: rockAlbedo,
      normalMap: rockNormal,
      normalScale: new Vector2(1.25, 1.25),
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 1.0,
    })

    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vRockWorldPos;
          `,
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vRockWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `,
        )

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vRockWorldPos;
          `,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          #include <map_fragment>
          // Wet splash-zone darkening (y < 0.58m turns dark wet volcanic basalt!)
          float rockWet = 1.0 - smoothstep(0.18, 0.64, vRockWorldPos.y);
          // Subtle coastal marine moss/algae clinging around intertidal waterline (0.02..0.38m)
          float mossBand = smoothstep(-0.08, 0.10, vRockWorldPos.y) * (1.0 - smoothstep(0.24, 0.44, vRockWorldPos.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.18, 0.09), mossBand * 0.48);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.28, 0.29, 0.30), rockWet);
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.12, rockWet);
          `,
        )
    }

    mat.customProgramCacheKey = () => 'coastal-wet-rock-v1'
    return mat
  }, [rockAlbedo, rockNormal])

  useEffect(() => {
    return () => {
      rockMaterial.dispose()
    }
  }, [rockMaterial])

  return (
    <group>
      {ROCK_PLACEMENTS.map((r) => {
        const geo = geometries[r.meshName]
        if (!geo) return null
        const y = getIslandHeight(r.x, r.z) + r.yOffset
        const meshEl = (
          <mesh
            geometry={geo}
            material={rockMaterial}
            position={[r.x, y, r.z]}
            rotation={r.rot}
            scale={r.scale}
            castShadow
            receiveShadow
          />
        )

        if (r.collider) {
          return (
            <RigidBody key={r.id} type="fixed" colliders="hull" restitution={0} friction={0.9}>
              {meshEl}
            </RigidBody>
          )
        }
        return <group key={r.id}>{meshEl}</group>
      })}
    </group>
  )
}
