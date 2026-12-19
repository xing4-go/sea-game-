import {brush} from './paint.js'

// Positions before model and instance transforms keep the paint on each object.
export function paintObjects(scene){
 const ink=brush()
 ink.anisotropy=4
 const seen=new Set()
 scene.traverse(item=>{
  const mat=item.material
  if(!item.isMesh||seen.has(mat)||(!mat.isMeshStandardMaterial&&!item.isInstancedMesh))return
  seen.add(mat)
  const prior=mat.onBeforeCompile
  const key=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>key+'-pigment'
  mat.onBeforeCompile=(shader,renderer)=>{
   prior.call(mat,shader,renderer)
   shader.uniforms.pigmentMap={value:ink}
   shader.vertexShader='varying vec3 pigmentPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    pigmentPosition=position;
    #ifdef USE_INSTANCING
     // Stable per-instance offset. Never key the stroke to a moving world position.
     float seed=float(gl_InstanceID);
     pigmentPosition+=fract(seed*vec3(.618034,.381966,.414214))*4.8;
    #endif
   `)
   shader.fragmentShader='uniform sampler2D pigmentMap; varying vec3 pigmentPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec3 surfacePt=pigmentPosition;
    vec2 paintUV=vec2(surfacePt.x+.41*surfacePt.z,surfacePt.y+.74*surfacePt.z);
    paintUV+=.28*vec2(sin(dot(surfacePt,vec3(.7,.54,.82))),cos(dot(surfacePt,vec3(.35,.94,-.5))));
    paintUV.y+=.14*sin(3.2*paintUV.x+surfacePt.y)+.042*cos(6.7*paintUV.x+surfacePt.z);
    paintUV*=vec2(.29,.41);
    float dab=texture2D(pigmentMap,paintUV).r;
    float fine=texture2D(pigmentMap,mat2(2.53,.31,-.41,2.76)*paintUV+.13).r;
    float lip=dab-texture2D(pigmentMap,paintUV+vec2(.0,.003)).r;
    diffuseColor.rgb*=clamp(.72+.51*dab+.28*fine+.37*lip,.5,1.5);
    diffuseColor.rgb+=vec3(.036,.055,.049)*smoothstep(.62,.94,dab);
   `)
  }
 })
}
