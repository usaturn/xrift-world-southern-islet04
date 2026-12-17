import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useServerClock, useXRift } from '@xrift/world-components'
import { useEffect, useMemo, useRef } from 'react'
import { DoubleSide, Mesh, MeshStandardMaterial } from 'three'
import { createRng, getIslandHeight, getIslandNormal } from '../../utils/islandMath'

interface FloraItem {
  x: number
  y: number
  z: number
  rotY: number
  tiltX: number
  tiltZ: number
  scale: number
}

export const BeachFlora: React.FC = () => {
  const { baseUrl } = useXRift()
  const { now } = useServerClock()
  const gltf = useGLTF(`${baseUrl}flora.glb`)

  const timeRef = useRef({ uTime: { value: 0 } })

  const geos = useMemo(() => {
    const getGeo = (name: string) => (gltf.scene.getObjectByName(name) as Mesh | undefined)?.geometry
    return {
      grass: getGeo('BeachGrassClump'),
      fern: getGeo('TropicalFern'),
      morningGlory: getGeo('MorningGloryPatch'),
      hibiscus: getGeo('HibiscusFlower'),
    }
  }, [gltf.scene])

  // Wind-animated foliage material
  const windMat = useMemo(() => {
    const mat = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.0,
      side: DoubleSide,
    })
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeRef.current.uTime
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uTime;
          `,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vec4 wpFlora = modelMatrix * vec4(transformed, 1.0);
          float hW = clamp(transformed.y * 1.4, 0.0, 1.0);
          float sway = sin(uTime * 1.85 + wpFlora.x * 0.75 + wpFlora.z * 0.6) * 0.085
                     + sin(uTime * 3.4 + wpFlora.x * 1.9 - wpFlora.z * 1.4) * 0.025;
          transformed.x += sway * hW * hW;
          transformed.z += sway * 0.55 * hW * hW;
          `,
        )
    }
    mat.customProgramCacheKey = () => 'beach-flora-wind-v1'
    return mat
  }, [])

  const blossomMat = useMemo(
    () =>
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.42,
        side: DoubleSide,
      }),
    [],
  )

  useEffect(() => {
    return () => {
      windMat.dispose()
      blossomMat.dispose()
    }
  }, [windMat, blossomMat])

  useFrame(() => {
    timeRef.current.uTime.value = (now() * 0.001) % 36000
  })

  // Organic deterministic scattering across the dry central knoll & palm bases
  const placements = useMemo(() => {
    const rng = createRng(4042026)
    const grass: FloraItem[] = []
    const ferns: FloraItem[] = []
    const vines: FloraItem[] = []
    const flowers: FloraItem[] = []

    const makeItem = (x: number, z: number, scale: number, yOff = -0.02): FloraItem => {
      const n = getIslandNormal(x, z)
      return {
        x,
        y: getIslandHeight(x, z) + yOff,
        z,
        rotY: rng() * Math.PI * 2,
        tiltX: n.z * 0.45,
        tiltZ: -n.x * 0.45,
        scale,
      }
    }

    // Lush broadleaf tropical ferns clustered naturally around the coconut palm bases
    const fernCenters: [number, number][] = [
      [-1.1, -2.1],
      [-2.5, 1.1],
      [3.1, -1.5],
      [4.7, 0.3],
      [-4.6, -2.0],
      [0.8, -3.5],
      [-0.4, -0.5],
      [1.8, -2.6],
      [-3.4, -0.4],
      [2.6, -3.1],
      [-2.1, -3.4],
      [4.2, -2.4],
    ]
    for (const [fx, fz] of fernCenters) {
      const h = getIslandHeight(fx, fz)
      if (h > 1.1) {
        ferns.push(makeItem(fx, fz, 0.85 + rng() * 0.55, -0.04))
      }
    }

    // Sea oats / coastal beach grass tufts clustered organically around palm bases & upper knoll (keeping front beach open!)
    const grassAnchors: [number, number][] = [
      [-3.1, 1.4],
      [-0.9, -2.2],
      [3.4, -1.5],
      [5.4, 0.7],
      [-5.2, -2.0],
      [1.2, -3.9],
      [-7.2, -1.6],
      [0.4, -0.6],
    ]
    for (const [ax, az] of grassAnchors) {
      const count = 4 + Math.floor(rng() * 3)
      for (let k = 0; k < count; k++) {
        const ang = rng() * Math.PI * 2
        const rad = 0.45 + rng() * 1.9
        const x = ax + Math.cos(ang) * rad
        const z = az + Math.sin(ang) * rad
        const h = getIslandHeight(x, z)
        if (h > 1.12 && z < 3.4) {
          grass.push(makeItem(x, z, 0.78 + rng() * 0.62, -0.03))
        }
      }
    }

    // Creeping beach morning glory vines with lavender-pink blossoms trailing onto dry sand
    const vineCoords: [number, number][] = [
      [-1.8, 3.3],
      [2.8, 2.2],
      [5.4, 2.1],
      [-4.8, 1.2],
      [0.6, -5.2],
      [-3.2, -4.6],
      [6.2, -1.8],
      [-6.5, -0.6],
    ]
    for (const [vx, vz] of vineCoords) {
      if (getIslandHeight(vx, vz) > 0.78) {
        vines.push(makeItem(vx, vz, 0.88 + rng() * 0.35, -0.01))
      }
    }

    // Fallen crimson-coral hibiscus blossoms as delicate pops of tropical color
    const flowerCoords: [number, number][] = [
      [5.55, 2.95],
      [-2.1, 3.6],
      [0.9, 5.1],
      [3.8, 2.7],
      [-3.6, 2.3],
    ]
    for (const [hx, hz] of flowerCoords) {
      flowers.push(makeItem(hx, hz, 1.15 + rng() * 0.35, 0.01))
    }

    return { grass, ferns, vines, flowers }
  }, [])

  return (
    <group>
      {geos.fern &&
        placements.ferns.map((f, i) => (
          <mesh
            key={`fern-${i}`}
            geometry={geos.fern}
            material={windMat}
            position={[f.x, f.y, f.z]}
            rotation={[f.tiltX, f.rotY, f.tiltZ]}
            scale={f.scale}
            castShadow
            receiveShadow
          />
        ))}

      {geos.grass &&
        placements.grass.map((g, i) => (
          <mesh
            key={`grass-${i}`}
            geometry={geos.grass}
            material={windMat}
            position={[g.x, g.y, g.z]}
            rotation={[g.tiltX, g.rotY, g.tiltZ]}
            scale={g.scale}
            castShadow
            receiveShadow
          />
        ))}

      {geos.morningGlory &&
        placements.vines.map((v, i) => (
          <mesh
            key={`vine-${i}`}
            geometry={geos.morningGlory}
            material={blossomMat}
            position={[v.x, v.y, v.z]}
            rotation={[v.tiltX, v.rotY, v.tiltZ]}
            scale={v.scale}
            receiveShadow
          />
        ))}

      {geos.hibiscus &&
        placements.flowers.map((fl, i) => (
          <mesh
            key={`hibiscus-${i}`}
            geometry={geos.hibiscus}
            material={blossomMat}
            position={[fl.x, fl.y, fl.z]}
            rotation={[fl.tiltX, fl.rotY, fl.tiltZ]}
            scale={fl.scale}
            castShadow
          />
        ))}
    </group>
  )
}
