import {
  BackSide,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Texture,
  WebGLRenderer,
} from 'three'
import { SUN_DIRECTION } from '../constants'

/**
 * Generates an environment PMREM texture matching our tropical azure sky,
 * bright sun disk, pure-white cumulus clouds, and turquoise sea bounce light.
 * This gives wet sand, glass bottles, glossy shells, wet coastal rocks, and
 * palm fronds authentic sky/sun/ocean specular reflections with zero network requests.
 */
export function createTropicalEnvironmentMap(gl: WebGLRenderer): Texture {
  const pmrem = new PMREMGenerator(gl)
  pmrem.compileEquirectangularShader()

  const envScene = new Scene()
  const geo = new SphereGeometry(50, 48, 32)
  const mat = new ShaderMaterial({
    side: BackSide,
    uniforms: {
      uSunDir: { value: SUN_DIRECTION.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;

        // Upper hemisphere: radiant tropical blue sky
        vec3 zenith = vec3(0.06, 0.34, 0.84);
        vec3 midSky = vec3(0.24, 0.62, 0.96);
        vec3 horizon = vec3(0.76, 0.92, 1.00);

        float upT = clamp(y, 0.0, 1.0);
        vec3 sky = mix(horizon, midSky, pow(upT, 0.42));
        sky = mix(sky, zenith, pow(upT, 1.15));

        // Subtle pure-white cumulus cloud energy in the reflections
        if (y > 0.04) {
          vec2 cuv = d.xz / (y + 0.22) * 1.4;
          float c = smoothstep(0.48, 0.72, fbm(cuv));
          float fade = smoothstep(0.04, 0.24, y);
          sky = mix(sky, vec3(1.15, 1.15, 1.18), c * fade * 0.72);
        }

        // Bright sun energy for crisp specular glints on wet sand & glass
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        sky += vec3(1.0, 0.95, 0.84) * pow(sunDot, 10.0) * 0.45;
        sky += vec3(6.5, 6.0, 5.2) * pow(sunDot, 220.0);

        // Lower hemisphere: luminous turquoise sea + warm sand bounce
        vec3 seaShallow = vec3(0.14, 0.54, 0.64);
        vec3 sandBounce = vec3(0.55, 0.50, 0.40);
        vec3 lower = mix(horizon * 0.85, mix(seaShallow, sandBounce, 0.32), smoothstep(0.0, -0.35, y));

        vec3 col = y >= 0.0 ? sky : lower;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })

  const mesh = new Mesh(geo, mat)
  envScene.add(mesh)
  const rt = pmrem.fromScene(envScene, 0.02)

  geo.dispose()
  mat.dispose()
  pmrem.dispose()

  return rt.texture
}
