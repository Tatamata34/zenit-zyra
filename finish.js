// Exterior finishes. Keep GLB buffers, transforms, lighting and animation tracks intact.
import * as T from 'three';
const paint=/car ?paint/i;
const windowPane=/windshield|glass/i;
const lens=/head ?light|tail|squareh|reflector - red|drl|headlight ridges/i;
const processed=new WeakSet();

// Blend shading normals only across adjoining, similarly oriented body panels.
export function refineNormals(root){
  root.traverse(mesh=>{
    const g=mesh.geometry,n=g?.attributes.normal;
    if(!mesh.isMesh||!n||!g.index||processed.has(g)||!paint.test(mesh.material.name))return;
    processed.add(g);
    const adj=Array.from({length:n.count},()=>new Set());
    const ix=g.index.array;
    for(let i=0;i<ix.length;i+=3)for(let k=0;k<3;k++){
      const a=ix[i+k],b=ix[i+(k+1)%3];adj[a].add(b);adj[b].add(a);
    }
    const a=new T.Vector3(),b=new T.Vector3(),sum=new T.Vector3();
    const smooth=n.clone();
    for(let i=0;i<n.count;i++){
      a.fromBufferAttribute(n,i).normalize();sum.copy(a).multiplyScalar(2);
      for(const k of adj[i]){
        b.fromBufferAttribute(n,k).normalize();
        if(a.dot(b)>.89)sum.add(b);
      }
      sum.normalize();
      smooth.setXYZ(i,sum.x,sum.y,sum.z);
    }
    g.setAttribute('normal',smooth);
  });
}

export function carFinish(source,base,night){
  const name=source.name||'';
  const m=source===base?source.clone():base;
  if(paint.test(name)){
    m.metalness=.24;m.roughness=.39;
    const belt=/blue car|^1 car/i.test(name)?.85:/car paint/i.test(name)?1.12:1.01;
    m.onBeforeCompile=shader=>{
      // Use a continuous side reflection across the long, low-poly door triangles.
      const vary='varying vec3 zrPanel; varying vec3 zrSide; uniform float zrBelt;\n';
      shader.uniforms.zrBelt={value:belt};
      shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        zrPanel=position;
        vec3 sideDir=vec3(.042*position.x,.63*(position.y-.61*zrBelt),sign(position.z));
        #ifdef USE_INSTANCING
          sideDir=mat3(instanceMatrix)*sideDir;
        #endif
        zrSide=normalMatrix*sideDir;
      `);
      shader.fragmentShader=vary+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        float skin=smoothstep(.60,.745,abs(zrPanel.z))*(1.-smoothstep(1.12,1.65,abs(zrPanel.x)))
          *smoothstep(.16,.32,zrPanel.y)*(1.-smoothstep(zrBelt-.04,zrBelt+.04,zrPanel.y));
        vec3 sideN=zrSide/max(length(zrSide),.0001);
        normal=normalize(mix(normal,sideN,.98*skin));
        nonPerturbedNormal=normal;
        diffuseColor.rgb *= 1.-.27*smoothstep(.48,.84,min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)));
      `);
      shader.uniforms.zrNight=night;
      shader.fragmentShader='uniform float zrNight;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += zrNight * (.036*diffuseColor.rgb + vec3(.003,.004,.006)) * (.35+.65*max(inverseTransformDirection(normal,viewMatrix).y,0.));');
    };
    m.customProgramCacheKey=()=>'zrCarFinish4';
    m.envMapIntensity=.83;
    if(m.isMeshPhysicalMaterial){
      m.ior=1.48;m.specularIntensity=.54;
      m.clearcoat=.56;m.clearcoatRoughness=.22;
    }
  }else if(/tire|tyre|rubber/i.test(name)){
    m.color.set(m.map?0x818383:0x252629);
    m.metalness=0;m.roughness=.83;m.envMapIntensity=.36;
    if(m.isMeshPhysicalMaterial){m.specularIntensity=.31;m.clearcoat=0}
  }else if(/rim|chrome|brake (disc|disk)|aluminum/i.test(name)&&!/logo/i.test(name)){
    const rim=/rim/i.test(name);
    m.color.set(rim?0x91969b:0xb2b6bb);m.metalness=.78;
    m.roughness=rim?.34:.27;m.envMapIntensity=.8;
    if(m.isMeshPhysicalMaterial)m.clearcoat=.1;
  }else if(/satin metallic (black|dark)|carbon fiber glossy|^matte plastic$/i.test(name)){
    m.color.set(0x272b30);m.metalness=.28;m.roughness=.41;
  }else if(lens.test(name)){
    if(/tail|reflector - red/i.test(name)){
      m.color.set(0x850f18);m.opacity=.91;
    }else if(/glass|drl|emission/i.test(name)){
      m.color.set(0x889499);m.opacity=m.transparent?.39:1;
    }
    m.roughness=.2;m.metalness=.18;
  }else if(windowPane.test(name)){
    m.color.set(0x162531);m.opacity=/dark|black/i.test(name)?.93:.77;
    m.roughness=.14;m.metalness=.12;m.envMapIntensity=.88;
    m.side=T.FrontSide;m.depthWrite=false;
    if(m.isMeshPhysicalMaterial){m.ior=1.51;m.specularIntensity=.8}
  }
  return m;
}

// One reusable alpha mask for the underbody and the four tyre contact patches.
let mask;
export function contact(mat){
  if(!mask){
    const canvas=document.createElement('canvas');
    canvas.width=256;canvas.height=128;
    const ctx=canvas.getContext('2d'),image=ctx.createImageData(256,128);
    for(let y=0;y<128;y++)for(let x=0;x<256;x++){
      const u=Math.abs((x+.5)/128-1),v=Math.abs((y+.5)/64-1);
      const body=.74*Math.exp(-((u/.78)**6+(v/.7)**4));
      const tyre=.86*Math.exp(-(((u-.55)/.135)**2+((v-.72)/.155)**2));
      image.data[(y*256+x)*4+3]=255*Math.min(1,body+tyre);
    }
    ctx.putImageData(image,0,0);
    mask=new T.CanvasTexture(canvas);
  }
  mat.map=mask;mat.opacity=.89;mat.userData.baseOpacity=mat.opacity;
}
export function parkedContact(parent,list,sample){
  if(!list.length)return;
  const batch=new T.InstancedMesh(sample.geometry,sample.material,list.length);
  const dummy=new T.Object3D();
  list.forEach((s,i)=>{
    dummy.position.set(s.c[0],s.y+.008,s.c[1]);
    dummy.rotation.y=Math.atan2(-s.a[1],s.a[0]);
    dummy.scale.set(5.42,1,2.49);dummy.updateMatrix();
    batch.setMatrixAt(i,dummy.matrix);
  });
  batch.renderOrder=2;batch.userData.blob=true;batch.name='parkContact';
  parent.add(batch);
}
