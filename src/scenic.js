import { Vector3, Euler, MathUtils } from 'three'

// A detached camera never writes back to the player or their steering input.
export function scenicCamera() {
  const position = new Vector3(), velocity = new Vector3(), target = new Vector3()
  const rotation = new Euler(0, 0, 0, 'YXZ')
  const right = new Vector3()
  let active = false
  return {
    get active() { return active },
    position,
    toggle(camera) {
      active = !active
      if (active) {
        position.copy(camera.position)
        rotation.setFromQuaternion(camera.quaternion, 'YXZ')
        velocity.setScalar(0)
      }
      return active
    },
    look(dx, dy) {
      rotation.y -= dx * .004
      rotation.x = MathUtils.clamp(rotation.x - dy * .004, -1.53, 1.53)
    },
    step(held, dt) {
      target.set(0, 0, -1).applyEuler(rotation).multiplyScalar(held('w') - held('s'))
      right.set(Math.cos(rotation.y), 0, -Math.sin(rotation.y))
      target.addScaledVector(right, held('d') - held('a'))
      target.y += held('e') - held('q')
      target.clampLength(0, 1).multiplyScalar(held('shift') ? 24 : 6)
      velocity.lerp(target, 1 - Math.exp(-dt * 10))
      position.addScaledVector(velocity, dt)
    },
    restore(camera) {
      camera.position.copy(position)
      camera.rotation.copy(rotation)
    }
  }
}
