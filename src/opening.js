import { CanvasTexture, SRGBColorSpace, MathUtils } from 'three'
import { createGallery } from './gallery.js'
import { createRunner } from './runner.js'

// Capture the actual chapter, without HUD or navigation markers. The main
// canvas uses the same display colour space as the framed canvas texture.
export function opening(renderer, scene, camera, resize, stars, ribbon) {
  const print = document.createElement('canvas')
  print.width = 1536
  print.height = 864
  renderer.setPixelRatio(1)
  renderer.setSize(print.width, print.height, false)
  camera.aspect = 16 / 9
  camera.updateProjectionMatrix()
  for (const star of stars) star.visible = false
  ribbon.visible = false
  renderer.render(scene, camera)
  print.getContext('2d').drawImage(renderer.domElement, 0, 0)
  for (const star of stars) star.visible = true
  resize()
  const texture = new CanvasTexture(print)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  const gallery = createGallery(texture, createRunner())
  let time = 0, progress = 0
  return (dt, running) => {
    time += dt
    if (running) progress = Math.min(1, progress + dt / 4.8)
    gallery.update(time, progress, camera.aspect)
    renderer.render(gallery.scene, gallery.camera)
    if (progress >= 1) {
      const resources = new Set([texture])
      gallery.scene.traverse(node => {
        if (node.geometry) resources.add(node.geometry)
        for (const m of [node.material].flat()) {
          if (!m) continue
          resources.add(m)
          for (const item of Object.values(m)) if (item?.isTexture) resources.add(item)
        }
      })
      for (const resource of resources) resource.dispose()
    }
    return MathUtils.clamp(progress, 0, 1)
  }
}
