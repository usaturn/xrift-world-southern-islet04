import { useTexture } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useServerClock, useXRift } from '@xrift/world-components'
import { useEffect, useMemo } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  LinearFilter,
  RepeatWrapping,
  ShaderMaterial,
} from 'three'
import {
  HEIGHTMAP_HALF_EXTENT,
  HEIGHTMAP_MAX_Y,
  HEIGHTMAP_MIN_Y,
  SUN_DIRECTION,
  WORLD_CONFIG,
} from '../../constants'

/**
 * Polar-adaptive ocean mesh: super-dense radial tessellation across the shoreline
 * and swash zone (r = 5.5..34m), smoothly expanding out to the horizon (860m).
 */
function createOceanGeometry(angularSegs = 180): BufferGeometry {
  const radii: number[] = []
  // Dense inner swash & surf rings (5.5m -> 28m, ~0.28m spacing)
  for (let i = 0; i <= 76; i++) {
    const t = i / 76
    radii.push(5.5 + t * 22.5)
  }
  // Mid turquoise lagoon & outer reef rings (28m -> 95m)
  for (let i = 1; i <= 28; i++) {
    const t = i / 28
    radii.push(28.0 + (t * t) * 67.0)
  }
  // Open ocean out to horizon (95m -> 860m)
  for (let i = 1; i <= 28; i++) {
    const t = i / 28
    radii.push(95.0 + (t * t * t) * (WORLD_CONFIG.oceanRadius - 95.0))
  }

  const ringCount = radii.length
  const positions = new Float32Array(ringCount * angularSegs * 3)
  const uvs = new Float32Array(ringCount * angularSegs * 2)

  let ptr = 0
  let uvPtr = 0
  for (let ir = 0; ir < ringCount; ir++) {
    const r = radii[ir]
    for (let ia = 0; ia < angularSegs; ia++) {
      const ang = (ia / angularSegs) * Math.PI * 2
      const x = Math.cos(ang) * r
      const z = Math.sin(ang) * r
      positions[ptr++] = x
      positions[ptr++] = 0
      positions[ptr++] = z
      uvs[uvPtr++] = x * 0.05
      uvs[uvPtr++] = z * 0.05
    }
  }

  const indices: number[] = []
  for (let ir = 0; ir < ringCount - 1; ir++) {
    const r0 = ir * angularSegs
    const r1 = (ir + 1) * angularSegs
    for (let ia = 0; ia < angularSegs; ia++) {
      const nextA = (ia + 1) % angularSegs
      const a = r0 + ia
      const b = r0 + nextA
      const c = r1 + ia
      const d = r1 + nextA
      indices.push(a, b, d)
      indices.push(a, d, c)
    }
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setAttribute('uv', new BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeBoundingSphere()
  return geo
}

export const OceanWaves: React.FC = () => {
  const { baseUrl } = useXRift()
  const { now } = useServerClock()

  const [heightTex, waterNormal, foamMask] = useTexture([
    `${baseUrl}island_height.png`,
    `${baseUrl}water_normal.png`,
    `${baseUrl}foam_mask.png`,
  ])

  useMemo(() => {
    // Heightmap is stored with row 0 = z = -64, flipY=false so uv.y = (z + 64)/128 matches directly
    heightTex.flipY = false
    heightTex.wrapS = ClampToEdgeWrapping
    heightTex.wrapT = ClampToEdgeWrapping
    heightTex.minFilter = LinearFilter
    heightTex.magFilter = LinearFilter
    heightTex.generateMipmaps = false
    heightTex.needsUpdate = true

    for (const tex of [waterNormal, foamMask]) {
      tex.wrapS = RepeatWrapping
      tex.wrapT = RepeatWrapping
      tex.anisotropy = 8
      tex.needsUpdate = true
    }
  }, [heightTex, waterNormal, foamMask])

  const geometry = useMemo(() => createOceanGeometry(180), [])

  const material = useMemo(() => {
    return new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: SUN_DIRECTION.clone() },
        uHeightMap: { value: heightTex },
        uWaterNormal: { value: waterNormal },
        uFoamMask: { value: foamMask },
        uHalfExtent: { value: HEIGHTMAP_HALF_EXTENT },
        uMinY: { value: HEIGHTMAP_MIN_Y },
        uMaxY: { value: HEIGHTMAP_MAX_Y },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uHeightMap;
        uniform float uHalfExtent;
        uniform float uMinY;
        uniform float uMaxY;

        varying vec3 vWorldPos;
        varying vec3 vWaveNormal;
        varying float vCrest;
        varying float vSwashVel;
        varying float vTerrainH;

        float sampleTerrainHeight(vec2 xz) {
          vec2 uv = (xz + uHalfExtent) / (uHalfExtent * 2.0);
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            return uMinY;
          }
          vec3 enc = texture2D(uHeightMap, uv).rgb;
          float hNorm = (enc.r * 255.0 * 256.0 + enc.g * 255.0) / 65535.0;
          return mix(uMinY, uMaxY, hNorm);
        }

        // Exact shared swash run-up / recession height matching IslandTerrain & islandMath.ts
        float swashWaveHeight(vec2 xz, float timeSec) {
          vec2 dir = xz / (length(xz) + 1e-4);
          float dirPhase = dot(dir, vec2(0.38, 0.925)) * 1.35;
          float c1 = timeSec * 0.78 - dirPhase;
          float c2 = timeSec * 0.51 + dirPhase * 0.55 + 1.9;
          float s1 = pow(0.5 + 0.5 * sin(c1 + 0.32 * sin(c1)), 1.4);
          float s2 = 0.5 + 0.5 * sin(c2 + 0.20 * sin(c2));
          return -0.09 + (s1 * 0.72 + s2 * 0.28) * 0.43;
        }

        // Combined ocean surface elevation (open Gerstner swells + shoaling shoreline waves + swash)
        vec3 evalOceanSurface(vec2 xz, float t, float terrainH, out float crest, out float swashVel) {
          float dist = length(xz);
          float depthApprox = max(0.0, -terrainH);

          // Open-ocean attenuation near very shallow shore
          float openWeight = smoothstep(0.15, 2.8, depthApprox);
          float farFade = 1.0 - smoothstep(180.0, 720.0, dist);
          float gAmp = openWeight * farFade;

          vec3 disp = vec3(0.0);
          // 4 directional Gerstner swells (primary rolling from SSE toward island)
          vec2 d1 = normalize(vec2(-0.36, -0.93));
          float ph1 = dot(xz, d1) * 0.24 - t * 1.15;
          disp.xz += d1 * (0.14 * gAmp * cos(ph1));
          disp.y += 0.17 * gAmp * sin(ph1);

          vec2 d2 = normalize(vec2(-0.68, -0.73));
          float ph2 = dot(xz, d2) * 0.42 - t * 1.52 + 1.3;
          disp.xz += d2 * (0.08 * gAmp * cos(ph2));
          disp.y += 0.095 * gAmp * sin(ph2);

          vec2 d3 = normalize(vec2(0.45, -0.89));
          float ph3 = dot(xz, d3) * 0.68 - t * 1.95 + 2.7;
          disp.y += 0.048 * gAmp * sin(ph3);

          vec2 d4 = normalize(vec2(-0.18, 0.98));
          float ph4 = dot(xz, d4) * 1.15 - t * 2.45 + 0.6;
          disp.y += 0.022 * gAmp * sin(ph4);

          // Refracted shoaling wave trains rolling directionally from SSE and wrapping organically around the islet
          float shoreZone = smoothstep(5.5, 0.25, depthApprox) * smoothstep(-0.35, 0.05, depthApprox);
          vec2 radialDir = xz / (dist + 1e-4);
          float dirBias = dot(radialDir, vec2(0.38, 0.925));
          // Windward exposure (SSE facing beach receives stronger curling surf than sheltered leeward side)
          float windward = 0.45 + 0.55 * smoothstep(-0.6, 0.85, dirBias);
          // Directional wave propagation + gentle radial island refraction + organic angular warp (NO bullseye ring!)
          float angWarp = sin(atan(xz.y, xz.x) * 3.0 + 0.7) * 1.15 + cos(atan(xz.y, xz.x) * 5.0 - 1.1) * 0.55;
          float shoalPhase = dot(xz, d1) * 0.46 + dist * 0.28 + t * 1.65 + angWarp;
          float shoalWave = sin(shoalPhase + 0.34 * sin(shoalPhase));
          float shoalHeight = (shoalWave * 0.5 + 0.5) * 0.13 * shoreZone * windward;
          disp.y += shoalHeight;

          // Shoreline swash run-up & backwash sheet (exact match with wet-sand shader!)
          float swashMask = 1.0 - smoothstep(0.05, 1.85, depthApprox);
          float wNow = swashWaveHeight(xz, t);
          float wPrev = swashWaveHeight(xz, t - 0.15);
          swashVel = (wNow - wPrev) / 0.15;

          // Smoothly blend open sea mean level (0.0) into the exact swash run-up elevation near shore
          disp.y = mix(disp.y, wNow + 0.014 * sin(shoalPhase * 1.7), swashMask);

          // Crest factor for turquoise subsurface scattering & patchy organic breaking whitewater
          crest = clamp(
            max(0.0, sin(ph1)) * 0.42 * gAmp +
            smoothstep(0.58, 0.98, shoalWave) * shoreZone * windward * 0.78,
            0.0,
            1.0
          );

          return vec3(xz.x + disp.x, disp.y, xz.y + disp.z);
        }

        void main() {
          vec4 baseWorld = modelMatrix * vec4(position, 1.0);
          vec2 xz = baseWorld.xz;
          float h0 = sampleTerrainHeight(xz);
          vTerrainH = h0;

          float crest0;
          float sVel;
          vec3 p0 = evalOceanSurface(xz, uTime, h0, crest0, sVel);

          // Finite-difference geometric wave normal
          float eps = 0.22;
          float dummyC, dummyV;
          vec3 px = evalOceanSurface(xz + vec2(eps, 0.0), uTime, sampleTerrainHeight(xz + vec2(eps, 0.0)), dummyC, dummyV);
          vec3 pz = evalOceanSurface(xz + vec2(0.0, eps), uTime, sampleTerrainHeight(xz + vec2(0.0, eps)), dummyC, dummyV);
          vec3 n = normalize(cross(pz - p0, px - p0));

          vWorldPos = p0;
          vWaveNormal = n;
          vCrest = crest0;
          vSwashVel = sVel;

          gl_Position = projectionMatrix * viewMatrix * vec4(p0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform sampler2D uHeightMap;
        uniform sampler2D uWaterNormal;
        uniform sampler2D uFoamMask;
        uniform float uHalfExtent;
        uniform float uMinY;
        uniform float uMaxY;

        varying vec3 vWorldPos;
        varying vec3 vWaveNormal;
        varying float vCrest;
        varying float vSwashVel;
        varying float vTerrainH;

        float sampleTerrainHeight(vec2 xz) {
          vec2 uv = (xz + uHalfExtent) / (uHalfExtent * 2.0);
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            return uMinY;
          }
          vec3 enc = texture2D(uHeightMap, uv).rgb;
          float hNorm = (enc.r * 255.0 * 256.0 + enc.g * 255.0) / 65535.0;
          return mix(uMinY, uMaxY, hNorm);
        }

        void main() {
          // Per-pixel exact water depth above island sand/seabed
          float terrainH = sampleTerrainHeight(vWorldPos.xz);
          float waterDepth = vWorldPos.y - terrainH;

          // Clean feathered shoreline cutoff where water surface dips below dry sand
          if (waterDepth < -0.015) discard;

          vec3 viewVec = cameraPosition - vWorldPos;
          float viewDist = length(viewVec);
          vec3 V = viewVec / max(viewDist, 1e-4);
          vec3 L = normalize(uSunDir);

          // Multi-scale scrolling capillary wave normal maps
          float distAtten = 1.0 - smoothstep(45.0, 320.0, viewDist);
          vec2 uv1 = vWorldPos.xz * 0.14 + vec2(-uTime * 0.032, -uTime * 0.048);
          vec2 uv2 = vWorldPos.xz * 0.29 + vec2(uTime * 0.026, -uTime * 0.034);
          vec2 uv3 = vWorldPos.xz * 0.62 + vec2(-uTime * 0.042, uTime * 0.022);

          vec3 n1 = texture2D(uWaterNormal, uv1).xyz * 2.0 - 1.0;
          vec3 n2 = texture2D(uWaterNormal, uv2).xyz * 2.0 - 1.0;
          vec3 n3 = texture2D(uWaterNormal, uv3).xyz * 2.0 - 1.0;

          // Combine capillary ripples (converted from tangent XY-Z to world XZ-Y) with geometric wave normal
          float rippleAmp = (0.28 + 0.14 * smoothstep(0.0, 0.8, waterDepth)) * (0.35 + 0.65 * distAtten);
          vec3 rippleN = normalize(vec3(
            (n1.x * 0.55 + n2.x * 0.35 + n3.x * 0.20) * rippleAmp,
            1.0,
            (n1.y * 0.55 + n2.y * 0.35 + n3.y * 0.20) * rippleAmp
          ));
          vec3 N = normalize(vec3(
            vWaveNormal.x + rippleN.x,
            vWaveNormal.y * rippleN.y,
            vWaveNormal.z + rippleN.z
          ));

          // Physically inspired Beer-Lambert tropical lagoon -> deep sapphire water tint
          float dPos = max(0.0, waterDepth);
          vec3 shallowTint = vec3(0.18, 0.82, 0.78);   // Crystal tropical aquamarine
          vec3 midTint     = vec3(0.03, 0.54, 0.66);   // Radiant Okinawa turquoise
          vec3 deepTint    = vec3(0.015, 0.18, 0.38);  // Deep open-ocean cobalt sapphire

          vec3 waterBody = mix(shallowTint, midTint, smoothstep(0.15, 1.8, dPos));
          waterBody = mix(waterBody, deepTint, smoothstep(1.6, 7.5, dPos));

          // Subsurface scattering glow inside thin turquoise wave crests when backlit/lit by sun
          float sssView = pow(clamp(dot(V, -L + N * 0.45), 0.0, 1.0), 3.0);
          float sssFactor = (vCrest * 0.75 + smoothstep(1.8, 0.15, dPos) * 0.35) * (0.45 + 0.55 * sssView);
          waterBody += vec3(0.06, 0.52, 0.48) * sssFactor * 0.48;

          // Schlick Fresnel sky & white-cloud reflection
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 4.6);

          vec3 R = reflect(-V, N);
          float reflElev = clamp(R.y, 0.0, 1.0);
          // Match upgraded vibrant tropical sky blue in water Fresnel reflections!
          vec3 skyHorizon = vec3(0.70, 0.89, 0.98);
          vec3 skyMid = vec3(0.095, 0.45, 0.89);
          vec3 skyZenith = vec3(0.025, 0.21, 0.70);
          vec3 skyRefl = mix(skyHorizon, skyMid, pow(reflElev, 0.35));
          skyRefl = mix(skyRefl, skyZenith, pow(reflElev, 1.05));

          // Subtle reflected bright white cloud patches in the water surface
          vec2 reflCloudUV = R.xz / (reflElev + 0.25) * 0.35 + vec2(uTime * 0.004, -uTime * 0.002);
          float reflCloud = texture2D(uFoamMask, reflCloudUV * 0.3).b;
          skyRefl = mix(skyRefl, vec3(0.98, 0.99, 1.0), smoothstep(0.58, 0.82, reflCloud) * smoothstep(0.05, 0.35, reflElev) * 0.52);

          // Crisp GGX-like sun specular sparkle path across the waves
          vec3 H = normalize(L + V);
          float ndh = max(dot(N, H), 0.0);
          float specTight = pow(ndh, 420.0) * 3.6;
          float specBroad = pow(ndh, 48.0) * 0.34;
          vec3 sunSpec = vec3(1.0, 0.96, 0.86) * (specTight + specBroad);

          // Combine refraction body + Fresnel reflection + sun sparkle
          vec3 color = mix(waterBody, skyRefl, clamp(fresnel * 0.92, 0.04, 0.94)) + sunSpec;

          // --- MULTI-LAYERED LACY SEA FOAM (Swash Lip + Receding Lace + Breaking Surf + Headland Splash) ---
          vec2 fUV1 = vWorldPos.xz * 0.36 + vec2(uTime * 0.018, -uTime * 0.024);
          vec2 fUV2 = vWorldPos.xz * 0.78 + vec2(-uTime * 0.028, uTime * 0.016);
          vec3 fSample1 = texture2D(uFoamMask, fUV1).rgb;
          vec3 fSample2 = texture2D(uFoamMask, fUV2).rgb;
          float lacyWeb = clamp(fSample1.r * 0.70 + fSample2.g * 0.50, 0.0, 1.0);
          float frothy = clamp(fSample1.b * 0.6 + fSample2.r * 0.5, 0.0, 1.0);

          // 1. Feathered organic leading foam lip right where swash sheet meets the sand (broken up by lacy webs!)
          float surgeBoost = smoothstep(-0.18, 0.24, vSwashVel);
          float windwardFrag = 0.52 + 0.48 * smoothstep(-0.5, 0.85, dot(normalize(vWorldPos.xz + vec2(1e-4)), vec2(0.38, 0.925)));
          float noiseBreak = fSample1.b * 0.65 + fSample2.b * 0.35;
          float lipWidth = (0.045 + surgeBoost * 0.075) * (0.55 + 0.75 * noiseBreak) * windwardFrag;
          float edgeLip = (1.0 - smoothstep(0.0, lipWidth, dPos)) * smoothstep(-0.012, 0.022, waterDepth);
          float lipFoam = edgeLip * smoothstep(0.28 - surgeBoost * 0.14, 0.78, lacyWeb * 0.85 + 0.22);

          // 2. Trailing lacy bubble-web foam across shallow backwash sheet (depth 0.03..0.52m)
          float shallowBand = smoothstep(0.01, 0.07, dPos) * (1.0 - smoothstep(0.14, 0.58, dPos));
          float trailingLace = shallowBand * smoothstep(0.48, 0.84, lacyWeb) * (0.42 + 0.42 * surgeBoost) * windwardFrag;

          // 3. Patchy offshore breaking shoaling wave crest foam (only on windward peaks, no uniform ring!)
          float crestFoam = smoothstep(0.54, 0.95, vCrest) * smoothstep(0.22, 0.52, dPos) * (1.0 - smoothstep(1.0, 2.2, dPos));
          crestFoam *= smoothstep(0.46, 0.82, frothy * noiseBreak * 1.35);

          // 4. Extra frothy whitewater wrapping around the WNW rocky headland
          float rockDist = length(vWorldPos.xz - vec2(-10.2, -1.8));
          float rockSplash = (1.0 - smoothstep(2.2, 6.8, rockDist)) * (1.0 - smoothstep(0.05, 0.85, dPos)) * smoothstep(0.32, 0.78, lacyWeb);

          float totalFoam = clamp(max(max(lipFoam * 0.92, trailingLace * 0.70), max(crestFoam * 0.70, rockSplash * 0.85)), 0.0, 1.0);
          // Warm sunlit pure-white foam with subtle cool shadow depth
          vec3 foamColor = mix(vec3(0.84, 0.93, 0.97), vec3(1.0, 0.995, 0.98), clamp(dot(N, L) * 0.5 + 0.55, 0.0, 1.0));
          color = mix(color, foamColor, totalFoam);

          // Smooth depth-based transparency: ultra-clear at beach edge showing dark wet sand & caustics!
          float depthAlpha = 1.0 - exp(-dPos * 2.15);
          float edgeFeather = smoothstep(-0.012, 0.022, waterDepth);
          float alpha = clamp(max(depthAlpha * 0.94 + fresnel * 0.42, totalFoam * 0.96), 0.0, 0.99) * edgeFeather;

          // Atmospheric distance blend into bright tropical horizon mist
          float horizonFog = smoothstep(180.0, 780.0, viewDist);
          color = mix(color, skyHorizon, horizonFog * 0.96);
          alpha = mix(alpha, 1.0, horizonFog);

          gl_FragColor = vec4(color, alpha);
        }
      `,
    })
  }, [heightTex, waterNormal, foamMask])

  useEffect(() => {
    return () => {
      geometry.dispose()
      material.dispose()
    }
  }, [geometry, material])

  useFrame(() => {
    material.uniforms.uTime.value = (now() * 0.001) % 36000
  })

  return <mesh geometry={geometry} material={material} renderOrder={1} />
}
