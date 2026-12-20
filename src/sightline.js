import * as T from 'three'

// Cut a soft corridor along the actual camera-to-player segment, including
// instanced plants and animated meshes. No camera teleport when a branch passes.
export function protectView(scene,ship,diver,renderer){
 const focus={value:new T.Vector3()},radius={value:1},diving={value:0}
 const protectedMeshes=new Set(),hull=new Set(),materials=new Set()
 diver.traverse(m=>protectedMeshes.add(m))
 ship.traverse(m=>hull.add(m))
 const gl=renderer.getContext()
 const msaa=gl.getParameter(gl.SAMPLES)>1
 scene.traverse(obj=>{
  const mat=obj.material
  if(!obj.isMesh||protectedMeshes.has(obj)||materials.has(mat)||mat.isShaderMaterial)return
  materials.add(mat)
  const onBoat=hull.has(obj)
  const previous=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>key+'-sight-'+onBoat
  const coverage=msaa&&!mat.transparent
  if(coverage)mat.alphaToCoverage=true
  mat.onBeforeCompile=(shader,context)=>{
   previous.call(mat,shader,context)
   shader.uniforms.focusView=focus
   shader.uniforms.focusRadius=radius
   shader.uniforms.diving=diving
   shader.vertexShader='varying vec3 sightPosition;\n'+shader.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    sightPosition=mvPosition.xyz;
   `)
   shader.fragmentShader=`
    varying vec3 sightPosition;
    uniform vec3 focusView;
    uniform float focusRadius,diving;
   `+shader.fragmentShader.replace('#include <opaque_fragment>',`
    #include <opaque_fragment>
    ${onBoat?'if(diving>.5)':''}{
     float axisLength=length(focusView);
     vec3 axis=focusView/max(.01,axisLength);
     float along=dot(sightPosition,axis);
     float lateral=length(sightPosition-axis*along);
     float corridor=mix(.32,focusRadius,clamp(along/axisLength,0.,1.));
     float opening=1.-smoothstep(.72*corridor,1.42*corridor,lateral);
     float coverage=1.-opening*(1.-smoothstep(axisLength-.28,axisLength+.12,along));
     coverage*=smoothstep(.5,1.42,length(sightPosition));
     if(coverage<=.001)discard;
     ${coverage||mat.transparent?'gl_FragColor.a*=coverage;':'if(coverage<.5)discard;'}
    }
   `)
  }
 })
 return (camera,swim,avatar=diver,scenic=false)=>{
  camera.updateMatrixWorld()
  focus.value.copy(swim?avatar.position:ship.position)
  if(!swim)focus.value.y+=1.45
  focus.value.applyMatrix4(camera.matrixWorldInverse)
  if(scenic)focus.value.set(0,0,-.02)
  radius.value=swim?1.08:2.25
  diving.value=swim?1:0
 }
}
