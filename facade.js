// Exterior only. Retain the original palette, timeline, clips and material fades.
let density,streetReflection;
const panes=new WeakSet();
export function prepareWindows(root, T){
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(!o.isMesh || !/^glass(Lit)?$/.test(o.material.name))return;
    const g=o.geometry;
    if(panes.has(g))return;
    panes.add(g);
    const pos=g.attributes.position, idx=g.index;
    const points=Array.from({length:pos.count},(_,i)=>new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld));
    const ids=points.map((_,i)=>i);
    function parent(i){
      while(ids[i]!==i){ids[i]=ids[ids[i]];i=ids[i]}
      return i;
    }
    if(idx)for(let k=0;k<idx.count;k+=3){
      const first=parent(idx.getX(k));
      ids[parent(idx.getX(k+1))]=first;
      ids[parent(idx.getX(k+2))]=first;
    }
    const boxes=new Map();
    points.forEach((p,i)=>{
      const key=parent(i);
      if(!boxes.has(key))boxes.set(key,new T.Box3());
      boxes.get(key).expandByPoint(p);
    });
    const uv=new Float32Array(pos.count*4);
    points.forEach((p,i)=>{
      const {min,max}=boxes.get(parent(i));
      const axis=max.x-min.x>max.z-min.z?'x':'z';
      const w=max[axis]-min[axis],h=max.y-min.y;
      if(w<.08||h<.16||h>5.5||w>12)return;
      uv.set([(p[axis]-min[axis])/w,(p.y-min.y)/h,
        (Math.sin(min.x*8.123+min.z*3.742+min.y*11.22)*.5+.5),max.y<6.85?2:1],4*i);
    });
    g.setAttribute('zrPane',new T.BufferAttribute(uv,4));
  });
}




const field=`
varying vec3 zrWorld;
uniform sampler2D zrField;
uniform float zrDusk;
float zrDensity(vec3 world){
  vec3 q=clamp((world+vec3(60.,2.,32.))*2.,vec3(0.),vec3(255.,126.,255.));
  float i=floor(q.y);
  vec2 u0=vec2(mod(i,8.),floor(i/8.));
  vec2 u1=vec2(mod(i+1.,8.),floor((i+1.)/8.));
  vec2 uv=(q.xz+.5)/256.;
  return mix(texture2D(zrField,(u0+uv)/vec2(8.,16.)).r,
             texture2D(zrField,(u1+uv)/vec2(8.,16.)).r,fract(q.y));
}
`;

const glass=`
if(zrWindow.w>.5) {
  vec3 eye=normalize(cameraPosition-zrWorld);
  vec3 reflection=reflect(-eye,zrN);
  float fresnel=pow(1.-clamp(abs(dot(zrN,eye)),0.,1.),3.);
  float shop=step(1.5,zrWindow.w);
  vec2 uv=zrWindow.xy;
  float seed=zrWindow.z;
  vec2 edge=min(uv,1.-uv);
  float reveal=smoothstep(.0,.055,min(edge.x,edge.y));
  float sky=smoothstep(-.25,.24,reflection.y);
  float neighbour=zrDensity(zrWorld+reflection*9.)*.55+zrDensity(zrWorld+reflection*19.)*.45;
  float light=1.-zrDusk*.86;
  // Local reflection probe, with the sky still provided by the dynamic sun model.
  vec3 ray=normalize(reflection+(zrWorld-vec3(-39.,3.6,13.))/112.);
  vec3 view=textureCube(zrOutside,vec3(-ray.x,ray.yz),1.35).rgb;
  float horizon=1.-smoothstep(.30,.55,abs(ray.y));
  float probeWeight=horizon*light*(.11+.17*shop+.18*fresnel);
  vec3 sceneReturn=view*probeWeight*(1.-.42*sky);
  vec3 skyTint=mix(vec3(1.),vec3(1.18,.86,.64),zrSunset);
  float back=clamp(uv.y-.28*eye.y,.0,1.);
  float lateral=dot(eye,vec3(zrN.z,0.,-zrN.x));
  float folds=(.5+.5*cos((uv.x+.09*lateral)*42.))*(1.-smoothstep(.01,.06,fwidth(uv.x)));
  float blind=(1.-shop)*smoothstep(.48,.72,seed);
  float shade=mix(1.,.62+.32*folds,blind);
  float depth=(.38+.62*smoothstep(.0,.26,back))*(1.-.32*smoothstep(.74,1.,back));
  vec3 skySheen=skyTint*vec3(.080,.115,.153)*(.23+.77*sky)*(.62+.38*seed);
  vec3 tint=diffuseColor.rgb*(.28+.7*back)*(.6+seed)*shade;
  vec3 bounce=(skySheen*(.62+fresnel)+tint)*light*(1.-.74*neighbour);
  vec3 surface=outgoingLight-totalEmissiveRadiance;
  // Diffuse transmission into the shaded glazing recess, not a view into the apartment scene.
  bounce+=sceneReturn;
  bounce+=vec3(.085,.052,.03)*zrSunset*seed*(.24+shop*.62)*shade;
  vec3 inside=totalEmissiveRadiance*(.29+.52*seed)*shade*depth;
  inside*=mix(vec3(1.,.93,.82),vec3(1.,1.12,1.27),seed);
  // A soft return from the soffit and side reveals behind the shop glazing.
  float ceiling=smoothstep(.70,.96,back)*(1.-smoothstep(.965,1.,back));
  inside+=shop*vec3(.11,.064,.032)*(.26+ceiling*1.9)*(.16+.84*zrDusk);
  vec3 gasket=(.013+.036*sky)*vec3(.74,.88,.96)*light*(1.-smoothstep(.0,.017,edge.y));
  outgoingLight=(surface*(.58+.32*fresnel)+bounce+inside)*(.56+.44*reveal)+gasket;
}
`;
const finish=`
vec3 zrN=inverseTransformDirection(normal,viewMatrix);
float face=smoothstep(.06,.22,zrWorld.y);
float cavity=zrDensity(zrWorld+zrN*.94+vec3(0.,.24,0.));
float occlusion=smoothstep(.085,.62,cavity);
float directness=max(dot(zrN,vec3(0.,1.,0.)),0.);
float exposure=max(max(outgoingLight.r,outgoingLight.g),outgoingLight.b);
vec3 balanced=outgoingLight/(1.+.46*max(0.,exposure-.53));
balanced*=1.-occlusion*.44;
balanced+=diffuseColor.rgb*(.013+.023*directness)*zrDusk*(1.-occlusion);
outgoingLight=mix(outgoingLight,balanced,face);
`;

export function facade(m,k,T,nightLevel,sunSource){
  const isGlass=k==='glass'||k==='glassLit';
  if(!isGlass&&!['podium','terrace','plaster','frame','wood','brick','railSteel','railGlass'].includes(k))return;
  if(isGlass)m.defaultAttributeValues={zrPane:[0,0,0,0]};
  if(isGlass&&!streetReflection){
    // Upper/lower faces are unused outside the horizon band.
    const paths=['west','east','west','west','south','north'].map(n=>'model/tex/reflect-'+n+'.jpg');
    streetReflection=new T.CubeTextureLoader().load(paths);
    streetReflection.colorSpace=T.SRGBColorSpace;
  }
  if(!density){
    density=new T.TextureLoader().load('model/tex/facade-field.png');
    density.flipY=false;density.generateMipmaps=false;density.minFilter=T.LinearFilter;
    density.format=T.RedFormat;
  }
  if(k==='frame'){m.roughness=.33;m.metalness=.58}
  if(k==='podium'){m.roughness=.49;m.metalness=.21}
  if(k==='railGlass'){m.ior=1.52;m.opacity=.215;m.roughness=.062;m.envMapIntensity=1.35}
  if(k==='railSteel'){m.roughness=.27;m.metalness=.74}
  const prev=m.onBeforeCompile,key=m.customProgramCacheKey();
  const dusk={value:0};
  const sunset={value:0};
  m.onBeforeRender=()=>{
    dusk.value=nightLevel();
    const light=sunSource();
    if(!light)return;
    const p=light.position,t=light.target.position;
    sunset.value=(1-dusk.value)*(1-T.MathUtils.smoothstep((p.y-t.y)/Math.max(1,p.distanceTo(t)),.035,.29));
  };
  m.customProgramCacheKey=()=>key+'-facade-'+k;
  m.onBeforeCompile=function(s,r){
    prev.call(this,s,r);
    s.uniforms.zrField={value:density};s.uniforms.zrDusk=dusk;
    const varying=isGlass?'varying vec4 zrWindow;\n':'';
    s.vertexShader='varying vec3 zrWorld;\n'+varying+(isGlass?'attribute vec4 zrPane;\n':'')+
      s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nzrWorld=(modelMatrix*vec4(transformed,1.)).xyz;\n'+(isGlass?'zrWindow=zrPane;':''));
    s.fragmentShader=field+varying+s.fragmentShader;
    if(isGlass){
      s.uniforms.zrOutside={value:streetReflection};s.uniforms.zrSunset=sunset;
      s.fragmentShader='uniform samplerCube zrOutside; uniform float zrSunset;\n'+s.fragmentShader;
      s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nif(zrWindow.w>.5)roughnessFactor=.058+.025*zrWindow.z;');
    }
    if(k==='plaster'||k==='podium'){
      s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 grid=floor(zrWorld*96.);
        float micro=fract(dot(fract(grid*.1031),fract(grid.zxy*.1437+1.47))*73.);
        float weight=1.-smoothstep(.009,.055,length(fwidth(zrWorld)));
        diffuseColor.rgb*=1.+(micro-.5)*.135*weight;
      `);
    }
    const shading=isGlass?('vec3 zrN=inverseTransformDirection(normal,viewMatrix);'+glass):finish;
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',shading+'\n#include <opaque_fragment>');
  };
}
