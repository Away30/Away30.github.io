// 两种前景层：站在星球地面上看到的城市（GROUND），和从太空看到的流浪地球（EARTH）。
// 画面本身是离线渲染好的图，这里负责会动的部分：光柱、飘雪、雾、视差、起飞时的位移与拖影。
const HEAD = /* glsl */ `#version 300 es
precision highp float;
out vec4 frag;
uniform vec2 uRes;
uniform float uTime, uPow, uAlpha;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
vec3 show(vec3 c){return pow(1.-exp(-c*1.35),vec3(.4545));}
`;

export const GROUND = HEAD + /* glsl */ `
uniform sampler2D uImg, uDep;
uniform vec4 uRect;            // 图在画布上的位置（像素，左上角为原点）
uniform vec2 uPar, uOff, uFocus;
uniform float uZoom, uBlurY, uBlurZ, uHz, uSnow, uMist;
uniform vec4 uBeam[8];
uniform int uBeams;
uniform vec3 uTint;

vec4 pick(vec2 s){
  float d=texture(uDep,clamp(s,0.,1.)).r;
  vec2 q=s-uPar*(d-.12)/uRect.zw;
  if(q.y<0.)return vec4(0);
  if(q.y>1.)return vec4(.02,.035,.047,1.);
  return texture(uImg,vec2(clamp(q.x,.001,.999),min(q.y,.999)));
}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  vec2 s=(px-uOff-uRect.xy)/uRect.zw;
  s=uFocus+(s-uFocus)/uZoom;
  vec4 fg=vec4(0);
  if(uBlurY>.001||uBlurZ>.001){ // 起飞、俯冲时的运动模糊
    float j=h2(gl_FragCoord.xy+fract(uTime)*31.);
    for(int i=0;i<10;i++){float k=(float(i)+j)/10.-.5;fg+=pick(s+vec2(0,k*uBlurY)+(s-uFocus)*k*uBlurZ);}
    fg*=.1;
  } else fg=pick(s);

  // 行星发动机光柱：白热的芯，蓝到紫的外缘，湍流顺着喷口向上流
  vec3 add=vec3(0);
  float asp=uRect.z/uRect.w;
  for(int i=0;i<8;i++){
    if(i>=uBeams)break;
    vec4 b=uBeam[i];
    float r=b.z*.8,up=(b.y-s.y)/max(b.y,.01),t=clamp(up,0.,1.4);
    float cut=smoothstep(r*13.,r*6.,abs(s.x-b.x));
    if(cut<=0.)continue;
    float fi=float(i),climb=s.y/r*.5+uTime*(1.6+fi*.13);
    float n=vn(vec2((s.x-b.x)/r*2.2+fi*7.,climb*.55))*.6+vn(vec2((s.x-b.x)/r*5.+fi*3.,climb*1.7))*.4;
    float w=r*(1.+.5*t)*(.90+.2*n),q=abs(s.x-b.x)/w;
    float on=1./(1.+exp(clamp((s.y-b.y)*uRect.w/3.,-40.,40.)));
    float near=.62+.45*min(1.,30./b.w);
    float core=exp(-pow(q/.30,2.))*(1.3-.6*min(t,1.));
    float knots=pow(.5+.5*cos(up*46.-uTime*2.),5.)*exp(-q*q*14.)*exp(-t*7.)*.8;
    float halo=exp(-pow(q/.85,2.))*.60*(1.-.4*min(t,1.))*(.70+.6*n);
    add+=((core+knots)*vec3(.82,.93,1.)+halo*mix(vec3(.16,.42,1.),vec3(.30,.24,.95),smoothstep(.3,1.1,q)))*on*near*cut;
    add+=cut*exp(-abs(s.x-b.x)/(r*2.2))*.12*vec3(.16,.42,1.)/(1.+exp(clamp((s.y-b.y-.05)*20.,-40.,40.)));
    vec2 g=vec2((s.x-b.x)*asp,(s.y-b.y)*1.5)/(r*asp*1.15); // 喷口的光晕
    add+=exp(-dot(g,g)*.5)*(vec3(.16,.42,1.)*.8+.35)*near;
  }
  add*=uPow;

  // 地平线上的低雾
  float drift=vn(vec2(s.x*7.+uTime*.03,s.y*18.))*.6+vn(vec2(s.x*19.-uTime*.05,s.y*40.))*.4;
  float mist=exp(-pow((s.y-uHz-.008)/.026,2.))*smoothstep(.25,.85,drift)*.55*uMist;
  float veil=(s.y<uHz+.02?exp(-(uHz-s.y)/.11):0.)*(.45+.4*drift)*uMist*(1.-fg.a);

  vec3 beam=show(add);
  float hide=fg.a*.93;
  vec3 col=fg.rgb+beam*(1.-hide);
  float a=fg.a+(1.-fg.a)*max(beam.r,max(beam.g,beam.b))*.55;
  col=mix(col,uTint*(.9+.6*length(add)*.2),mist);a=mix(a,1.,mist);
  col+=uTint*veil*.62;a+=(1.-a)*veil*.72;

  // 飘雪
  if(uSnow>.01){
    float sn=0.;
    for(int i=0;i<4;i++){
      float k=float(i);
      float cell=mix(26.,190.,k/3.)*uRes.y/1000.;
      vec2 u=(px-uOff*(.3+.3*k)-uPar*(.3+k*.5))/cell;u+=vec2(-uTime*(.32-.05*k)-.4*sin(uTime*.13+k),-uTime*(.30-.03*k));
      vec2 id=floor(u),f=fract(u)-.5;float h=h2(id+k*17.);
      vec2 o=(vec2(h2(id+3.3+k),h2(id+8.1+k))-.5)*.8;
      float rad=(k<2.5?1.1+k*.7:5.)*uRes.y/1000./cell;
      sn+=step(.62,h)*exp(-dot(f-o,f-o)/(rad*rad))*(k<2.5?.55-.09*k:.09);
    }
    sn*=uSnow;col+=vec3(.70,.82,.96)*sn;a=max(a,sn*.5);
  }
  frag=vec4(col,clamp(a,0.,1.))*uAlpha;
}`;

export const EARTH = HEAD + /* glsl */ `
uniform sampler2D uBody, uFire;
uniform vec2 uPos;             // 球心（像素，左上角为原点）
uniform float uR, uSweep;      // 半径（像素）；点火进度
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y),p=(px-uPos)/uR;
  vec2 b=p*.4970+.5;
  vec4 body=all(greaterThan(b,vec2(0)))&&all(lessThan(b,vec2(1)))?texture(uBody,b):vec4(0);
  vec3 fire=vec3(0);
  float flow=p.x*2.6-uTime*1.5;
  float n=vn(vec2(flow,p.y*17.))*.6+vn(vec2(flow*2.3,p.y*41.))*.4;
  vec2 f=vec2(.33,.5)+p*.245;
  f+=vec2(0,(n-.5)*.0042*smoothstep(.2,2.2,p.x));
  if(all(greaterThan(f,vec2(0)))&&all(lessThan(f,vec2(1)))){
    fire=pow(texture(uFire,f).rgb,vec3(2.2));
    float hot=smoothstep(.25,.9,fire.g);
    // 尾焰越往后越紫，并带着顺流而下的明暗
    fire*=mix(vec3(1),vec3(1.5,.78,1.08),smoothstep(.6,2.3,p.x)*(1.-hot));
    fire*=mix(1.,.55+.95*n,smoothstep(.05,1.2,p.x));
    // 点火：从一处烧向整个半球
    float d=length(p-vec2(.62,.42)),front=uSweep*3.4;
    float lit=smoothstep(front,front-.35,d),edge=exp(-pow((d-front+.18)/.13,2.))*step(uSweep,.985);
    float rimOnly=smoothstep(.0,.05,.09-abs(length(p)-1.05));
    fire*=mix(lit,1.,rimOnly*step(p.x,.1)*.9)*(1.+1.8*edge);
    fire*=1.55*uPow;
  }
  vec3 g=pow(fire,vec3(.4545));
  float a=body.a;
  frag=vec4(body.rgb*(1.-.25*max(g.r,g.g))+g*(1.-.35*body.a*(1.-g.b)),clamp(a+(1.-a)*g.b*.5,0.,1.))*uAlpha;
}`;

// 港口巨环：原站背景图里的那座环。用解析几何实时求交，所以可以真的飞进去、穿过去。
// 表面细节来自烘焙好的机械面板：R/G/B 分别是被前缘灯带、后缘灯带、环境光照亮的样子。
export const RING = HEAD + /* glsl */ `
uniform sampler2D uTile, uWin;
uniform mat3 uRot;
uniform float uDist;
uniform vec2 uShift;
const float F=1.3, R0=1.17, R1=1., R2=.87, Z1=-.20, Z2=-.52;
float best;vec3 hitUV;int id; // hitUV: 绕环圈数、沿深度 0-1、面板宽度
void cyl(vec3 o,vec3 d,float r,float za,float zb,bool inside,float rep,int k){
  float a=dot(d.xy,d.xy),b=dot(o.xy,d.xy),c=dot(o.xy,o.xy)-r*r,h=b*b-a*c;
  if(h<0.||a<1e-7)return;
  float t=(-b+(inside?1.:-1.)*sqrt(h))/a;
  if(t<1e-3||t>best)return;
  vec3 p=o+d*t;
  if(p.z>za||p.z<zb)return;
  best=t;id=k;hitUV=vec3(atan(p.y,p.x)/6.2831853*rep,(za-p.z)/(za-zb),za-zb);
}
void ann(vec3 o,vec3 d,float z,float ra,float rb,float rep,int k){
  float t=(z-o.z)/d.z;
  if(t<1e-3||t>best)return;
  vec3 p=o+d*t;float r=length(p.xy);
  if(r<ra||r>rb)return;
  best=t;id=k;hitUV=vec3(atan(p.y,p.x)/6.2831853*rep,(r-ra)/(rb-ra),rb-ra);
}
void main(){
  float unit=min(uRes.y,uRes.x*1.06),px=1./(unit*F);
  vec2 p=(gl_FragCoord.xy-.5*uRes)/unit-uShift;
  vec3 o=uRot*vec3(0,0,uDist),d=uRot*normalize(vec3(p,-F));
  best=1e5;id=-1;
  cyl(o,d,R1,0.,Z1,true,8.,0);
  ann(o,d,Z1,R2,R1,12.,1);
  cyl(o,d,R2,Z1,Z2,true,4.,2);
  ann(o,d,0.,R1,R0,11.,3);
  cyl(o,d,R0,0.,Z2,false,4.,4);
  ann(o,d,Z2,R2,R0,6.,5);
  vec3 fire=vec3(1.,.20,.025),gold=vec3(1.,.56,.13);
  vec3 col=vec3(0);float a=0.;
  if(id>=0){
    vec3 q=o+d*best;
    vec2 dir=normalize(q.xy);
    float hot=smoothstep(-.35,1.,dot(dir,normalize(vec2(.62,-.78))));  // 右下最亮，和原图一样
    vec3 lamp=mix(fire,gold,hot*hot);
    float graze=abs(dot(d,id==1||id==3||id==5?vec3(0,0,1):vec3(dir,0.)));
    float lod=log2(best*px*670./hitUV.z)-.55*log2(max(graze,.06))-.8;
    vec2 uv=vec2(hitUV.x+uTime*.0012*(id==4?0.:1.),clamp(hitUV.y,.004,.996));
    vec3 t=textureLod(uTile,uv,lod).rgb;t*=t;
    float w=textureLod(uWin,uv,lod).r;
    float n0=0.,n1=0.,e=0.,amb=.05,line=0.,v=hitUV.y,L=hitUV.z;
    if(id==0){n0=exp(-v*L/.030)*1.5;n1=exp(-(1.-v)*L/.026)*.8;line=smoothstep(.06,.05,v);amb=.16;}
    if(id==1){n0=exp(-(1.-v)*L/.03)*.2;n1=exp(-v*L/.025)*1.0;line=smoothstep(.07,.05,v);amb=.12;}
    if(id==2){n0=exp(-v*L/.10)*1.2*hot;n1=.10+.5*hot*hot;amb=.05+2.3*hot*hot*hot;line=smoothstep(.03,.022,v);}
    if(id==3){n0=exp(-(1.-v)*L/.022)*1.3;n1=exp(-v*L/.030)*1.2;line=smoothstep(.93,.95,v);amb=.13;}
    if(id==4){n0=exp(-v*L/.03)*1.1;n1=0.;line=smoothstep(.012,.009,v);amb=.10;}
    if(id==5){amb=.05;}
    float seg=step(.03,abs(fract(hitUV.x*6.)-.5));                      // 灯带一节一节的
    col+=(t.r*n0+t.g*n1)*lamp*(.35+1.2*hot)*5.5;
    col+=t.b*(id==2?mix(vec3(1.,.40,.09),gold,hot):vec3(.13,.36,.42))*amb*1.6;
    col+=w*w*mix(vec3(.45,.85,1.),vec3(1.,.72,.40),step(.55,fract(floor(uv.x*9.)*.37+v*3.)))*1.5*(id==2?.5:1.);
    col=mix(col,lamp*(id==2?1.6:2.6)*(.55+1.1*hot),line*seg);
    float haze=1.-exp(-max(best-1.2,0.)*.10);
    col=mix(col,vec3(.010,.026,.032),haze*.7);
    a=1.;
  }
  // 灯带的光晕
  float tz=-o.z/d.z;
  if(tz>0.&&tz<best+.2){
    vec3 q=o+d*tz;float r=length(q.xy),hot=smoothstep(-.35,1.,dot(q.xy/max(r,1e-3),normalize(vec2(.62,-.78))));
    float g=exp(-abs(r-R1)/.022)*.20+exp(-abs(r-R1)/.10)*.05;
    col+=mix(fire,gold,hot*hot)*g*(.35+hot)*step(.2,tz);
    a=max(a,min(1.,g*.5));
  }
  frag=vec4(show(col)*(id>=0?1.:1.),a)*uAlpha;
}`;
