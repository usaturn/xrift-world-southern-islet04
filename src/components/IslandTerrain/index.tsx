import { useTexture } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { RigidBody, TrimeshCollider } from '@react-three/rapier'
import { useServerClock, useXRift } from '@xrift/world-components'
import { useEffect, useMemo, useRef } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three'
import { SUN_DIRECTION } from '../../constants'
import { getIslandHeight, getIslandNormal } from '../../utils/islandMath'

/**
 * Builds a seamless polar-adaptive terrain BufferGeometry centered at (0,0)
 * with high radial density through the beach/swash zone (r = 0..24m).
 */
function createIslandGeometry(radialSegs: number, angularSegs: number, maxRadius: number): BufferGeometry {
  const numVerts = 1 + radialSegs * angularSegs
  const positions = new Float32Array(numVerts * 3)
  const normals = new Float32Array(numVerts * 3)
  const uvs = new Float32Array(numVerts * 2)
  const tmpN = new Vector3()

  // Center vertex (0, h(0,0), 0)
  positions[0] = 0
  positions[1] = getIslandHeight(0, 0)
  positions[2] = 0
  getIslandNormal(0, 0, tmpN)
  normals[0] = tmpN.x
  normals[1] = tmpN.y
  normals[2] = tmpN.z
  uvs[0] = 0
  uvs[1] = 0

  let vIdx = 1
  for (let ir = 1; ir <= radialSegs; ir++) {
    const t = ir / radialSegs
    // Non-linear radial distribution: super crisp across island + swash beach (0..22m), expanding to 64m seabed
    const r = maxRadius * (0.42 * t + 0.58 * t * t * t)
    for (let ia = 0; ia < angularSegs; ia++) {
      const ang = (ia / angularSegs) * Math.PI * 2
      const x = Math.cos(ang) * r
      const z = Math.sin(ang) * r
      const y = getIslandHeight(x, z)
      getIslandNormal(x, z, tmpN)

      positions[vIdx * 3] = x
      positions[vIdx * 3 + 1] = y
      positions[vIdx * 3 + 2] = z

      normals[vIdx * 3] = tmpN.x
      normals[vIdx * 3 + 1] = tmpN.y
      normals[vIdx * 3 + 2] = tmpN.z

      // World-space planar UVs (1 tile = 3.2m of crisp sand texture)
      uvs[vIdx * 2] = x / 3.2
      uvs[vIdx * 2 + 1] = z / 3.2
      vIdx++
    }
  }

  const indices: number[] = []
  // Inner triangle fan around center
  for (let ia = 0; ia < angularSegs; ia++) {
    const nextA = (ia + 1) % angularSegs
    indices.push(0, 1 + nextA, 1 + ia)
  }
  // Concentric quad rings
  for (let ir = 1; ir < radialSegs; ir++) {
    const ring0 = 1 + (ir - 1) * angularSegs
    const ring1 = 1 + ir * angularSegs
    for (let ia = 0; ia < angularSegs; ia++) {
      const nextA = (ia + 1) % angularSegs
      const a = ring0 + ia
      const b = ring0 + nextA
      const c = ring1 + ia
      const d = ring1 + nextA
      indices.push(a, b, d)
      indices.push(a, d, c)
    }
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setAttribute('normal', new BufferAttribute(normals, 3))
  geo.setAttribute('uv', new BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeBoundingSphere()
  return geo
}

/**
 * Synchronous terrain trimesh collider — mounted OUTSIDE <Suspense> so the ground
 * exists on frame 0 before textures/GLBs finish loading and PhysicsPlayer never falls through.
 */
export const IslandTerrainCollider: React.FC = () => {
  const { vertices, indices } = useMemo(() => {
    const geo = createIslandGeometry(56, 80, 34)
    const posAttr = geo.getAttribute('position') as BufferAttribute
    const idxAttr = geo.getIndex()
    const verts = new Float32Array(posAttr.array)
    const inds = idxAttr ? new Uint32Array(idxAttr.array) : new Uint32Array(0)
    geo.dispose()
    return { vertices: verts, indices: inds }
  }, [])

  return (
    <RigidBody type="fixed" colliders={false} restitution={0} friction={0.85}>
      <TrimeshCollider args={[vertices, indices]} />
    </RigidBody>
  )
}

export const IslandTerrain: React.FC = () => {
  const { baseUrl } = useXRift()
  const { now } = useServerClock()

  const [sandAlbedo, sandNormal, sandRoughness] = useTexture([
    `${baseUrl}sand_albedo.jpg`,
    `${baseUrl}sand_normal.png`,
    `${baseUrl}sand_roughness.jpg`,
  ])

  useMemo(() => {
    sandAlbedo.colorSpace = SRGBColorSpace
    for (const tex of [sandAlbedo, sandNormal, sandRoughness]) {
      tex.wrapS = RepeatWrapping
      tex.wrapT = RepeatWrapping
      tex.anisotropy = 8
      tex.needsUpdate = true
    }
  }, [sandAlbedo, sandNormal, sandRoughness])

  const visualGeo = useMemo(() => createIslandGeometry(110, 144, 64), [])

  const uniformsRef = useRef({
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIRECTION.clone() },
  })

  const material = useMemo(() => {
    const mat = new MeshStandardMaterial({
      map: sandAlbedo,
      normalMap: sandNormal,
      normalScale: new Vector2(0.85, 0.85),
      roughnessMap: sandRoughness,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 1.0,
    })

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniformsRef.current.uTime
      shader.uniforms.uSunDir = uniformsRef.current.uSunDir

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vWorldPos;
          varying vec3 vWorldNorm;
          `,
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vec4 wpSand = modelMatrix * vec4(transformed, 1.0);
          vWorldPos = wpSand.xyz;
          vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
          `,
        )

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uTime;
          uniform vec3 uSunDir;
          varying vec3 vWorldPos;
          varying vec3 vWorldNorm;

          float sandHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }

          float sandNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(sandHash(i), sandHash(i + vec2(1.0, 0.0)), u.x),
              mix(sandHash(i + vec2(0.0, 1.0)), sandHash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }

          // Exact shoreline swash height coupled with OceanWaves & islandMath.ts
          float swashWaveHeight(vec2 xz, float timeSec) {
            vec2 dir = xz / (length(xz) + 1e-4);
            float dirPhase = dot(dir, vec2(0.38, 0.925)) * 1.35;
            float c1 = timeSec * 0.78 - dirPhase;
            float c2 = timeSec * 0.51 + dirPhase * 0.55 + 1.9;
            float s1 = pow(0.5 + 0.5 * sin(c1 + 0.32 * sin(c1)), 1.4);
            float s2 = 0.5 + 0.5 * sin(c2 + 0.20 * sin(c2));
            return -0.09 + (s1 * 0.72 + s2 * 0.28) * 0.43;
          }

          // Animated cellular caustics for shallow underwater sand
          float causticPattern(vec2 p, float t) {
            vec2 p1 = p * 1.35 + vec2(t * 0.24, -t * 0.18);
            vec2 p2 = p * 1.65 + vec2(-t * 0.21, t * 0.26);
            float n1 = sin(p1.x * 2.1 + sin(p1.y * 2.3 + t * 0.8)) * cos(p1.y * 2.0 + cos(p1.x * 2.2 - t * 0.7));
            float n2 = sin(p2.x * 2.5 - cos(p2.y * 2.4 + t * 0.9)) * cos(p2.y * 2.3 + sin(p2.x * 2.1 + t * 0.6));
            float c = 1.0 - abs(n1 + n2) * 0.5;
            return pow(clamp(c, 0.0, 1.0), 4.5);
          }
          `,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          #include <map_fragment>
          // Blend secondary larger-scale sand variation & warm sunlit coral-sand tone (prevents stark snow-white glare)
          vec2 macroUV = vWorldPos.xz * 0.09;
          float macroVar = sandNoise(macroUV) * 0.65 + sandNoise(macroUV * 2.4 + 5.1) * 0.35;
          diffuseColor.rgb *= vec3(0.95, 0.88, 0.74) * mix(0.90, 1.06, macroVar);

          // Subtle lush humus / organic soil warming beneath the central palm knoll (y > 1.35m)
          float inlandT = smoothstep(1.25, 2.05, vWorldPos.y) * smoothstep(9.5, 3.0, length(vWorldPos.xz + vec2(0.8, 1.4)));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 0.73, 0.60), inlandT * 0.48);

          // --- DYNAMIC WAVE-COUPLED WET-SAND DARKENING ---
          float hSand = vWorldPos.y;
          float wNow = swashWaveHeight(vWorldPos.xz, uTime);
          // Trailing peak envelope: sand stays dark & glossy right after a wave retreats, then slowly dries
          float wPast1 = swashWaveHeight(vWorldPos.xz, uTime - 1.50);
          float wPast2 = swashWaveHeight(vWorldPos.xz, uTime - 3.20) - 0.02;
          float wPast3 = swashWaveHeight(vWorldPos.xz, uTime - 5.20) - 0.055;
          float wPeakRecent = max(wNow, max(wPast1, max(wPast2, wPast3)));

          // Organic shoreline capillary absorption noise so wet-dry edge looks naturally irregular
          float edgeNoise = (sandNoise(vWorldPos.xz * 0.85) - 0.5) * 0.11 + (sandNoise(vWorldPos.xz * 2.8) - 0.5) * 0.04;
          float effectiveH = hSand + edgeNoise;

          // 1. Saturated wet sand (underwater + freshly washed swash zone -> turns DARK moist sand!)
          float soaked = 1.0 - smoothstep(wPeakRecent - 0.01, wPeakRecent + 0.17, effectiveH);
          // Active sheen band right where wave just receded
          float freshFilm = 1.0 - smoothstep(wNow - 0.02, wPeakRecent + 0.09, effectiveH);
          // 2. Capillary damp transition band above the maximum swash reach
          float dampBand = 1.0 - smoothstep(0.20, 0.68, effectiveH);

          float wetness = clamp(max(soaked, dampBand * 0.62), 0.0, 1.0);

          // Physically accurate wet-sand darkening (internal reflection inside water-filled pores drops albedo sharply!)
          // Warm dry coral sand -> deep dark glossy wet espresso-charcoal sand!
          vec3 wetMultiplier = mix(vec3(1.0), vec3(0.165, 0.135, 0.11), pow(wetness, 0.80));
          // Extra darkening right along the active receding water meniscus
          wetMultiplier *= mix(1.0, 0.74, freshFilm * (1.0 - smoothstep(-0.08, 0.03, hSand - wNow)));
          diffuseColor.rgb *= wetMultiplier;

          // Subtle dark wrack-line organic mineral band just above high tide (y ~ 0.40..0.55m)
          float wrack = exp(-pow((effectiveH - 0.44) / 0.09, 2.0)) * sandNoise(vWorldPos.xz * 1.8);
          diffuseColor.rgb *= mix(1.0, 0.84, wrack * 0.45);
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          // Wet sand drops dramatically in roughness -> mirror-like wet sheen reflecting sky & white clouds!
          float wetRough = mix(roughnessFactor, 0.055, clamp(freshFilm * 0.98 + soaked * 0.88, 0.0, 1.0));
          roughnessFactor = mix(wetRough, roughnessFactor * 0.58, dampBand * (1.0 - soaked));
          `,
        )
        .replace(
          '#include <dithering_fragment>',
          /* glsl */ `
          // Add subtle wet-sand Fresnel sky sheen, dry quartz micro-glints & underwater sun caustics
          vec3 viewDirW = normalize(cameraPosition - vWorldPos);
          vec3 nW = normalize(vWorldNorm);
          float ndv = max(dot(nW, viewDirW), 0.0);
          float fresnelWet = pow(1.0 - ndv, 4.0);

          // Mirror-like thin water film gleam on freshly wetted dark sand above waterline
          float aboveWater = smoothstep(-0.02, 0.04, hSand - wNow);
          vec3 skyGlintCol = vec3(0.62, 0.84, 1.0);
          gl_FragColor.rgb += skyGlintCol * fresnelWet * freshFilm * aboveWater * 0.28;

          // Delicate quartz/coral sand grain sparkle on dry sunlit beach
          float dryMask = (1.0 - wetness) * smoothstep(0.35, 0.85, hSand);
          float grainCell = sandHash(floor(vWorldPos.xz * 72.0));
          vec3 halfV = normalize(normalize(uSunDir) + viewDirW);
          float sparkleAngle = pow(max(dot(nW, halfV), 0.0), 18.0);
          float sparkle = step(0.985, grainCell) * sparkleAngle * dryMask * 0.35;
          gl_FragColor.rgb += vec3(1.0, 0.97, 0.90) * sparkle;

          // Animated golden-cyan sunlight caustics on shallow submerged seabed
          float subDepth = max(0.0, wNow - hSand);
          float underwaterMask = smoothstep(0.02, 0.14, subDepth) * exp(-subDepth * 0.42);
          if (underwaterMask > 0.005) {
            float caust = causticPattern(vWorldPos.xz * 0.85, uTime);
            gl_FragColor.rgb += vec3(0.45, 0.82, 0.88) * caust * underwaterMask * 0.55;
          }

          #include <dithering_fragment>
          `,
        )
    }

    mat.customProgramCacheKey = () => 'southern-islet-dynamic-wet-sand-v1'
    return mat
  }, [sandAlbedo, sandNormal, sandRoughness])

  useEffect(() => {
    return () => {
      visualGeo.dispose()
      material.dispose()
    }
  }, [visualGeo, material])

  useFrame(() => {
    uniformsRef.current.uTime.value = (now() * 0.001) % 36000
  })

  return <mesh geometry={visualGeo} material={material} receiveShadow />
}
