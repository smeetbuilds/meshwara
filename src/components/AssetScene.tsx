import { Bounds, ContactShadows, Environment, Float, Lightformer } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import * as THREE from 'three'
import type { AssetInteraction, AssetPresentation, AssetSceneKind } from '../lib/types'
import { resolveAssetCustomization, type AssetCustomization } from '../lib/assetCustomization'
import { useReducedMotion } from '../lib/useReducedMotion'
import { AssetCustomizationLayer } from './AssetCustomizationLayer'
import { sceneRegistry } from './sceneRegistry'

export type AssetPreviewMotion = 'live' | 'paused'
export type AssetPreviewQuality = 'efficient' | 'balanced' | 'crisp'

export interface AssetSceneTuning {
  cameraFov: number
  cameraZoom: number
  exposure: number
  pointerStrength: number
  floatSpeed: number
  floatIntensity: number
  rotationY: number
}

export const defaultAssetSceneTuning: AssetSceneTuning = {
  cameraFov: 34,
  cameraZoom: 1,
  exposure: 1.08,
  pointerStrength: 1,
  floatSpeed: 0.78,
  floatIntensity: 0.11,
  rotationY: 0,
}

function Rig({ children, enabled, strength, groundLocked = false }: { children: ReactNode; enabled: boolean; strength: number; groundLocked?: boolean }) {
  const ref = useRef<THREE.Group>(null)
  const { pointer } = useThree()

  useFrame((_, delta) => {
    if (!ref.current || !enabled) return
    ref.current.rotation.y = THREE.MathUtils.damp(ref.current.rotation.y, pointer.x * 0.18 * strength, 4.2, delta)
    ref.current.rotation.x = THREE.MathUtils.damp(ref.current.rotation.x, groundLocked ? 0 : pointer.y * -0.1 * strength, 4.2, delta)
  })

  return <group ref={ref}>{children}</group>
}

function Studio({ compact, quality, detailPilot }: { compact: boolean; quality: AssetPreviewQuality; detailPilot: boolean }) {
  if (compact) {
    return (
      <>
        <hemisphereLight color="#fffdf8" groundColor="#aaa69e" intensity={1.18} />
        <directionalLight position={[4.5, 5.5, 4]} intensity={2.15} />
        <directionalLight position={[-3.5, 2, -2.5]} intensity={0.8} />
        {/* Compact previews previously had no environment, so metallic and
            transmissive materials could not reflect their studio surroundings.
            Generate a small, static local environment once per active canvas. */}
        <Environment resolution={64} frames={1}>
          <Lightformer intensity={3.2} position={[0, 5, -2]} scale={[8, 1.6, 1]} />
          <Lightformer intensity={2.4} position={[-5, 0.5, 2]} rotation-y={Math.PI / 2} scale={[6, 1.5, 1]} />
          <Lightformer intensity={1.6} position={[5, -0.6, 1]} rotation-y={-Math.PI / 2} scale={[5, 1.1, 1]} />
          <Lightformer intensity={1.0} position={[0, -3, 2]} rotation-x={Math.PI / 2} scale={[4, 1, 1]} />
        </Environment>
      </>
    )
  }

  const environmentResolution = quality === 'efficient' ? 96 : quality === 'balanced' ? 128 : 160

  // Reference-mesh studio: controlled fill and larger reflection panels
  // preserve material contrast instead of illuminating every surface equally.
  if (detailPilot) return (
    <>
      <hemisphereLight color="#fffaf2" groundColor="#a8a29a" intensity={.70} />
      <directionalLight position={[4,6,3]} intensity={2.35} color="#fff4e5" />
      <directionalLight position={[-4,2,-3]} intensity={.72} color="#edf4ff" />
      <pointLight position={[0,1,4]} intensity={.28} distance={8} />
      <Environment resolution={environmentResolution} frames={1}>
        <Lightformer intensity={4.0} position={[0,5,-2]} scale={[8,3,1]} />
        <Lightformer intensity={2.5} position={[-5,1,2]} rotation-y={Math.PI/2} scale={[5,3,1]} />
        <Lightformer intensity={1.6} position={[5,0,1]} rotation-y={-Math.PI/2} scale={[4,2,1]} />
        <Lightformer intensity={.65} position={[0,-3,2]} rotation-x={Math.PI/2} scale={[5,3,1]} />
      </Environment>
    </>
  )

  return (
    <>
      <hemisphereLight color="#fffdf8" groundColor="#a8a49b" intensity={1.15} />
      <directionalLight position={[5.5, 6.5, 4.5]} intensity={2.6} />
      <directionalLight position={[-4.5, 2.2, -3.5]} intensity={1.3} />
      <pointLight position={[0, -1.6, 3.6]} intensity={0.55} distance={8} />
      <Environment resolution={environmentResolution}>
        <Lightformer intensity={4.6} position={[0, 5, -2]} scale={[8, 1.6, 1]} />
        <Lightformer intensity={3.2} position={[-5, 0.5, 2]} rotation-y={Math.PI / 2} scale={[6, 1.5, 1]} />
        <Lightformer intensity={2.6} position={[5, -0.6, 1]} rotation-y={-Math.PI / 2} scale={[5, 1.1, 1]} />
        <Lightformer intensity={1.8} position={[0, -3, 2]} rotation-x={Math.PI / 2} scale={[4, 1, 1]} />
      </Environment>
    </>
  )
}

// Pilot-only studio composition: keep the other 490 authored scenes unchanged.
const detailPilotScenes = new Set<AssetSceneKind>([
  'architectdesklamp','benchplane','croissantstudy','fernstudy','horsebust',
  'loungechair','mechanicalcompass','mossstonestudy','microscope','professionalsautepan',
  'daybed','roomdivider',
])

/** Fit the eight world-space bounding-box corners in the camera's viewing
 * basis. A wide, shallow product no longer reserves a tall square of space.
 * Use the default focal length; interactive zoom/FOV remain user-controlled. */
function PilotCamera({target, revision, compact}:{
  target:RefObject<THREE.Group|null>; revision:string; compact:boolean
}) {
  const {camera, size, invalidate} = useThree()
  useLayoutEffect(()=>{
    if (!(camera instanceof THREE.PerspectiveCamera) || !target.current || !size.width || !size.height) return
    target.current.updateWorldMatrix(true,true)
    const bounds = new THREE.Box3().setFromObject(target.current,true)
    if (bounds.isEmpty()) return
    const center = bounds.getCenter(new THREE.Vector3())
    const direction = new THREE.Vector3(0,.32,1).normalize()
    const right = new THREE.Vector3(1,0,0)
    const up = new THREE.Vector3().crossVectors(direction,right).normalize()
    const tanV = Math.tan(THREE.MathUtils.degToRad((compact?38:34)/2))
    const tanH = tanV*size.width/size.height
    // Padding includes the contact shadow and modest pointer yaw.
    const fill = compact?.72:.74
    let distance = .25
    for (const x of [bounds.min.x,bounds.max.x])
      for (const y of [bounds.min.y,bounds.max.y])
        for (const z of [bounds.min.z,bounds.max.z]) {
          const corner = new THREE.Vector3(x,y,z).sub(center)
          const depth = corner.dot(direction)
          distance = Math.max(distance,depth+Math.abs(corner.dot(right))/(tanH*fill),
            depth+Math.abs(corner.dot(up))/(tanV*fill))
        }
    camera.position.copy(center).addScaledVector(direction,distance)
    camera.lookAt(center)
    camera.updateMatrixWorld()
    invalidate()
  },[camera,target,revision,compact,size.width,size.height,invalidate])
  return null
}

/** Localized, sharper near-floor occlusion for small real-world objects.
 * Recompute on model changes and explicit orientation changes only. */
function PilotGroundContact({target,revision}:{target:RefObject<THREE.Group|null>;revision:string}){
  const [plane,setPlane] = useState<{x:number;y:number;z:number;width:number;height:number;far:number}|null>(null)
  const {invalidate}=useThree()
  useLayoutEffect(()=>{
    if(!target.current)return
    target.current.updateWorldMatrix(true,true)
    const box=new THREE.Box3().setFromObject(target.current,true)
    if(box.isEmpty())return
    const extent=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3())
    // Square capture covers pointer yaw without moving the floor or clipping
    // the silhouette; shallow capture avoids a broad floating-looking blob.
    const footprint=Math.max(.6,Math.hypot(extent.x,extent.z)*1.42)
    setPlane({x:center.x,y:box.min.y-.008,z:center.z,width:footprint,height:footprint,
      far:THREE.MathUtils.clamp(extent.y*.90+.18,.35,2.6)})
    invalidate()
  },[target,revision,invalidate])
  if(!plane)return null
  return <ContactShadows position={[plane.x,plane.y,plane.z]} scale={[plane.width,plane.height]}
    opacity={.56} blur={1.85} far={plane.far} resolution={512} />
}

function FramedScene({ children, compact }: { children: ReactNode; compact: boolean }) {
  return <Bounds fit clip observe margin={compact ? 1.32 : 1.16}>{children}</Bounds>
}

/** Calibrate contact shadows to authored world-space mesh bounds, not a
 * catalog-wide floor height. Measure only on scene/layout changes, never
 * every animation frame. Keep shadows outside Bounds and the measured group. */
function GroundContact({ target, revision }: { target: RefObject<THREE.Group | null>; revision: string }) {
  const shadow = useRef<THREE.Group>(null)
  const { invalidate } = useThree()
  useLayoutEffect(() => {
    if (!target.current || !shadow.current) return
    target.current.updateWorldMatrix(true, true)
    const bounds = new THREE.Box3().setFromObject(target.current, true)
    if (bounds.isEmpty() || !Number.isFinite(bounds.min.y)) return
    const center = bounds.getCenter(new THREE.Vector3())
    shadow.current.position.set(center.x, bounds.min.y - 0.015, center.z)
    invalidate()
  }, [target, revision, invalidate])
  return <group ref={shadow} position={[0, -1.48, 0]}>
    <ContactShadows position={[0, 0, 0]} opacity={0.22} scale={8} blur={2.8} far={3.2} resolution={512} />
  </group>
}

function CameraTuner({ fov, zoom }: { fov: number; zoom: number }) {
  const { camera, invalidate } = useThree()

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return
    camera.fov = fov
    camera.zoom = zoom
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, fov, invalidate, zoom])

  return null
}

function RendererTuner({ exposure }: { exposure: number }) {
  const { gl, invalidate } = useThree()

  useEffect(() => {
    gl.toneMappingExposure = exposure
    invalidate()
  }, [exposure, gl, invalidate])

  return null
}

export function AssetScene({
  kind,
  compact = false,
  presentation = 'Floating',
  interaction = 'Pointer',
  motion = 'live',
  pointerEnabled = true,
  quality = 'crisp',
  tuning = defaultAssetSceneTuning,
  customization,
}: {
  kind: AssetSceneKind
  compact?: boolean
  presentation?: AssetPresentation
  interaction?: AssetInteraction
  motion?: AssetPreviewMotion
  pointerEnabled?: boolean
  quality?: AssetPreviewQuality
  tuning?: AssetSceneTuning
  customization?: Partial<AssetCustomization>
}) {
  const Scene = sceneRegistry[kind]
  const reducedMotion = useReducedMotion()
  const paused = reducedMotion || motion === 'paused'
  const pointerActive = !paused && pointerEnabled && interaction === 'Pointer'
  const resolvedCustomization = useMemo(() => resolveAssetCustomization(kind, customization), [customization, kind])
  const dpr: [number, number] = compact
    ? [1, 1.2]
    : quality === 'efficient'
      ? [1, 1]
      : quality === 'balanced'
        ? [1, 1.5]
        : [1, 2]

  const detailPilot = detailPilotScenes.has(kind) && presentation !== 'Floating'
  const groundTarget = useRef<THREE.Group>(null)
  const groundRevision = JSON.stringify([kind, tuning.rotationY, resolvedCustomization])
  const sceneObject = (
    <AssetCustomizationLayer scene={kind} customization={resolvedCustomization}>
      <Scene />
    </AssetCustomizationLayer>
  )

  const content = presentation === 'Floating' ? (
    <Rig enabled={pointerActive} strength={tuning.pointerStrength}>
      <Float
        speed={paused ? 0 : compact ? 0.5 : tuning.floatSpeed}
        rotationIntensity={paused ? 0 : 0.065}
        floatIntensity={paused ? 0 : compact ? 0.08 : tuning.floatIntensity}
      >
        {sceneObject}
      </Float>
    </Rig>
  ) : presentation === 'Grounded' ? (
    <Rig enabled={pointerActive} strength={tuning.pointerStrength} groundLocked={detailPilot}>{sceneObject}</Rig>
  ) : sceneObject

  return (
    <Canvas
      className="asset-canvas"
      dpr={dpr}
      gl={{ antialias: !compact, alpha: true, powerPreference: 'high-performance', stencil: false }}
      camera={{ position: [0, 0, compact ? 5.8 : 4.8], fov: compact ? 38 : 34, near: 0.05, far: 120 }}
      frameloop={paused ? 'demand' : 'always'}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = compact ? 1.02 : tuning.exposure
        gl.outputColorSpace = THREE.SRGBColorSpace
      }}
    >
      <Suspense fallback={null}>
        {!compact && <CameraTuner fov={tuning.cameraFov} zoom={tuning.cameraZoom} />}
        {!compact && <RendererTuner exposure={tuning.exposure} />}
        <Studio compact={compact} quality={quality} detailPilot={detailPilot} />
        {detailPilot ? <>
          <group ref={groundTarget} rotation-y={THREE.MathUtils.degToRad(tuning.rotationY)}>{content}</group>
          <PilotCamera target={groundTarget} revision={groundRevision} compact={compact} />
          {!compact && <PilotGroundContact target={groundTarget} revision={groundRevision} />}
        </> : <FramedScene compact={compact}>
          <group ref={groundTarget} rotation-y={THREE.MathUtils.degToRad(tuning.rotationY)}>{content}</group>
        </FramedScene>}
        {!detailPilot && !compact && presentation === 'Grounded' && <GroundContact target={groundTarget} revision={groundRevision} />}
        {!detailPilot && !compact && presentation !== 'Floating' && presentation !== 'Grounded' && (
          <ContactShadows position={[0, -1.48, 0]} opacity={0.22} scale={8} blur={2.8} far={3.2} resolution={512} />
        )}
      </Suspense>
    </Canvas>
  )
}
