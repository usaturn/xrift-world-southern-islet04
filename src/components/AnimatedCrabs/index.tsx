import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useServerClock, useUsers, useXRift } from '@xrift/world-components'
import { useEffect, useMemo, useRef } from 'react'
import { Group, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three'
import { getIslandHeight, getIslandNormal, getShoreSwashHeight } from '../../utils/islandMath'

interface CrabHome {
  id: string
  homeX: number
  homeZ: number
  patrolRadius: number
  scale: number
  seed: number
}

// 6 beach ghost crabs positioned near the damp/dry crescent beach & east sand spit
const GHOST_CRABS: CrabHome[] = [
  { id: 'crab-1', homeX: 0.4, homeZ: 9.2, patrolRadius: 2.1, scale: 1.45, seed: 1.1 },
  { id: 'crab-2', homeX: 3.8, homeZ: 8.1, patrolRadius: 2.3, scale: 1.35, seed: 2.7 },
  { id: 'crab-3', homeX: -3.2, homeZ: 8.6, patrolRadius: 1.9, scale: 1.5, seed: 4.3 },
  { id: 'crab-4', homeX: 7.4, homeZ: 5.3, patrolRadius: 2.0, scale: 1.3, seed: 5.9 },
  { id: 'crab-5', homeX: -6.1, homeZ: 5.8, patrolRadius: 1.8, scale: 1.4, seed: 7.4 },
  { id: 'crab-6', homeX: 10.6, homeZ: 1.4, patrolRadius: 1.9, scale: 1.25, seed: 9.1 },
]

interface HermitConfig {
  id: string
  centerX: number
  centerZ: number
  radius: number
  speed: number
  phase: number
  scale: number
}

const HERMIT_CRABS: HermitConfig[] = [
  { id: 'hermit-1', centerX: 1.8, centerZ: 7.4, radius: 0.75, speed: 0.14, phase: 0.4, scale: 1.65 },
  { id: 'hermit-2', centerX: -2.1, centerZ: 7.9, radius: 0.65, speed: 0.11, phase: 2.3, scale: 1.5 },
  { id: 'hermit-3', centerX: 6.9, centerZ: 4.9, radius: 0.75, speed: 0.12, phase: 4.1, scale: 1.6 },
]

interface CrabRuntimeState {
  x: number
  z: number
  targetX: number
  targetZ: number
  facingYaw: number
  stateTimer: number
  mode: 'idle' | 'scuttle' | 'flee'
  gaitPhase: number
  clawRaise: number
  rngState: number
}

function nextRand(state: CrabRuntimeState): number {
  state.rngState = (state.rngState * 1664525 + 1013904223) >>> 0
  return state.rngState / 4294967296
}

const UP = new Vector3(0, 1, 0)

export const AnimatedCrabs: React.FC = () => {
  const { baseUrl } = useXRift()
  const { now } = useServerClock()
  const { getLocalMovement } = useUsers()

  const crabGltf = useGLTF(`${baseUrl}crab.glb`)
  const hermitGltf = useGLTF(`${baseUrl}hermit_crab.glb`)

  const crabMat = useMemo(
    () =>
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.28,
        metalness: 0.04,
        envMapIntensity: 1.1,
      }),
    [],
  )

  const burrowSandMat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#8f7758',
        roughness: 0.94,
      }),
    [],
  )

  const burrowHoleMat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#20170f',
        roughness: 1.0,
      }),
    [],
  )

  // Clone articulated crab hierarchies with direct part refs for smooth 60fps leg/claw/eye animation
  const crabInstances = useMemo(() => {
    return GHOST_CRABS.map((cfg) => {
      const root = crabGltf.scene.clone(true)
      root.traverse((obj) => {
        if (obj instanceof Mesh) {
          obj.material = crabMat
          obj.castShadow = true
          obj.receiveShadow = true
        }
      })
      const parts = {
        legsA: root.getObjectByName('LegsA') ?? null,
        legsB: root.getObjectByName('LegsB') ?? null,
        clawL: root.getObjectByName('ClawL') ?? null,
        clawR: root.getObjectByName('ClawR') ?? null,
        eyeL: root.getObjectByName('EyestalkL') ?? null,
        eyeR: root.getObjectByName('EyestalkR') ?? null,
      }
      return { cfg, root, parts }
    })
  }, [crabGltf.scene, crabMat])

  const hermitInstances = useMemo(() => {
    return HERMIT_CRABS.map((cfg) => {
      const root = hermitGltf.scene.clone(true)
      root.traverse((obj) => {
        if (obj instanceof Mesh) {
          obj.material = crabMat
          obj.castShadow = true
          obj.receiveShadow = true
        }
      })
      return { cfg, root, legs: root.getObjectByName('HermitLegs') ?? null }
    })
  }, [hermitGltf.scene, crabMat])

  const groupRefs = useRef<(Group | null)[]>([])
  const hermitRefs = useRef<(Group | null)[]>([])

  const statesRef = useRef<CrabRuntimeState[]>(
    GHOST_CRABS.map((c, idx) => ({
      x: c.homeX + Math.cos(c.seed) * 0.45,
      z: c.homeZ + Math.sin(c.seed) * 0.35,
      targetX: c.homeX,
      targetZ: c.homeZ,
      facingYaw: c.seed * 0.8,
      stateTimer: 1.0 + idx * 0.6,
      mode: 'idle',
      gaitPhase: idx * 1.4,
      clawRaise: 0,
      rngState: (idx + 1) * 7919 + 1337,
    })),
  )

  const scratch = useMemo(
    () => ({
      normal: new Vector3(),
      alignQ: new Quaternion(),
      yawQ: new Quaternion(),
    }),
    [],
  )

  useEffect(() => {
    return () => {
      crabMat.dispose()
      burrowSandMat.dispose()
      burrowHoleMat.dispose()
    }
  }, [crabMat, burrowSandMat, burrowHoleMat])

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const tSec = (now() * 0.001) % 36000
    const playerPos = getLocalMovement().position

    // --- Update Ghost Crabs ---
    for (let i = 0; i < crabInstances.length; i++) {
      const grp = groupRefs.current[i]
      if (!grp) continue
      const inst = crabInstances[i]
      const st = statesRef.current[i]
      const cfg = inst.cfg

      const groundY = getIslandHeight(st.x, st.z)
      const waveY = getShoreSwashHeight(st.x, st.z, tSec)
      const distPlayer = Math.hypot(playerPos.x - st.x, playerPos.z - st.z)

      // 1. Wave avoidance: if water reaches within 14cm of crab's altitude, scuttle uphill toward island center!
      const waveThreat = groundY < waveY + 0.14
      // 2. Player proximity defense / flee
      const playerClose = distPlayer < 2.35

      if (waveThreat) {
        const len = Math.hypot(st.x, st.z) + 1e-4
        st.targetX = st.x - (st.x / len) * 1.15
        st.targetZ = st.z - (st.z / len) * 1.15
        st.mode = 'flee'
        st.stateTimer = 0.7
      } else if (playerClose && st.mode !== 'flee') {
        // Scuttle sideways toward home burrow or away from player
        const awayX = st.x - playerPos.x
        const awayZ = st.z - playerPos.z
        const awayLen = Math.hypot(awayX, awayZ) + 1e-4
        const candX = cfg.homeX * 0.55 + (st.x + (awayX / awayLen) * 1.4) * 0.45
        const candZ = cfg.homeZ * 0.55 + (st.z + (awayZ / awayLen) * 1.4) * 0.45
        if (getIslandHeight(candX, candZ) > 0.22) {
          st.targetX = candX
          st.targetZ = candZ
        } else {
          st.targetX = cfg.homeX
          st.targetZ = cfg.homeZ
        }
        st.mode = 'flee'
        st.stateTimer = 1.1
      }

      st.stateTimer -= dt
      let speed = 0

      if (st.mode === 'idle') {
        if (st.stateTimer <= 0) {
          // Pick a dry/damp shoreline point around home burrow
          for (let tries = 0; tries < 5; tries++) {
            const ang = nextRand(st) * Math.PI * 2
            const rad = (0.3 + nextRand(st) * 0.7) * cfg.patrolRadius
            const tx = cfg.homeX + Math.cos(ang) * rad
            const tz = cfg.homeZ + Math.sin(ang) * rad
            const th = getIslandHeight(tx, tz)
            if (th > 0.20 && th < 1.35) {
              st.targetX = tx
              st.targetZ = tz
              break
            }
          }
          st.mode = 'scuttle'
          st.stateTimer = 1.2 + nextRand(st) * 1.8
        }
      } else {
        const dx = st.targetX - st.x
        const dz = st.targetZ - st.z
        const dist = Math.hypot(dx, dz)
        if (dist < 0.12 || st.stateTimer <= 0) {
          st.mode = 'idle'
          st.stateTimer = 1.4 + nextRand(st) * 3.0
        } else {
          speed = st.mode === 'flee' ? 1.05 : 0.48
          const step = Math.min(dist, speed * dt)
          st.x += (dx / dist) * step
          st.z += (dz / dist) * step

          // Authentic SIDEWAYS crab locomotion: face perpendicular to movement direction!
          const moveAngle = Math.atan2(dx, dz)
          const desiredYaw = moveAngle + Math.PI * 0.5
          let diff = desiredYaw - st.facingYaw
          while (diff > Math.PI) diff -= Math.PI * 2
          while (diff < -Math.PI) diff += Math.PI * 2
          st.facingYaw += diff * Math.min(1, dt * 7.5)
        }
      }

      // Position & align smoothly to exact sand slope normal
      const finalY = getIslandHeight(st.x, st.z)
      getIslandNormal(st.x, st.z, scratch.normal)
      scratch.alignQ.setFromUnitVectors(UP, scratch.normal)
      scratch.yawQ.setFromAxisAngle(UP, st.facingYaw)
      grp.quaternion.copy(scratch.alignQ).multiply(scratch.yawQ)
      grp.position.set(st.x, finalY + 0.002, st.z)

      // Animate articulated legs, claws & eyestalks
      const isMoving = speed > 0.02
      if (isMoving) {
        st.gaitPhase += dt * (st.mode === 'flee' ? 34.0 : 20.0)
      }
      const legOsc = isMoving ? Math.sin(st.gaitPhase) : 0
      const legLift = isMoving ? Math.cos(st.gaitPhase) : 0

      const { legsA, legsB, clawL, clawR, eyeL, eyeR } = inst.parts
      if (legsA) {
        legsA.rotation.y = legOsc * 0.16
        legsA.position.y = Math.max(0, legLift) * 0.007
      }
      if (legsB) {
        legsB.rotation.y = -legOsc * 0.16
        legsB.position.y = Math.max(0, -legLift) * 0.007
      }

      // Defensive claw raise when player is close, otherwise gentle foraging dab
      const targetRaise = playerClose ? 0.55 : 0.0
      st.clawRaise += (targetRaise - st.clawRaise) * Math.min(1, dt * 6.0)
      const foragePulse = !isMoving && !playerClose ? Math.sin(tSec * 3.2 + cfg.seed) * 0.12 : 0
      if (clawL) {
        clawL.rotation.x = -st.clawRaise + foragePulse
        clawL.rotation.y = Math.sin(tSec * 2.1 + cfg.seed) * 0.08
      }
      if (clawR) {
        clawR.rotation.x = -st.clawRaise * 0.85 - foragePulse * 0.8
        clawR.rotation.y = -Math.sin(tSec * 2.5 + cfg.seed) * 0.08
      }

      // Subtle alert eyestalk twitch
      const eyeTwitch = Math.sin(tSec * 4.5 + cfg.seed * 3.0) * 0.06
      if (eyeL) eyeL.rotation.z = eyeTwitch
      if (eyeR) eyeR.rotation.z = -eyeTwitch
    }

    // --- Update Slow Creeping Hermit Crabs ---
    for (let i = 0; i < hermitInstances.length; i++) {
      const grp = hermitRefs.current[i]
      if (!grp) continue
      const inst = hermitInstances[i]
      const c = inst.cfg
      const angle = tSec * c.speed + c.phase
      const hx = c.centerX + Math.cos(angle) * c.radius
      const hz = c.centerZ + Math.sin(angle * 0.85) * c.radius * 0.72
      const hy = getIslandHeight(hx, hz)

      const distP = Math.hypot(playerPos.x - hx, playerPos.z - hz)
      const tucked = distP < 1.35

      getIslandNormal(hx, hz, scratch.normal)
      scratch.alignQ.setFromUnitVectors(UP, scratch.normal)
      const heading = Math.atan2(-Math.sin(angle) * c.radius, Math.cos(angle * 0.85) * c.radius * 0.72 * 0.85)
      scratch.yawQ.setFromAxisAngle(UP, heading)
      grp.quaternion.copy(scratch.alignQ).multiply(scratch.yawQ)
      grp.position.set(hx, hy + (tucked ? -0.004 : 0.004 + Math.abs(Math.sin(tSec * 4.2 + c.phase)) * 0.003), hz)

      if (inst.legs) {
        const legObj = inst.legs as Object3D
        legObj.visible = !tucked
        legObj.rotation.y = Math.sin(tSec * 6.0 + c.phase) * 0.12
      }
    }
  })

  return (
    <group>
      {/* Ghost crab burrows + tiny excavated sand-pellet rings aligned flush to beach slope */}
      {GHOST_CRABS.map((c) => {
        const by = getIslandHeight(c.homeX, c.homeZ)
        const bn = getIslandNormal(c.homeX, c.homeZ)
        const alignQ = new Quaternion().setFromUnitVectors(UP, bn)
        return (
          <group key={`burrow-${c.id}`} position={[c.homeX, by + 0.004, c.homeZ]} quaternion={alignQ}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <ringGeometry args={[0.042, 0.135, 16]} />
              <primitive object={burrowSandMat} attach="material" />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
              <circleGeometry args={[0.044, 14]} />
              <primitive object={burrowHoleMat} attach="material" />
            </mesh>
            {[0, 1, 2, 3, 4, 5].map((pIdx) => {
              const pa = pIdx * 1.05 + c.seed
              const pr = 0.085 + (pIdx % 3) * 0.035
              return (
                <mesh
                  key={pIdx}
                  position={[Math.cos(pa) * pr, 0.005, Math.sin(pa) * pr]}
                  material={burrowSandMat}
                >
                  <sphereGeometry args={[0.011 + (pIdx % 2) * 0.004, 6, 5]} />
                </mesh>
              )
            })}
          </group>
        )
      })}

      {/* Articulated Ghost Crabs */}
      {crabInstances.map((inst, idx) => (
        <group
          key={inst.cfg.id}
          ref={(el) => {
            groupRefs.current[idx] = el
          }}
          scale={inst.cfg.scale}
        >
          <primitive object={inst.root} />
        </group>
      ))}

      {/* Creeping Hermit Crabs */}
      {hermitInstances.map((inst, idx) => (
        <group
          key={inst.cfg.id}
          ref={(el) => {
            hermitRefs.current[idx] = el
          }}
          scale={inst.cfg.scale}
        >
          <primitive object={inst.root} />
        </group>
      ))}
    </group>
  )
}
