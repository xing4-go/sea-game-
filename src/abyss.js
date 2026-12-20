import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial, Vector3 } from 'three'
import { seeded } from './rng.js'

// Marine snow stays in the water as the light sweeps past. Wrap a local
// volume in world space, outside the spotlight's maximum reach.
function marineSnow(scene, lens, axis, range, amount) {
  const rng = seeded('abyss-snow')
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(
    Array.from({ length: 2600 * 3 }, () => rng() * 20), 3))
  const clock = { value: 0 }
  const snow = new Points(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { lens, axis, range, amount, clock },
    vertexShader: `
      uniform vec3 lens, axis;
      uniform float range, amount, clock;
      varying float strength;
      void main(){
        vec3 center=(inverse(viewMatrix)*vec4(lens,1.)).xyz;
        vec3 drift=vec3(.12*clock,-.09*clock,.19*sin(position.x+clock*.4));
        vec3 p=center+mod(position+drift-center+10.,20.)-10.;
        vec4 view=viewMatrix*vec4(p,1.);
        vec3 ray=view.xyz-lens;
        float z=length(ray);
        strength=amount*smoothstep(.893,.99,dot(normalize(ray),axis))
          *(1.-smoothstep(2.,range,z))*(.29+.53*fract(position.x*9.));
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(19./max(1.,-view.z),1.,4.);
      }`,
    fragmentShader: `
      varying float strength;
      void main(){
        float alpha=strength*(1.-smoothstep(.05,.5,length(gl_PointCoord-.5)));
        gl_FragColor=vec4(.66,.89,1.,alpha);
      }`
  }))
  snow.frustumCulled = false
  scene.add(snow)
  return t => {
    snow.visible = amount.value > 0 && range.value > 0
    clock.value = t
  }
}

// The same cone drives the real spotlight and visibility of unlit sprites,
// fish and pearls. Calculate in view space so instanced geometry works too.
export function abyssLighting(scene, crew, lamp) {
  const amount = { value: 0 }, range = { value: 0 }
  const lens = { value: new Vector3() }, axis = { value: new Vector3() }
  const snow = marineSnow(scene, lens, axis, range, amount)
  const skip = new Set(), materials = new Set()
  crew.traverse(m => skip.add(m))
  scene.traverse(node => {
    const mat = node.material
    if (!mat?.fog || skip.has(node) || mat.isShaderMaterial || materials.has(mat)) return
    materials.add(mat)
    const prior = mat.onBeforeCompile, key = mat.customProgramCacheKey()
    mat.customProgramCacheKey = () => key + '-abyss'
    mat.onBeforeCompile = (shader, renderer) => {
      prior.call(mat, shader, renderer)
      Object.assign(shader.uniforms, { darkness: amount, lampRange: range, lens, lampAxis: axis })
      shader.vertexShader = 'varying vec3 abyssPoint;\n' + shader.vertexShader.replace('#include <fog_vertex>',
        '#include <fog_vertex>\nabyssPoint = mvPosition.xyz;')
      shader.fragmentShader = `varying vec3 abyssPoint;
        uniform float darkness, lampRange;
        uniform vec3 lens, lampAxis;
      ` + shader.fragmentShader.replace('#include <fog_fragment>', `
        vec3 unfogged = gl_FragColor.rgb;
        #include <fog_fragment>
        #ifdef USE_FOG
        if (darkness > .001) {
          vec3 relative = abyssPoint - lens;
          float dist = max(.001, length(relative));
          float cone = smoothstep(.892, .986, dot(relative, lampAxis) / dist);
          float lit = cone * (1. - smoothstep(lampRange * .45, lampRange + .001, dist));
          float spill = .24 * (1. - smoothstep(.4, 3.6, dist));
          // A dim penumbra reveals patrols at the sides of the lane.
          float fringe = smoothstep(.61,.94,dot(relative,lampAxis)/dist)
            * (1. - smoothstep(.38*lampRange, lampRange+.001, dist));
          float transmittance = max(spill, max(lit,.22*fringe) * exp(-.042 * dist));
          vec3 visibleColor = mix(fogColor, unfogged, transmittance);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, visibleColor, darkness);
        }
        #endif`)
    }
  })
  return (camera, depthFactor, time) => {
    amount.value = depthFactor
    range.value = lamp.visible ? lamp.distance : 0
    snow(time)
    if (!depthFactor) return
    lamp.getWorldPosition(lens.value).applyMatrix4(camera.matrixWorldInverse)
    lamp.target.getWorldPosition(axis.value).applyMatrix4(camera.matrixWorldInverse)
    axis.value.sub(lens.value).normalize()
  }
}
