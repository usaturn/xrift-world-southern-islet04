import { useFrame } from '@react-three/fiber'
import { useServerClock } from '@xrift/world-components'
import { useEffect, useMemo } from 'react'
import { BackSide, ShaderMaterial } from 'three'
import { SUN_DIRECTION, WORLD_CONFIG } from '../../constants'

export interface TropicalSkyProps {
  radius?: number
}

/**
 * Photorealistic tropical azure sky dome with rich cobalt-blue Rayleigh gradient
 * and bold, sculptural pure-white trade-wind cumulus clouds drifting slowly on
 * the shared server clock.
 */
export const TropicalSky: React.FC<TropicalSkyProps> = ({ radius = WORLD_CONFIG.skyRadius }) => {
  const { now } = useServerClock()

  const material = useMemo(() => {
    return new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: SUN_DIRECTION.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          const mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
          float v = 0.0;
          float a = 0.52;
          for (int i = 0; i < 5; i++) {
            v += a * valueNoise(p);
            p = rot * p * 2.03 + vec2(17.3, 11.9);
            a *= 0.48;
          }
          return v;
        }

        // Crisp puffy cauliflower billow noise for iconic tropical pure-white cumulus clouds
        float cumulusDensity(vec2 uv, float time) {
          vec2 wind = vec2(time * 0.012, -time * 0.007);
          vec2 p = uv + wind;

          // Distinct cloud islands separated by wide stretches of deep blue sky
          vec2 warp = vec2(fbm(p * 0.48 + vec2(3.1, 7.4)), fbm(p * 0.48 + vec2(8.7, 2.3)));
          float macro = fbm(p * 0.62 + (warp - 0.5) * 0.52);

          // Multi-scale puffy cauliflower lobes
          float puff1 = 1.0 - abs(valueNoise(p * 1.95 + warp * 0.35) * 2.0 - 1.0);
          float puff2 = 1.0 - abs(valueNoise(p * 4.2 - wind * 0.4) * 2.0 - 1.0);
          float puff3 = 1.0 - abs(valueNoise(p * 8.4 + wind * 0.2) * 2.0 - 1.0);

          float shape = macro * 0.72 + puff1 * 0.20 + puff2 * 0.11 + puff3 * 0.05;
          return smoothstep(0.57, 0.73, shape);
        }

        // Sculpted towering horizon cumulus silhouettes visible right at eye level above the sea!
        float horizonCumulus(vec3 dir, float time) {
          float az = atan(dir.z, dir.x);
          float elev = dir.y;
          if (elev < 0.005 || elev > 0.34) return 0.0;

          // Periodic angular coordinate (wrap at 2*PI seamlessly via cos/sin)
          vec2 ring = vec2(cos(az + time * 0.004), sin(az + time * 0.004));
          float bankMask = fbm(ring * 2.6 + vec2(4.1, 1.9));
          float towerH = 0.055 + 0.19 * smoothstep(0.42, 0.80, bankMask);
          float lobes = fbm(ring * 7.5 + vec2(0.0, elev * 14.0));
          float finePuff = 1.0 - abs(valueNoise(ring * 18.0 + vec2(elev * 32.0, 2.5)) * 2.0 - 1.0);

          float topEdge = towerH + (lobes - 0.48) * 0.085 + (finePuff - 0.5) * 0.028;
          // Crisp flat-ish tropical cumulus base right above horizon (elev ~ 0.025) and puffy towering dome tops
          float baseMask = smoothstep(0.015, 0.042, elev);
          float domeMask = 1.0 - smoothstep(topEdge - 0.028, topEdge + 0.012, elev);
          return clamp(baseMask * domeMask * smoothstep(0.44, 0.62, bankMask + lobes * 0.25), 0.0, 1.0);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          vec3 sunDir = normalize(uSunDir);
          float y = dir.y;
          float sunDot = max(dot(dir, sunDir), 0.0);

          // 1. Vivid Deep Tropical Azure Blue Sky (rich blue even at low eye-level angles!)
          vec3 zenithColor  = vec3(0.025, 0.21, 0.70);   // Deep Okinawa/Maldives sapphire zenith
          vec3 midSkyColor  = vec3(0.095, 0.45, 0.89);   // Vibrant clear tropical sky blue
          vec3 lowSkyColor  = vec3(0.32, 0.70, 0.96);    // Bright azure lower sky
          vec3 horizonColor = vec3(0.70, 0.89, 0.98);    // Clean crisp sea horizon band (narrow!)

          float elev = clamp(y, 0.0, 1.0);
          vec3 sky = mix(horizonColor, lowSkyColor, smoothstep(0.0, 0.10, elev));
          sky = mix(sky, midSkyColor, smoothstep(0.06, 0.34, elev));
          sky = mix(sky, zenithColor, pow(elev, 0.95));

          // Crisp solar Mie scattering halo & dazzling sun disk
          sky += vec3(0.14, 0.17, 0.18) * pow(sunDot, 5.0) * (1.0 - elev * 0.5);
          sky += vec3(1.0, 0.95, 0.84) * pow(sunDot, 24.0) * 0.26;
          sky += vec3(1.0, 0.98, 0.92) * pow(sunDot, 160.0) * 0.90;
          sky += vec3(3.4, 3.1, 2.7) * smoothstep(0.99935, 0.99975, sunDot);

          if (y > 0.002) {
            // 2. Sculpted Pure-White Towering Horizon Cumulus Banks (eye-level scenic backdrop!)
            float hc = horizonCumulus(dir, uTime);
            if (hc > 0.005) {
              // Self-lit top vs delicate cool-sky-tinted cloud base
              float hcTop = smoothstep(0.025, 0.16, y);
              float sunRim = 0.75 + 0.25 * max(dot(normalize(vec3(dir.x, 0.2, dir.z)), sunDir), 0.0);
              vec3 hcShadow = vec3(0.66, 0.80, 0.94);
              vec3 hcBright = vec3(1.12, 1.12, 1.13);
              vec3 hcCol = mix(hcShadow, hcBright, clamp(hcTop * 0.88 + 0.18, 0.0, 1.0) * sunRim);
              sky = mix(sky, hcCol, smoothstep(0.05, 0.65, hc) * 0.95);
            }

            // 3. Overhead Floating Pure-White Trade-Wind Cumulus Canopy
            float hPlane = 1.0 / (y + 0.18);
            vec2 cloudUV = dir.xz * hPlane * 1.25;

            float d0 = cumulusDensity(cloudUV, uTime);
            if (d0 > 0.005) {
              vec2 sunStep = normalize(sunDir.xz + vec2(1e-4)) * 0.095;
              float occ = 0.0;
              occ += cumulusDensity(cloudUV + sunStep * 0.6, uTime) * 0.34;
              occ += cumulusDensity(cloudUV + sunStep * 1.4, uTime) * 0.28;
              occ += cumulusDensity(cloudUV + sunStep * 2.4, uTime) * 0.22;
              occ += cumulusDensity(cloudUV + sunStep * 3.6, uTime) * 0.16;

              float directLight = exp(-occ * 1.45);
              float silverLining = pow(sunDot, 7.0) * (1.0 - d0 * 0.5) * 0.34;
              float puffCrest = smoothstep(0.2, 0.9, d0);

              vec3 cloudBright = vec3(1.14, 1.14, 1.15);          // Pure dazzling white sunlit cumulus
              vec3 cloudShadow = vec3(0.68, 0.80, 0.93);          // Clean crisp blue-tinted underside
              vec3 cloudCol = mix(cloudShadow, cloudBright, clamp(directLight * 0.86 + puffCrest * 0.26, 0.0, 1.0));
              cloudCol += vec3(1.0, 0.98, 0.94) * silverLining;

              float horizonFade = smoothstep(0.03, 0.15, y);
              float alpha = smoothstep(0.03, 0.42, d0) * horizonFade * 0.97;
              sky = mix(sky, cloudCol, alpha);
            }

            // Delicate high-altitude pure-white wispy cirrus accents
            vec2 cirrusUV = dir.xz / (y + 0.26) * 0.85 + vec2(uTime * 0.005, uTime * 0.002);
            float cirrus = smoothstep(0.66, 0.86, fbm(vec2(cirrusUV.x * 2.4, cirrusUV.y * 0.7)));
            sky = mix(sky, vec3(1.02, 1.02, 1.04), cirrus * smoothstep(0.14, 0.45, y) * 0.24);
          } else {
            sky = mix(horizonColor, vec3(0.05, 0.32, 0.58), smoothstep(0.0, -0.18, y));
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    })
  }, [])

  useEffect(() => {
    return () => {
      material.dispose()
    }
  }, [material])

  useFrame(() => {
    material.uniforms.uTime.value = (now() * 0.001) % 36000
  })

  return (
    <mesh renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[radius, 64, 40]} />
      <primitive object={material} attach="material" />
    </mesh>
  )
}
