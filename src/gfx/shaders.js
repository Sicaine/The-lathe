/** GLSL sources. Everything is shaded in linear space, millimetres. */
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

const FRAME = `
layout(std140) uniform Frame {
  mat4 uViewProj;
  mat4 uShadow;
  vec4 uEye;       // xyz, time
  vec4 uSun;       // direction to light, intensity
  vec4 uSH[9];
  vec4 uLamp;      // machine lamp position, intensity
  vec4 uMisc;      // exposure, env mips, highlight pulse, -
};`;

/** Procedural studio: a daylight workshop with ceiling light bands. */
export const ENV_FN = `
vec3 studio(vec3 d) {
  vec3 col = mix(vec3(.40,.41,.42), vec3(.66,.67,.68), smoothstep(-.1,.7,d.y));
  if (d.y < 0.) col = mix(vec3(.30,.30,.305), vec3(.17,.17,.175), smoothstep(0.,-.6,d.y));
  // ceiling light bands
  if (d.y > .12) {
    vec2 p = d.xz / d.y;
    float band = smoothstep(.13,.09,abs(fract(p.y*.42+.5)-.5)) * smoothstep(3.6,3.2,abs(p.x));
    band *= smoothstep(4.6,3.8,abs(p.y));
    col += vec3(1.,.985,.95) * band * 7.5;
  }
  // tall windows on the back wall and on the left
  if (d.z < -.15) {
    vec2 p = d.xy / -d.z;
    float w = step(-.02,p.y)*smoothstep(1.02,1.,p.y) * smoothstep(.46,.44,abs(fract(p.x*.72)-.5)) * smoothstep(2.6,2.5,abs(p.x));
    w *= smoothstep(.0,.02,abs(fract(p.y*2.)-.5)-.0);
    col = mix(col, vec3(.86,.94,1.)*4.6, w);
  }
  if (d.x < -.2) {
    vec2 p = d.zy / -d.x;
    float w = step(0.,p.y)*smoothstep(.9,.88,p.y) * smoothstep(.47,.45,abs(fract(p.x*.6+.2)-.5));
    col = mix(col, vec3(.9,.95,1.)*3.2, w);
  }
  // darker furniture band gives metal something to reflect
  if (d.x > .1 && abs(d.y+.02) < .22) col *= mix(1.,.5, smoothstep(.1,.5,d.x));
  if (d.z > .1 && abs(d.y+.05) < .25) col *= mix(1.,.6, smoothstep(.1,.6,d.z));
  return col;
}`;

const LIGHT = `
uniform samplerCube uEnv;
uniform sampler2DShadow uShadowMap;
const float PI = 3.14159265;
float D_GGX(float nh, float a) { float a2=a*a, d=(nh*a2-nh)*nh+1.; return a2/(PI*d*d); }
float V_Smith(float nv, float nl, float a) { return .5/(mix(2.*nl*nv, nl+nv, a)+1e-4); }
vec3 envBRDF(vec3 f0, float rough, float nv) {
  vec4 r = rough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);
  float a4 = min(r.x*r.x, exp2(-9.28*nv))*r.x+r.y;
  vec2 ab = vec2(-1.04,1.04)*a4+r.zw;
  return f0*ab.x+ab.y;
}
vec3 irradiance(vec3 n) {
  return max(vec3(0.), uSH[0].rgb + uSH[1].rgb*n.y + uSH[2].rgb*n.z + uSH[3].rgb*n.x
   + uSH[4].rgb*n.x*n.y + uSH[5].rgb*n.y*n.z + uSH[6].rgb*(3.*n.z*n.z-1.) + uSH[7].rgb*n.x*n.z + uSH[8].rgb*(n.x*n.x-n.y*n.y));
}
float shadow(vec3 wp, vec3 n) {
  vec4 s = uShadow*vec4(wp+n*5.,1.);
  vec3 c = s.xyz*.5+.5;
  if (any(lessThan(c,vec3(0.)))||any(greaterThan(c,vec3(1.)))) return 1.;
  float r = fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)*6.283;
  mat2 m = mat2(cos(r),sin(r),-sin(r),cos(r));
  float v=0.; vec2 px = vec2(1.6)/vec2(textureSize(uShadowMap,0));
  v+=texture(uShadowMap,vec3(c.xy+m*vec2(.35,.1)*px,c.z-.0006));
  v+=texture(uShadowMap,vec3(c.xy+m*vec2(-.8,.5)*px,c.z-.0006));
  v+=texture(uShadowMap,vec3(c.xy+m*vec2(.4,-1.1)*px,c.z-.0006));
  v+=texture(uShadowMap,vec3(c.xy+m*vec2(1.2,.9)*px,c.z-.0006));
  v+=texture(uShadowMap,vec3(c.xy+m*vec2(-1.3,-.6)*px,c.z-.0006));
  return v*.2;
}
/** aniso > 0 stretches the reflection across the tool marks (direction t = along marks). */
vec3 shade(vec3 wp, vec3 n, vec3 base, float rough, float metal, vec3 t, float aniso, float occl) {
  vec3 v = normalize(uEye.xyz-wp);
  float nv = max(dot(n,v),.02);
  if (dot(n,v) < 0.) n = normalize(n - v*dot(n,v)*1.02);
  vec3 f0 = mix(vec3(.04), base, metal), diff = base*(1.-metal);
  float a = max(rough*rough,.002);
  vec3 bn = n;
  if (aniso > 0.) { vec3 at = cross(t,v); vec3 an = cross(at,t); bn = normalize(mix(n, normalize(an+n*1e-4), aniso*.72*clamp(5.*rough,.3,1.))); }
  vec3 r = reflect(-v,bn);
  float lod = sqrt(rough)*uMisc.y*.92;
  vec3 spec = textureLod(uEnv,r,lod).rgb;
  float horizon = clamp(1.+1.2*dot(r,n),0.,1.); spec *= horizon*horizon;
  // the floor and the machine itself block light from below
  float up = mix(.55,1.,smoothstep(-.6,.5,r.y));
  vec3 col = diff*irradiance(n)*occl + spec*up*envBRDF(f0,rough,nv)*mix(occl,1.,metal*.4);
  // key light
  vec3 l = uSun.xyz; float nl = dot(n,l);
  if (nl > 0.) {
    float sh = shadow(wp,n);
    vec3 h = normalize(l+v); float nh=max(dot(n,h),0.);
    float ra = max(a,.012);
    float d = D_GGX(nh,ra);
    if (aniso > 0.) { float th=dot(t,h); d = mix(d, D_GGX(sqrt(max(0.,1.-th*th)),ra)*.2, aniso*.8); }
    vec3 f = f0+(1.-f0)*pow(1.-max(dot(v,h),0.),5.);
    col += (diff/PI + min(d,60.)*V_Smith(nv,nl,ra)*f)*nl*sh*uSun.w*vec3(1.,.975,.93);
  }
  // machine lamp
  if (uLamp.w > 0.) {
    vec3 L = uLamp.xyz-wp; float d2=dot(L,L); L*=inversesqrt(d2); float ln=max(dot(n,L),0.);
    vec3 h=normalize(L+v); float at = uLamp.w*9e4/(d2+4e4);
    col += (diff/PI + min(D_GGX(max(dot(n,h),0.),max(a,.03)),12.)*V_Smith(nv,ln,a)*f0)*ln*at*vec3(1.,.98,.95);
  }
  return col;
}
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return noise(p)*.5+noise(p*2.1+7.)*.25+noise(p*4.3+3.)*.125+noise(p*8.7)*.0625; }
vec2 triUV(vec3 p, vec3 n){ vec3 a=abs(n); return a.x>a.y&&a.x>a.z ? p.zy : a.y>a.z ? p.xz : p.xy; }
`;

export const mainVS = HEAD + FRAME + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aNor;
layout(location=2) in vec4 aCol;
layout(location=3) in uvec4 aMat;
layout(location=4) in vec2 aUV;
uniform mat4 uModel;
out vec3 vW, vN, vO, vON; out vec2 vUV;
flat out vec4 vMat; out vec4 vCol;
void main(){
  vec4 w = uModel*vec4(aPos,1.);
  vW=w.xyz; vN=mat3(uModel)*aNor.xyz; vO=aPos; vON=aNor.xyz; vUV=aUV;
  vCol=vec4(pow(aCol.rgb,vec3(2.2)),aCol.a); vMat=vec4(vec2(aMat.xy)/255.,vec2(aMat.zw));
  gl_Position=uViewProj*w;
}`;

export const mainFS = HEAD + FRAME + LIGHT + `
in vec3 vW, vN, vO, vON; in vec2 vUV; flat in vec4 vMat; in vec4 vCol;
uniform sampler2D uAtlas; uniform sampler2D uScreen;
uniform mat4 uModel;
uniform vec4 uTint;    // rgb highlight, amount
uniform float uAlpha;  // < 1: transparent pass, negative: dithered fade
out vec4 o;
void main(){
  if (uAlpha < 0. && hash(gl_FragCoord.xy) > -uAlpha) discard;
  vec3 n = normalize(vN), base = vCol.rgb, on = normalize(vON);
  float rough = max(vMat.x,.045), metal = vMat.y; int pat = int(vMat.z+.5); float wz = fwidth(vO.z);
  vec3 t = vec3(1,0,0); float aniso=0., occl=1.; vec3 emit=vec3(0.);
  float dist = length(uEye.xyz-vW), near = clamp(1.-dist/2600.,0.,1.);
  vec2 p = triUV(vO,on);
  if (pat==1) { // sprayed paint: fine orange peel
    float h=noise(p*.55), hx=noise((p+vec2(.6,0))*.55), hy=noise((p+vec2(0,.6))*.55);
    n=normalize(n+mat3(uModel)*(abs(on.x)>.5?vec3(0,hy-h,hx-h):abs(on.y)>.5?vec3(hx-h,0,hy-h):vec3(hx-h,hy-h,0))*.045*near);
    rough=clamp(rough+(noise(p*.02)-.5)*.08,.05,1.);
  } else if (pat==2) { // ground / brushed along x
    float g=noise(vec2(vO.x*.012,(vO.y+vO.z*1.31)*3.1))*.6+noise(vec2(vO.x*.04,(vO.y+vO.z*1.31)*9.))*.4;
    g=mix(.5,g,clamp(1.6-dist/900.,.12,1.));
    rough=clamp(rough*(.75+g*.55),.05,1.); base*=.92+g*.12; t=normalize(mat3(uModel)*vec3(1,0,0)); aniso=.45*step(abs(on.x),.7); base*=mix(1.,.62,smoothstep(.6,1.,normalize(vN).y));
    rough+=.06*smoothstep(.45,.8,fbm(vO.xz*.011));
  } else if (pat==3) { // turned: marks run around the axis
    int ax=int(vMat.w+.5); vec3 A=ax==0?vec3(1,0,0):ax==1?vec3(0,1,0):vec3(0,0,1);
    vec3 rd=vO-A*dot(vO,A); float r=length(rd), s=dot(vO,A);
    float g=noise(vec2((r+s*1.7)*5.,1.5)); rough=clamp(rough*(.8+g*.45),.04,1.); base*=.94+.09*g;
    t=normalize(mat3(uModel)*cross(A,rd/max(r,.01))); aniso=.85;
  } else if (pat==4) { // rough casting
    float h=fbm(p*.35); n=normalize(n+(vec3(noise(p*.8),noise(p*.8+9.),noise(p*.8+23.))-.5)*.28*near); base*=.8+.4*h; rough=clamp(rough+.15*(h-.4),.2,1.);
  } else if (pat==5) { // sealed workshop floor
    float a=fbm(vW.xz*.0016), b=fbm(vW.xz*.013), c=noise(vW.xz*.4);
    base*=.8+.2*a+.1*b+.05*c; rough=clamp(.34+.22*b+.18*a,.2,.9);
    vec2 j=abs(fract(vW.xz/3000.+.5)-.5)*3000.; float line=smoothstep(3.5,1.5,min(j.x,j.y)); base*=1.-.35*line; rough=mix(rough,.9,line);
    vec2 q=(vW.xz-vec2(450.,250.))/vec2(1350.,850.); occl=mix(.62,1.,smoothstep(.55,1.15,length(q)));
  } else if (pat==6) { vec4 d=texture(uAtlas,vUV); if (vMat.w>.5 && d.a<.5) discard; base=mix(base,pow(min(d.rgb/max(d.a,.001),vec3(1.)),vec3(2.2)),d.a); metal*=1.-d.a; rough=mix(rough,.45,d.a); }
  else if (pat==7) { // oiled beech
    float g=fbm(vec2(vO.x*.006,(vO.z+vO.y)*.09)), f=noise(vec2(vO.x*.02,(vO.z+vO.y)*1.4)); base*=.72+.38*g+.12*f; rough=.42+.2*g;
    float s=smoothstep(.2,.6+wz,31.-abs(fract(vO.z/62.)-.5)*62.); base*=1.-.4*(1.-s)*min(1.,.8/(wz+.01)); // plank joints fade out before they flicker
  } else if (pat==8) { float g=fbm(p*.004); base*=.95+.08*g; n=normalize(n+(vec3(noise(p*.09),noise(p*.09+5.),noise(p*.09+11.))-.5)*.03); }
  else if (pat==9) { emit=base*(vMat.w*.12); }
  else if (pat==10) { vec3 s=pow(texture(uScreen,vUV).rgb,vec3(2.2)); emit=s*1.15; base=vec3(.02); rough=.12; }
  else if (pat==11) { vec3 rd=vec3(0,vO.yz); float a=atan(vO.z,vO.y)*length(rd); vec2 k=vec2(vO.x+a,vO.x-a)*1.9; vec2 w=abs(fract(k)-.5);
    n=normalize(n+mat3(uModel)*(vec3(1,0,0)*(fract(k.x)+fract(k.y)-1.)*.6)); base*=.55+.9*min(w.x,w.y); rough=.45; }
  else if (pat==12) { n=normalize(n+(vec3(noise(p*1.9),noise(p*1.9+4.),noise(p*1.9+8.))-.5)*.12*near); }
  else if (pat==13) { vec2 g=fract(p/7.)-.5; if (length(g)<.33 && dist<5200.) base*=.12; }
  else if (pat==14) { // view through the windows: sky, soft trees, yard
    float h=(vO.y-1500.)/1250., t1=fbm(vec2(vO.x*.0021,h*2.)), tr=smoothstep(.02,-.02,h-.30-.34*t1);
    vec3 sky=mix(vec3(.93,.96,1.),vec3(.55,.74,.95),smoothstep(.25,1.1,h)); sky=mix(sky,vec3(1.),smoothstep(.42,.7,fbm(vec2(vO.x*.0011+3.,h*2.4)))*.7);
    vec3 g=mix(vec3(.20,.27,.17),vec3(.42,.50,.33),t1+.3*noise(vO.xy*.02)); emit=mix(sky*1.25,g*.95,tr*.9); base=vec3(.02); rough=.2; }
  // object space contact shade towards the ground
  occl *= mix(.6,1.,smoothstep(0.,260.,vW.y+(pat==5?400.:0.)));
  vec3 c = shade(vW,n,base,rough,metal,t,aniso,occl)+emit;
  c = mix(c, uTint.rgb, uTint.a*(.35+.65*pow(1.-abs(dot(n,normalize(uEye.xyz-vW))),1.5)));
  float al = uAlpha>0.&&uAlpha<1. ? clamp(uAlpha+pow(1.-abs(dot(n,normalize(uEye.xyz-vW))),4.)*.4,0.,1.) : 1.;
  o = vec4(c*(al<1.?al:1.), al);
}`;

/** Depth-only for the shadow map. */
export const shadowVS = HEAD + FRAME + `
layout(location=0) in vec3 aPos; uniform mat4 uModel;
void main(){ gl_Position=uShadow*uModel*vec4(aPos,1.); }`;
export const shadowFS = HEAD + `void main(){}`;

/**
 * Workpiece. Rings are instances: aA/aB = (z mm, cell, surface 0 outer 1 inner,
 * face flag). Radii come from the float map, normals are derived per pixel.
 */
const WORK_FETCH = `
uniform sampler2D uMap; uniform sampler2D uAttr;
uniform mat4 uModel; uniform vec4 uGrid; // n cells, NT, dz, -
float radiusAt(float c, float th, int ch){
  int i=clamp(int(c),0,int(uGrid.x)-1); float a=th*uGrid.y; int t=int(floor(a)); float f=a-float(t); int N=int(uGrid.y);
  vec2 r0=texelFetch(uMap,ivec2(i,t%N),0).rg, r1=texelFetch(uMap,ivec2(i,(t+1)%N),0).rg;
  return mix(r0[ch],r1[ch],f);
}`;
const WORK_VS = (shadow) => HEAD + FRAME + WORK_FETCH + `
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB;
out vec3 vW; out vec4 vP; out vec3 vL; flat out int vFace; flat out int vCh;
void main(){
  int k=gl_VertexID; float th=float(k>>1)/${'${SEG}'}.; bool b=(k&1)==1; vec4 q=b?aB:aA;
  int ch=int(q.z+.5); float r=radiusAt(q.y,fract(th),ch);
  float a=th*6.28318531; vec3 l=vec3(q.x,r*cos(a),r*sin(a));
  vec4 w=uModel*vec4(l,1.); vW=w.xyz; vL=l; vP=vec4(q.x/uGrid.z,th,r,0.); vFace=int(aA.w); vCh=int(aA.z+.5);
  gl_Position=${shadow ? 'uShadow' : 'uViewProj'}*w;
}`;
export const WORK_SEG = 96;
export const workVS = WORK_VS(false).replace('${SEG}', WORK_SEG);
export const workShadowVS = WORK_VS(true).replace('${SEG}', WORK_SEG);
export const workFS = HEAD + FRAME + LIGHT + WORK_FETCH + `
in vec3 vW; in vec4 vP; in vec3 vL; flat in int vFace; flat in int vCh;
uniform vec4 uRaw, uCut;  // colour, roughness
uniform vec4 uRaw2;       // raw metalness, rust, spin blur, seed
out vec4 o;
void main(){
  float N=uGrid.x, th=fract(vP.y), c=vP.x, fw=max(1.,min(24.,fwidth(c)*1.2));
  float ang=th*6.28318531; vec3 er=vec3(0.,cos(ang),sin(ang)), et=vec3(0.,-sin(ang),cos(ang)), ez=vec3(1,0,0);
  vec3 n; float s=vCh==1?-1.:1.;
  float cc=c; float aliasR=0.;
  if (vFace!=0) { n=ez*float(vFace); cc = c + float(vFace)*.6; } // the removed cell in front knows how the face was made
  else {
    float a=clamp(cc-fw,0.,N-1.), b=clamp(cc+fw,0.,N-1.);
    float d=(radiusAt(b,th,vCh)-radiusAt(a,th,vCh))/max(1.,b-a)/uGrid.z;
    float dt=(radiusAt(cc,fract(th+1./uGrid.y),vCh)-radiusAt(cc,fract(th-1./uGrid.y+1.),vCh))/(2.*6.28318531/uGrid.y*max(vP.z,.2));
    d=clamp(d,-6.,6.); dt=clamp(dt,-1.2,1.2);
    float d1=(radiusAt(min(cc+1.,N-1.),th,vCh)-radiusAt(cc,th,vCh))/uGrid.z; aliasR=clamp(abs(d1-d)*.35,0.,.35)*step(1.5,fw);
    n=normalize(er-ez*d-et*dt*(1.-uRaw2.z)); n*=s;
  }
  ivec2 ij=ivec2(clamp(int(cc),0,int(N)-1), int(th*uGrid.y)%int(uGrid.y));
  vec4 at=texelFetch(uAttr,ij,0);
  if (uRaw2.z>0.) { vec4 m=at; for(int k=1;k<6;k++) m+=texelFetch(uAttr,ivec2(ij.x,(ij.y+k*12)%int(uGrid.y)),0); at=mix(at,m/6.,uRaw2.z); }
  float cut=at.r; if (vFace!=0) cut=max(cut,.6); if (vCh==1) cut=1.;
  // raw skin: scale, rust, drawing lines
  vec2 q=vec2(vL.x*.09+uRaw2.w*40.,th*22.);
  float blot=fbm(q), fine=noise(vec2(vL.x*.7,th*420.)), draw=noise(vec2(vL.x*.05,th*700.));
  vec3 raw=uRaw.rgb*(.72+.5*blot+.18*fine);
  raw=mix(raw, vec3(.30,.13,.055)*(.6+.8*fine), smoothstep(.62-.3*uRaw2.y,.8,blot+.12*fine)*min(1.,uRaw2.y*1.5));
  float rr=clamp(uRaw.a+.2*(blot-.45),.12,1.);
  if (uRaw2.x>.6) { raw*=.86+.2*draw; }
  // fresh metal: tool marks from the real feed plus fine micro lines
  float ra=at.g*16.;
  float pos=vFace!=0?length(vL.yz)*9.:vL.x*9.;
  float marks=noise(vec2(pos,2.3+th*1.5*(1.-uRaw2.z)))*.6+noise(vec2(pos*3.7,7.))*.4;
  float vis=clamp(1.-length(uEye.xyz-vW)/1800.,0.,1.);
  vec3 cutc=uCut.rgb*(1.-.13*marks*min(1.,ra*.25+.25));
  float cr=clamp(uCut.a+ra*.018+marks*.05*vis+aliasR,.05,.75);
  if (vFace==0) n=normalize(n+ez*(marks-.5)*.10*min(1.,ra*.3)*vis); else n=normalize(n+er*(marks-.5)*.09*vis);
  vec3 temper=mix(vec3(.93,.70,.34),vec3(.30,.36,.66),smoothstep(.35,.9,at.b*2.8)); cutc=mix(cutc,cutc*temper*1.2,min(1.,at.b*3.));
  vec3 base=mix(raw,cutc,cut); float rough=mix(rr,cr,cut), metal=mix(uRaw2.x,uCut.r>.9&&uCut.b>.85&&uRaw2.x<.01?0.:step(.02,uRaw2.x),cut);
  if (at.a>.02 && vFace==0) { // diamond knurl
    float a=ang*vP.z; vec2 k=vec2(vL.x+a*.577,vL.x-a*.577)*.95; vec2 f=fract(k)-.5;
    float d=min(abs(f.x),abs(f.y)); float amt=at.a*(1.-uRaw2.z*.7);
    n=normalize(n+(ez*(sign(f.x)*.5+sign(f.y)*.5)+et*(sign(f.x)-sign(f.y))*.45)*amt*.75);
    base*=mix(1.,.35+1.7*d,amt); rough=mix(rough,.34,amt);
  }
  vec3 wn=normalize(mat3(uModel)*n), wt=normalize(mat3(uModel)*et);
  float occl=vCh==1?mix(.25,.7,smoothstep(0.,14.,vP.z)):1.;
  o=vec4(shade(vW,wn,base,rough,metal,wt,.9*cut*(1.-at.a),occl),1.);
}`;

/** Chips: every instance is a helical ribbon. */
export const chipVS = HEAD + FRAME + `
layout(location=0) in vec4 aPos;   // xyz, helix radius
layout(location=1) in vec4 aRot;   // quaternion
layout(location=2) in vec4 aGeo;   // pitch, turns, width, thickness wobble
layout(location=3) in vec4 aCol;
out vec3 vW,vN,vT; out vec4 vC; out float vS;
vec3 rot(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){
  float s=float(gl_VertexID>>1)/47., e=(gl_VertexID&1)==1?.5:-.5;
  float a=s*aGeo.y*6.28318531, R=aPos.w*(1.+aGeo.w*sin(s*23.)*.3);
  vec3 c=vec3((s-.5)*aGeo.x*aGeo.y,R*cos(a),R*sin(a)), n=vec3(0.,cos(a),sin(a)), t=normalize(vec3(aGeo.x/6.283,-R*sin(a),R*cos(a)));
  c+=normalize(cross(n,t))*e*aGeo.z*smoothstep(0.,.06,s)*smoothstep(1.,.94,s);
  vW=rot(aRot,c)+aPos.xyz; vN=rot(aRot,n); vT=rot(aRot,t); vC=aCol; vS=e;
  gl_Position=uViewProj*vec4(vW,1.);
}`;
export const chipFS = HEAD + FRAME + LIGHT + `
in vec3 vW,vN,vT; in vec4 vC; in float vS; out vec4 o;
void main(){ vec3 n=normalize(vN); vec3 v=normalize(uEye.xyz-vW); if(dot(n,v)<0.) n=-n;
  float hot=max(0.,vC.a-1.); o=vec4(shade(vW,n,vC.rgb,.27,min(1.,vC.a),normalize(vT),.5,.8)+vec3(1.,.25,.03)*hot*2.5,1.); }`;

/** Soft round particles: coolant spray, dust, sparks, smoke. */
export const dotVS = HEAD + FRAME + `
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aCol; uniform vec2 uView;
out vec4 vC; out vec2 vQ;
void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vec4 p=uViewProj*vec4(aPos.xyz,1.);
  p.xy+=q*aPos.w*uView; vC=aCol; vQ=q; gl_Position=p; }`;
export const dotFS = HEAD + `in vec4 vC; in vec2 vQ; out vec4 o; void main(){ float a=vC.a*smoothstep(1.,.2,length(vQ)); o=vec4(vC.rgb*a,a); }`;

// --- image based lighting -------------------------------------------------
export const quadVS = HEAD + `out vec2 vQ; void main(){ vQ=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(vQ*2.-1.,0.,1.); }`;
export const envFS = HEAD + ENV_FN + `in vec2 vQ; out vec4 o; uniform mat3 uFace;
void main(){ o=vec4(studio(normalize(uFace*vec3(vQ*2.-1.,1.))),1.); }`;
export const prefilterFS = HEAD + `in vec2 vQ; out vec4 o; uniform mat3 uFace; uniform float uRough; uniform samplerCube uSrc;
float vdc(uint b){ b=(b<<16u)|(b>>16u); b=((b&0x55555555u)<<1u)|((b&0xAAAAAAAAu)>>1u); b=((b&0x33333333u)<<2u)|((b&0xCCCCCCCCu)>>2u); b=((b&0x0F0F0F0Fu)<<4u)|((b&0xF0F0F0F0u)>>4u); b=((b&0x00FF00FFu)<<8u)|((b&0xFF00FF00u)>>8u); return float(b)*2.3283064365386963e-10; }
void main(){ vec3 N=normalize(uFace*vec3(vQ*2.-1.,1.)); vec3 up=abs(N.y)<.99?vec3(0,1,0):vec3(1,0,0),T=normalize(cross(up,N)),B=cross(N,T);
  float a=uRough*uRough; vec3 s=vec3(0.); float w=0.; const uint C=48u;
  for(uint i=0u;i<C;i++){ float u=(float(i)+.5)/float(C),v=vdc(i),p=6.2831853*v,ct=sqrt((1.-u)/(1.+(a*a-1.)*u)),st=sqrt(1.-ct*ct);
    vec3 H=T*st*cos(p)+B*st*sin(p)+N*ct, L=2.*dot(N,H)*H-N; float nl=dot(N,L); if(nl>0.){ s+=min(textureLod(uSrc,L,1.+uRough*3.5).rgb,vec3(9.))*nl; w+=nl; } }
  o=vec4(s/max(w,.001),1.); }`;

// --- post -----------------------------------------------------------------
export const aoFS = HEAD + `in vec2 vQ; out vec4 o; uniform sampler2D uDepth; uniform vec4 uProj; // proj00, proj11, near, far
float lin(float d){ float z=d*2.-1.; return 2.*uProj.z*uProj.w/(uProj.w+uProj.z-z*(uProj.w-uProj.z)); }
vec3 pos(vec2 u){ float z=lin(texture(uDepth,u).r); return vec3((u*2.-1.)/uProj.xy*z,-z); }
void main(){ vec3 P=pos(vQ); if(-P.z>uProj.w*.8){ o=vec4(1.); return; }
  vec3 dx=dFdx(P),dy=dFdy(P); vec2 px=1./vec2(textureSize(uDepth,0));
  vec3 r=pos(vQ+vec2(px.x*2.,0.))-P,l=P-pos(vQ-vec2(px.x*2.,0.)),u=pos(vQ+vec2(0.,px.y*2.))-P,d=P-pos(vQ-vec2(0.,px.y*2.));
  dx=abs(r.z)<abs(l.z)?r:l; dy=abs(u.z)<abs(d.z)?u:d; vec3 N=normalize(cross(dx,dy));
  float rad=clamp(-P.z*.055,9.,95.), occ=0.; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  for(int i=0;i<12;i++){ float a=(float(i)+j)*2.39996, q=sqrt((float(i)+.5)/12.); vec2 o2=vec2(cos(a),sin(a))*q*rad/-P.z*uProj.xy*.5;
    vec3 S=pos(vQ+o2)-P; float L=length(S); occ+=max(0.,dot(N,S)/(L+.01)-.09)*smoothstep(rad*2.2,rad*.4,L); }
  o=vec4(clamp(1.-occ/12.*1.9,0.,1.),0.,0.,1.); }`;
export const postFS = HEAD + `in vec2 vQ; out vec4 o; uniform sampler2D uColor; uniform sampler2D uAO; uniform sampler2D uBloom; uniform vec4 uP; // exposure, ao, bloom, -
vec3 neutral(vec3 c){ float x=min(c.r,min(c.g,c.b)),of=x<.08?x-6.25*x*x:.04; c-=of; float p=max(c.r,max(c.g,c.b)); const float s=.76; if(p<s) return c;
  float d=1.-s,n=1.-d*d/(p+d-s); c*=n/p; float g=1.-1./(.15*(p-n)+1.); return mix(c,vec3(n),g); }
void main(){ vec3 c=texture(uColor,vQ).rgb; vec2 px=1./vec2(textureSize(uAO,0));
  float a=0.; for(int y=-1;y<=2;y++) for(int x=-1;x<=2;x++) a+=texture(uAO,vQ+(vec2(x,y)-.5)*px).r; a/=16.;
  c*=mix(1.,a,uP.y); c+=texture(uBloom,vQ).rgb*uP.z; c=neutral(c*uP.x); c=mix(c,c*c*(3.-2.*c),.22);
  vec2 q=vQ-.5; c*=1.-dot(q,q)*.16; c=pow(c,vec3(1./2.2)); c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)-.5)/255.; o=vec4(c,1.); }`;
export const blurFS = HEAD + `in vec2 vQ; out vec4 o; uniform sampler2D uSrc; uniform vec4 uD; // step, threshold
void main(){ vec3 c=vec3(0.); float w=0.; for(int i=-5;i<=5;i++){ float g=exp(-float(i*i)/12.); vec3 s=texture(uSrc,vQ+uD.xy*float(i)).rgb; if(uD.z>0.) s=max(vec3(0.),min(s,vec3(12.))-uD.z); c+=s*g; w+=g; } o=vec4(c/w,1.); }`;
