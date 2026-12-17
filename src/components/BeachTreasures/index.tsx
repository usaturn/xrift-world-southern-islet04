import { Text, useGLTF, useTexture } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { RigidBody } from '@react-three/rapier'
import {
  BillboardY,
  Grabbable,
  Interactable,
  Seat,
  useServerClock,
  useXRift,
} from '@xrift/world-components'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Color,
} from 'three'
import { createRng, getIslandHeight, getIslandNormal, getShoreSwashHeight } from '../../utils/islandMath'

type ShellKind = 'Conch' | 'Scallop' | 'Auger' | 'Cowrie' | 'Starfish' | 'CoralBranch'

interface ScatteredItem {
  kind: ShellKind
  x: number
  y: number
  z: number
  rot: [number, number, number]
  scale: number
}

interface SeaGlassItem {
  variant: 'A' | 'B'
  x: number
  y: number
  z: number
  rotY: number
  scale: number
}

export const BeachTreasures: React.FC = () => {
  const { baseUrl } = useXRift()
  const { now } = useServerClock()

  const shellsGltf = useGLTF(`${baseUrl}shells.glb`)
  const bottlesGltf = useGLTF(`${baseUrl}bottles.glb`)
  const propsGltf = useGLTF(`${baseUrl}beach_props.glb`)

  const [driftAlbedo, driftNormal] = useTexture([
    `${baseUrl}driftwood_albedo.jpg`,
    `${baseUrl}driftwood_normal.png`,
  ])

  useMemo(() => {
    driftAlbedo.colorSpace = SRGBColorSpace
    for (const tex of [driftAlbedo, driftNormal]) {
      tex.wrapS = RepeatWrapping
      tex.wrapT = RepeatWrapping
      tex.anisotropy = 4
      tex.needsUpdate = true
    }
  }, [driftAlbedo, driftNormal])

  const [noteOpen, setNoteOpen] = useState(false)
  const bobbingBottleRef = useRef<Group>(null)

  const geos = useMemo(() => {
    const get = (scene: Group, name: string) => (scene.getObjectByName(name) as Mesh | undefined)?.geometry ?? null
    return {
      Conch: get(shellsGltf.scene, 'Conch'),
      Scallop: get(shellsGltf.scene, 'Scallop'),
      Auger: get(shellsGltf.scene, 'Auger'),
      Cowrie: get(shellsGltf.scene, 'Cowrie'),
      Starfish: get(shellsGltf.scene, 'Starfish'),
      CoralBranch: get(shellsGltf.scene, 'CoralBranch'),

      BottleEmerald: get(bottlesGltf.scene, 'BottleEmerald'),
      BottleEmeraldCork: get(bottlesGltf.scene, 'BottleEmeraldCork'),
      BottleEmeraldScroll: get(bottlesGltf.scene, 'BottleEmeraldScroll'),
      BottleAqua: get(bottlesGltf.scene, 'BottleAqua'),
      BottleAquaCork: get(bottlesGltf.scene, 'BottleAquaCork'),
      BottleAmber: get(bottlesGltf.scene, 'BottleAmber'),
      SeaGlassA: get(bottlesGltf.scene, 'SeaGlassA'),
      SeaGlassB: get(bottlesGltf.scene, 'SeaGlassB'),

      DriftwoodBench: get(propsGltf.scene, 'DriftwoodBench'),
      DriftwoodBranch: get(propsGltf.scene, 'DriftwoodBranch'),
    }
  }, [shellsGltf.scene, bottlesGltf.scene, propsGltf.scene])

  // Physically based materials: real refractive sea-glass bottles, glossy nacre shells, weathered driftwood
  const mats = useMemo(() => {
    const shellGloss = new MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.15,
    })

    const coralMatte = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.0,
    })

    const glassEmerald = new MeshPhysicalMaterial({
      color: new Color('#3ca86a'),
      attenuationColor: new Color('#167a44'),
      attenuationDistance: 0.18,
      transmission: 0.88,
      opacity: 1,
      transparent: true,
      ior: 1.52,
      thickness: 0.16,
      roughness: 0.09,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.6,
    })

    const glassAqua = new MeshPhysicalMaterial({
      color: new Color('#7be2e8'),
      attenuationColor: new Color('#2db8c8'),
      attenuationDistance: 0.22,
      transmission: 0.9,
      opacity: 1,
      transparent: true,
      ior: 1.52,
      thickness: 0.14,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.6,
    })

    const glassAmber = new MeshPhysicalMaterial({
      color: new Color('#c97a2b'),
      attenuationColor: new Color('#8a410c'),
      attenuationDistance: 0.16,
      transmission: 0.82,
      opacity: 1,
      transparent: true,
      ior: 1.52,
      thickness: 0.14,
      roughness: 0.18,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.4,
    })

    const seaGlassFrostedEmerald = new MeshPhysicalMaterial({
      color: new Color('#4ac482'),
      transmission: 0.72,
      transparent: true,
      ior: 1.5,
      thickness: 0.05,
      roughness: 0.36,
      envMapIntensity: 1.2,
    })

    const seaGlassFrostedAqua = new MeshPhysicalMaterial({
      color: new Color('#7ae8f0'),
      transmission: 0.75,
      transparent: true,
      ior: 1.5,
      thickness: 0.05,
      roughness: 0.32,
      envMapIntensity: 1.2,
    })

    const cork = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
    })

    const parchment = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.0,
    })

    const driftwood = new MeshStandardMaterial({
      map: driftAlbedo,
      normalMap: driftNormal,
      normalScale: new Vector2(1.15, 1.15),
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
    })

    const notePaper = new MeshStandardMaterial({
      color: '#f4e8cd',
      roughness: 0.88,
    })

    return {
      shellGloss,
      coralMatte,
      glassEmerald,
      glassAqua,
      glassAmber,
      seaGlassFrostedEmerald,
      seaGlassFrostedAqua,
      cork,
      parchment,
      driftwood,
      notePaper,
    }
  }, [driftAlbedo, driftNormal])

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose())
    }
  }, [mats])

  // Natural high-tide wrack-line scattering of shells, starfish, coral & sea-glass
  const scatter = useMemo(() => {
    const rng = createRng(987654)
    const items: ScatteredItem[] = []
    const seaGlass: SeaGlassItem[] = []

    const kinds: ShellKind[] = ['Conch', 'Scallop', 'Scallop', 'Auger', 'Auger', 'Cowrie', 'Cowrie', 'CoralBranch']

    // Curated hero specimens right around the main crescent beach & spawn vista so they are immediately visible
    const curated: [ShellKind, number, number, number][] = [
      ['Conch', 1.1, 8.6, 1.55],
      ['Starfish', 2.9, 8.9, 1.45],
      ['Scallop', 0.3, 8.1, 1.5],
      ['CoralBranch', 3.6, 7.6, 1.5],
      ['Starfish', -2.6, 9.1, 1.35],
      ['Conch', 6.8, 5.8, 1.45],
      ['Auger', 2.0, 8.4, 1.55],
      ['Cowrie', 1.6, 8.9, 1.6],
      ['Starfish', 8.9, 3.6, 1.3],
      ['CoralBranch', -4.5, 7.2, 1.4],
    ]
    for (const [kind, x, z, scale] of curated) {
      const n = getIslandNormal(x, z)
      items.push({
        kind,
        x,
        y: getIslandHeight(x, z) + (kind === 'Starfish' ? 0.008 : 0.015),
        z,
        rot: [n.z * 0.65, rng() * Math.PI * 2, -n.x * 0.65],
        scale,
      })
    }

    // Organic wrack-line scatter all around the island's high-tide arc (h in [0.16..0.78m])
    for (let i = 0; i < 95; i++) {
      const ang = rng() * Math.PI * 2
      // Search radially outward for the tide-line elevation
      let chosenX = 0
      let chosenZ = 0
      let found = false
      for (let r = 7.0; r <= 17.5; r += 0.45) {
        const cx = Math.cos(ang) * r
        const cz = Math.sin(ang) * r
        const h = getIslandHeight(cx, cz)
        if (h >= 0.14 && h <= 0.78) {
          chosenX = cx + (rng() - 0.5) * 0.9
          chosenZ = cz + (rng() - 0.5) * 0.9
          found = true
          break
        }
      }
      if (!found) continue
      const h = getIslandHeight(chosenX, chosenZ)
      if (h < 0.08 || h > 0.95) continue

      const kind = kinds[Math.floor(rng() * kinds.length)]
      const n = getIslandNormal(chosenX, chosenZ)
      items.push({
        kind,
        x: chosenX,
        y: h + 0.012,
        z: chosenZ,
        rot: [n.z * 0.7 + (rng() - 0.5) * 0.2, rng() * Math.PI * 2, -n.x * 0.7 + (rng() - 0.5) * 0.2],
        scale: 0.9 + rng() * 0.75,
      })
    }

    // Wave-tumbled frosted sea-glass shards sparkling along the wet-to-damp shoreline
    for (let i = 0; i < 28; i++) {
      const ang = 0.2 + rng() * 2.5 // Concentrated along sunny southern/eastern beach
      const r = 8.5 + rng() * 6.5
      const sx = Math.cos(ang) * r
      const sz = Math.sin(ang) * r
      const sh = getIslandHeight(sx, sz)
      if (sh > 0.06 && sh < 0.55) {
        seaGlass.push({
          variant: i % 2 === 0 ? 'A' : 'B',
          x: sx,
          y: sh + 0.008,
          z: sz,
          rotY: rng() * Math.PI * 2,
          scale: 1.0 + rng() * 0.7,
        })
      }
    }

    return { items, seaGlass }
  }, [])

  // Animate the floating corked message bottle bobbing naturally in the shallow gentle surf!
  useFrame(() => {
    if (!bobbingBottleRef.current) return
    const t = (now() * 0.001) % 36000
    const bx = 4.6 + Math.sin(t * 0.35) * 0.22
    const bz = 10.6 + Math.sin(t * 0.78 - 1.2) * 0.32
    const waterY = getShoreSwashHeight(bx, bz, t)
    const groundY = getIslandHeight(bx, bz)
    const floatY = Math.max(groundY + 0.055, waterY + 0.015)

    bobbingBottleRef.current.position.set(bx, floatY, bz)
    bobbingBottleRef.current.rotation.set(
      Math.PI * 0.48 + Math.sin(t * 1.45) * 0.14,
      0.85 + Math.sin(t * 0.42) * 0.35,
      Math.cos(t * 1.15) * 0.18,
    )
  })

  // Key hero positions
  const heroBottleX = 2.45
  const heroBottleZ = 7.95
  const heroBottleY = getIslandHeight(heroBottleX, heroBottleZ)

  const aquaBottleX = -0.85
  const aquaBottleZ = 8.35
  const aquaBottleY = getIslandHeight(aquaBottleX, aquaBottleZ)

  const amberBottleX = 5.95
  const amberBottleZ = 4.15
  const amberBottleY = getIslandHeight(amberBottleX, amberBottleZ)

  const benchX = 5.1
  const benchZ = 3.1
  const benchY = getIslandHeight(benchX, benchZ)

  const grabbableConchX = 1.9
  const grabbableConchZ = 6.9
  const grabbableConchY = getIslandHeight(grabbableConchX, grabbableConchZ)

  return (
    <group>
      {/* ========== HERO MESSAGE IN A BOTTLE (Emerald Glass + Cork + Parchment Scroll, Interactable) ========== */}
      <group position={[heroBottleX, heroBottleY + 0.048, heroBottleZ]} rotation={[1.38, 0.55, 0.25]} scale={1.25}>
        <Interactable
          id="hero-message-bottle"
          onInteract={() => setNoteOpen((prev) => !prev)}
          interactionText={noteOpen ? '手紙をしまう' : 'ボトルの手紙を読む'}
        >
          {geos.BottleEmerald && (
            <mesh geometry={geos.BottleEmerald} material={mats.glassEmerald} castShadow receiveShadow />
          )}
          {geos.BottleEmeraldCork && (
            <mesh geometry={geos.BottleEmeraldCork} material={mats.cork} castShadow />
          )}
          {geos.BottleEmeraldScroll && (
            <mesh geometry={geos.BottleEmeraldScroll} material={mats.parchment} />
          )}
        </Interactable>
      </group>

      {/* 3D Floating Parchment Letter (PC / Mobile / VR safe - no DOM overlay!) */}
      {noteOpen && (
        <BillboardY position={[heroBottleX, heroBottleY + 1.05, heroBottleZ]}>
          <Interactable
            id="close-bottle-note"
            onInteract={() => setNoteOpen(false)}
            interactionText="手紙を閉じる"
          >
            <mesh material={mats.notePaper} castShadow>
              <boxGeometry args={[1.32, 0.72, 0.015]} />
            </mesh>
            <Text
              position={[0, 0.16, 0.014]}
              fontSize={0.075}
              color="#3a2818"
              anchorX="center"
              anchorY="middle"
              maxWidth={1.15}
            >
              ~ Message from Across the Sea ~
            </Text>
            <Text
              position={[0, -0.05, 0.014]}
              fontSize={0.056}
              color="#4d3822"
              anchorX="center"
              anchorY="middle"
              maxWidth={1.16}
              textAlign="center"
              lineHeight={1.45}
            >
              {'Where white clouds drift over turquoise shoals,\nlet the warm tide wash all worries away.\n- Found on Southern Islet 04'}
            </Text>
            <Text
              position={[0, -0.27, 0.014]}
              fontSize={0.04}
              color="#7a5d3e"
              anchorX="center"
              anchorY="middle"
            >
              (Click / Tap to fold back into the bottle)
            </Text>
          </Interactable>
        </BillboardY>
      )}

      {/* ========== GRABBABLE AQUA APOTHECARY GLASS BOTTLE ========== */}
      {geos.BottleAqua && (
        <Grabbable
          id="grabbable-aqua-bottle"
          transform={{
            position: { x: aquaBottleX, y: aquaBottleY + 0.055, z: aquaBottleZ },
            rotation: { x: 1.48, y: -0.9, z: 0.3 },
          }}
        >
          <group scale={1.22}>
            <mesh geometry={geos.BottleAqua} material={mats.glassAqua} castShadow receiveShadow />
            {geos.BottleAquaCork && <mesh geometry={geos.BottleAquaCork} material={mats.cork} castShadow />}
          </group>
        </Grabbable>
      )}

      {/* ========== HALF-BURIED WEATHERED AMBER BOTTLE NEAR DRIFTWOOD ========== */}
      {geos.BottleAmber && (
        <mesh
          geometry={geos.BottleAmber}
          material={mats.glassAmber}
          position={[amberBottleX, amberBottleY + 0.025, amberBottleZ]}
          rotation={[1.28, 2.25, -0.35]}
          scale={1.18}
          castShadow
          receiveShadow
        />
      )}

      {/* ========== FLOATING CORKED BOTTLE BOBBING NATURALLY IN THE GENTLE SURF ========== */}
      <group ref={bobbingBottleRef} scale={1.2}>
        {geos.BottleEmerald && (
          <mesh geometry={geos.BottleEmerald} material={mats.glassEmerald} castShadow />
        )}
        {geos.BottleEmeraldCork && (
          <mesh geometry={geos.BottleEmeraldCork} material={mats.cork} />
        )}
        {geos.BottleEmeraldScroll && (
          <mesh geometry={geos.BottleEmeraldScroll} material={mats.parchment} />
        )}
      </group>

      {/* ========== GRABBABLE HERO CONCH SHELL ========== */}
      {geos.Conch && (
        <Grabbable
          id="grabbable-hero-conch"
          transform={{
            position: { x: grabbableConchX, y: grabbableConchY + 0.06, z: grabbableConchZ },
            rotation: { x: 0.1, y: 0.7, z: 0.05 },
          }}
        >
          <mesh geometry={geos.Conch} material={mats.shellGloss} scale={1.65} castShadow receiveShadow />
        </Grabbable>
      )}

      {/* ========== NATURAL WRACK-LINE SHELLS, STARFISH & BLEACHED CORAL ========== */}
      {scatter.items.map((item, idx) => {
        const geo = geos[item.kind]
        if (!geo) return null
        const mat = item.kind === 'CoralBranch' || item.kind === 'Starfish' ? mats.coralMatte : mats.shellGloss
        return (
          <mesh
            key={`treasure-${idx}`}
            geometry={geo}
            material={mat}
            position={[item.x, item.y, item.z]}
            rotation={item.rot}
            scale={item.scale}
            castShadow
            receiveShadow
          />
        )
      })}

      {/* ========== WAVE-TUMBLED FROSTED SEA-GLASS PEBBLES ========== */}
      {scatter.seaGlass.map((sg, idx) => {
        const geo = sg.variant === 'A' ? geos.SeaGlassA : geos.SeaGlassB
        if (!geo) return null
        return (
          <mesh
            key={`seaglass-${idx}`}
            geometry={geo}
            material={sg.variant === 'A' ? mats.seaGlassFrostedEmerald : mats.seaGlassFrostedAqua}
            position={[sg.x, sg.y, sg.z]}
            rotation={[0, sg.rotY, 0]}
            scale={sg.scale}
          />
        )
      })}

      {/* ========== SUN-BLEACHED DRIFTWOOD BENCH (WITH XRIFT SEAT!) & BEACH BRANCHES ========== */}
      {geos.DriftwoodBench && (
        <group position={[benchX, benchY - 0.03, benchZ]} rotation={[0.04, -0.58, -0.02]}>
          <RigidBody type="fixed" colliders="hull" restitution={0} friction={0.8}>
            <mesh geometry={geos.DriftwoodBench} material={mats.driftwood} castShadow receiveShadow />
          </RigidBody>
          <Seat
            id="driftwood-seat"
            position={[0, 0.36, 0]}
            rotation={[0, Math.PI, 0]}
            exitOffset={{ forward: 0.9, up: 0.15 }}
            interactionText="流木に座って海を眺める"
          >
            <mesh position={[0, -0.08, 0]} visible={false}>
              <boxGeometry args={[1.4, 0.45, 0.55]} />
              <meshBasicMaterial />
            </mesh>
          </Seat>
        </group>
      )}

      {geos.DriftwoodBranch && (
        <>
          <mesh
            geometry={geos.DriftwoodBranch}
            material={mats.driftwood}
            position={[-4.2, getIslandHeight(-4.2, 5.4) + 0.02, 5.4]}
            rotation={[0.06, 1.12, -0.04]}
            scale={1.15}
            castShadow
            receiveShadow
          />
          <mesh
            geometry={geos.DriftwoodBranch}
            material={mats.driftwood}
            position={[8.4, getIslandHeight(8.4, -1.6) + 0.02, -1.6]}
            rotation={[-0.04, -0.45, 0.03]}
            scale={0.95}
            castShadow
            receiveShadow
          />
          <mesh
            geometry={geos.DriftwoodBranch}
            material={mats.driftwood}
            position={[-1.4, getIslandHeight(-1.4, 6.2) + 0.015, 6.2]}
            rotation={[0.05, 0.32, 0.02]}
            scale={0.82}
            castShadow
            receiveShadow
          />
        </>
      )}
    </group>
  )
}
