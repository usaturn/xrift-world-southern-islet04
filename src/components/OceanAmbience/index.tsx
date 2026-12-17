import { useLoader, useThree } from '@react-three/fiber'
import { useXRift } from '@xrift/world-components'
import { useEffect } from 'react'
import { Audio, AudioListener, AudioLoader } from 'three'

/**
 * Seamless ambient tropical ocean surf & gentle sea-breeze audio.
 * Uses Three.js AudioLoader + AudioListener (shared Three AudioContext, no custom AudioContext)
 * and begins softly on first user gesture to respect browser autoplay policies.
 */
export const OceanAmbience: React.FC = () => {
  const { baseUrl } = useXRift()
  const { camera } = useThree()
  const buffer = useLoader(AudioLoader, `${baseUrl}ocean_surf.wav`)

  useEffect(() => {
    const listener = new AudioListener()
    camera.add(listener)

    const sound = new Audio(listener)
    sound.setBuffer(buffer)
    sound.setLoop(true)
    sound.setVolume(0.28)

    const tryStart = () => {
      const ctx = listener.context
      if (ctx.state === 'suspended') {
        void ctx.resume().then(() => {
          if (!sound.isPlaying) sound.play()
        })
      } else if (!sound.isPlaying) {
        sound.play()
      }
    }

    // Attempt immediate playback if context is already unlocked; otherwise unlock on first pointer/touch
    if (listener.context.state === 'running') {
      sound.play()
    }
    window.addEventListener('pointerdown', tryStart, { once: true })

    return () => {
      window.removeEventListener('pointerdown', tryStart)
      if (sound.isPlaying) {
        sound.stop()
      }
      sound.disconnect()
      camera.remove(listener)
    }
  }, [buffer, camera])

  return null
}
