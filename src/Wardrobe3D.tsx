import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Garment } from './types'
import type { Translator } from './i18n'
import { wardrobePage } from './lib/wardrobe3d'

type Props = {
  garments: Garment[]
  urls: Record<string, string>
  t: Translator
  onDetails: (garment: Garment) => void
}

export function Wardrobe3D({ garments, urls, t, onDetails }: Props) {
  const [requestedPage, setPage] = useState(0)
  const [open, setOpen] = useState(false)
  const [graphicsError, setGraphicsError] = useState(false)
  const [imageError, setImageError] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<{ setOpen: (open: boolean) => void } | null>(null)
  const current = useMemo(() => wardrobePage(garments, requestedPage), [garments, requestedPage])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    setGraphicsError(false)
    setImageError(false)
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    } catch {
      setGraphicsError(true)
      return
    }

    let disposed = false
    const textures: THREE.Texture[] = []
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40)
    camera.position.set(0, 3.4, 9)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(0, 1.9, 0)
    controls.enablePan = false
    controls.minDistance = 5
    controls.maxDistance = 13
    controls.maxPolarAngle = Math.PI / 2
    controls.update()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setClearColor(0xece3d9, 1)
    renderer.domElement.setAttribute('aria-hidden', 'true')
    container.appendChild(renderer.domElement)
    scene.add(new THREE.AmbientLight(0xffffff, 2.2))
    const light = new THREE.DirectionalLight(0xffffff, 2)
    light.position.set(4, 8, 6)
    scene.add(light)

    const wood = new THREE.MeshStandardMaterial({ color: 0xb7977b, roughness: 0.85 })
    const interior = new THREE.MeshStandardMaterial({ color: 0xe9ddd0, roughness: 1 })
    const metal = new THREE.MeshStandardMaterial({ color: 0x705b4c, metalness: 0.5, roughness: 0.5 })
    const box = (width: number, height: number, depth: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
      mesh.position.set(x, y, z)
      parent.add(mesh)
      return mesh
    }
    box(3.8, 4.1, 0.1, interior, 0, 2.05, -0.6)
    box(0.12, 4.1, 1.3, wood, -1.84, 2.05, 0)
    box(0.12, 4.1, 1.3, wood, 1.84, 2.05, 0)
    for (const y of [0.06, 2.05, 4.04]) box(3.8, 0.12, 1.3, wood, 0, y, 0)

    const leftDoor = new THREE.Group()
    const rightDoor = new THREE.Group()
    leftDoor.position.set(-1.9, 0, 0.66)
    rightDoor.position.set(1.9, 0, 0.66)
    scene.add(leftDoor, rightDoor)
    box(1.88, 4, 0.1, wood, 0.94, 2.05, 0, leftDoor)
    box(1.88, 4, 0.1, wood, -0.94, 2.05, 0, rightDoor)
    box(0.06, 0.35, 0.08, metal, 1.72, 2.05, 0.08, leftDoor)
    box(0.06, 0.35, 0.08, metal, -1.72, 2.05, 0.08, rightDoor)

    const render = () => { if (!disposed) renderer.render(scene, camera) }
    const loader = new THREE.TextureLoader()
    loader.setCrossOrigin('anonymous')
    current.items.forEach((garment, index) => {
      const x = -1.26 + (index % 4) * 0.84
      const y = index < 4 ? 3.03 : 1.04
      const path = garment.original_image_path
      const url = path ? urls[path] : undefined
      const material = new THREE.MeshBasicMaterial({ color: url ? 0xffffff : 0xd4c4b5 })
      const card = box(0.72, 1.18, 0.04, material, x, y, 0.23)
      if (url) {
        const texture = loader.load(url, loaded => {
          if (disposed) { loaded.dispose(); return }
          loaded.colorSpace = THREE.SRGBColorSpace
          const aspect = loaded.image.width / loaded.image.height
          if (Number.isFinite(aspect) && aspect > 0) {
            card.scale.x = Math.min(1, aspect * 1.18 / 0.72)
            card.scale.y = Math.min(1, 0.72 / (aspect * 1.18))
          }
          material.map = loaded
          material.needsUpdate = true
          render()
        }, undefined, () => { if (!disposed) { setImageError(true); render() } })
        textures.push(texture)
      }
    })

    const resize = () => {
      const width = container.clientWidth
      const height = container.clientHeight
      if (!width || !height) return
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      render()
    }
    const lost = (event: Event) => { event.preventDefault(); setGraphicsError(true) }
    renderer.domElement.addEventListener('webglcontextlost', lost)
    controls.addEventListener('change', render)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(container)
    window.addEventListener('resize', resize)
    sceneRef.current = {
      setOpen(value) {
        leftDoor.rotation.y = value ? -1.75 : 0
        rightDoor.rotation.y = value ? 1.75 : 0
        render()
      },
    }
    sceneRef.current.setOpen(open)
    resize()
    return () => {
      disposed = true
      sceneRef.current = null
      observer?.disconnect()
      window.removeEventListener('resize', resize)
      controls.removeEventListener('change', render)
      renderer.domElement.removeEventListener('webglcontextlost', lost)
      controls.dispose()
      scene.traverse(object => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose()
          const materials = Array.isArray(object.material) ? object.material : [object.material]
          materials.forEach(material => material.dispose())
        }
      })
      textures.forEach(texture => texture.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    }
  // Door changes are applied separately to preserve the camera and loaded images.
  }, [current.items, urls])

  useEffect(() => { sceneRef.current?.setOpen(open) }, [open, current.items, urls])

  return <section className="wardrobe-3d" aria-labelledby="wardrobe-3d-title">
    <p className="eyebrow">06 / ALEVA</p>
    <h1 id="wardrobe-3d-title">{t('wardrobe3d')}</h1>
    <p>{t('wardrobe3dIntro')}</p>
    <div className="wardrobe-3d-controls">
      <button type="button" className="primary" aria-pressed={open} onClick={() => setOpen(value => !value)}>{t(open ? 'wardrobe3dClose' : 'wardrobe3dOpen')}</button>
      <span>{t('wardrobe3dMove')}</span>
    </div>
    <div ref={containerRef} className="wardrobe-3d-scene" />
    {graphicsError && <p role="alert" className="error">{t('wardrobe3dUnavailable')}</p>}
    {imageError && <p role="alert" className="error">{t('wardrobe3dImageError')}</p>}
    <div className="wardrobe-3d-pages">
      <button className="secondary" type="button" disabled={current.page === 0} onClick={() => setPage(current.page - 1)}>{t('wardrobe3dPrevious')}</button>
      <span aria-live="polite">{t('wardrobe3dPage')} {current.page + 1} / {current.pages}</span>
      <button className="secondary" type="button" disabled={current.page >= current.pages - 1} onClick={() => setPage(current.page + 1)}>{t('wardrobe3dNext')}</button>
    </div>
    <p>{t('wardrobe3dListHelp')}</p>
    <div className="wardrobe-3d-list">
      {current.items.map(garment => {
        const name = garment.name || t('unnamedGarment')
        const url = garment.original_image_path ? urls[garment.original_image_path] : undefined
        return <button type="button" key={garment.id} onClick={() => onDetails(garment)} aria-label={`${t('details')}: ${name}`}>
          {url ? <img src={url} alt="" /> : <span className="placeholder">{t('noPhoto')}</span>}
          <span>{name}</span>
        </button>
      })}
    </div>
    {!garments.length && <p className="empty">{t('empty')}</p>}
  </section>
}
