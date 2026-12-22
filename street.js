// Shader additions for hard landscaping. All distances in metres.
const common=`
float zrHash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z);
}
float zrJoint(vec2 p,float width){
  vec2 w=max(fwidth(p),vec2(.0001));
  vec2 r=abs(fract(p+.5)-.5);
  vec2 m=(1.-smoothstep(vec2(width),vec2(width)+w,r))*min(vec2(1.),width*2./w);
  return max(m.x,m.y);
}
`;
const details={
  paving:`
    vec2 slab=mat2(.957,-.29,.29,.957)*zrW.xz/vec2(.6,.4);
    slab.x+=mod(floor(slab.y),2.)*.5;
    float grout=zrJoint(slab,.008);
    vec3 stone=vec3(.365,.359,.34)*(.94+.12*zrHash(floor(slab)));
    diffuseColor.rgb=mix(diffuseColor.rgb,stone,.74)*(1.-.32*grout);
  `,
  concrete:`
    vec2 slab=mat2(.957,-.29,.29,.957)*zrW.xz/2.45;
    diffuseColor.rgb*=vec3(.79,.81,.83)*(.965+.065*zrHash(floor(slab))-.29*zrJoint(slab,.0025));
  `,
  ramp:`
    float depth=smoothstep(-29.6,-10.,zrW.x);
    float edge=smoothstep(1.75,2.55,abs(zrW.z-18.5));
    float tyres=1.-smoothstep(.11,.37,abs(abs(zrW.z-18.5)-.82));
    float grooves=zrJoint(vec2(zrW.x*10.,.5),.038);
    diffuseColor.rgb=vec3(.32,.31,.29)*(1.-.75*depth)*(1.-.43*edge-.16*tyres-.19*grooves);
  `,
  ring:`
    vec2 offset=zrW.xz-vec2(-45.,8.);
    vec2 block=vec2(atan(offset.y,offset.x)*14.005635,length(offset)*3.16);
    diffuseColor.rgb=vec3(.38,.357,.33)*(.88+.22*zrHash(floor(block))-.48*zrJoint(block,.026));
  `,
  soil:`
    diffuseColor.rgb*=.72+.52*zrHash(floor(zrW.xz*8.));
  `,
  asphalt:`
    diffuseColor.rgb*=vec3(.81,.795,.78);
  `,
  marking:`
    diffuseColor.rgb*=.77+.18*zrHash(floor(zrW.xz*9.));
  `
};
export function street(m,kind){
  const fn=m.onBeforeCompile, key=m.customProgramCacheKey();
  m.customProgramCacheKey=()=>key+'-street-'+kind;
  m.onBeforeCompile=function(shader,renderer){
    fn.call(this,shader,renderer);
    shader.vertexShader='varying vec3 zrW;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nzrW=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='varying vec3 zrW;\n'+common+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n'+(kind==='concrete'?'vec3 originalBase=diffuseColor.rgb;':'')+details[kind]+`
      float zrFade=1.-smoothstep(.012,.063,length(fwidth(zrW.xz)));
      diffuseColor.rgb*=1.+zrFade*.18*(zrHash(floor(zrW.xz*125.))-.5);
      `+(kind==='concrete'?'if(abs(zrW.y-.001)>.002 || zrW.x > -6. || zrW.z < -15. || zrW.z > 64.) diffuseColor.rgb=originalBase;':''));
  };
  return m;
}
