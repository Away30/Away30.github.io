// 天空：星空、跃迁时的星光拉丝、行星（真实贴图，没加载完时用程序纹理顶上）、大气、行星环与互相投下的影子。
export const SKY = /* glsl */ `#version 300 es
precision highp float;
out vec4 frag;
uniform vec2 uRes;
uniform float uTime, uKind, uRadius, uPhase, uAlpha;
uniform vec2 uCenter, uLook, uVan;
uniform float uTexOn, uSpin, uWarp, uWarpT;
uniform sampler2D uTex;

float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float hash2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec3 x){
  vec3 i=floor(x),f=fract(x);f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.03+vec3(7.1,3.7,5.3);a*=.5;}return s;}
mat3 rotY(float a){float c=cos(a),s=sin(a);return mat3(c,0,-s,0,1,0,s,0,c);}

// ---- 星空 ----
vec3 stars(vec2 p){
  vec3 col=vec3(0);
  for(int l=0;l<3;l++){
    float s=l==0?34.:l==1?17.:8.;
    vec2 q=p*s+float(l)*19.7,id=floor(q),f=fract(q)-.5;
    float h=hash2(id);
    float clump=.5+.5*noise(vec3(id*.23,float(l)*5.));
    if(h*clump>(l==0?.34:l==1?.44:.62)){
      vec2 o=(vec2(hash2(id+3.1),hash2(id+7.7))-.5)*.86;
      float mag=pow(hash2(id+1.7),l==2?7.:14.);
      float px=s/min(uRes.x,uRes.y);
      float d=length(f-o)/px;
      float b=(.012+.05*hash2(id+9.3)+mag)*exp(-d*d*(1.1-.75*mag));
      float t=hash2(id+5.5);
      col+=b*mix(vec3(1.,.80,.62),vec3(.68,.82,1.),t);
    }
  }
  return col;
}
vec3 sky(vec2 p){
  vec2 q=mat2(.82,-.57,.57,.82)*p;
  float band=exp(-pow((q.y+.10)*2.0,2.));
  float dust=fbm(vec3(q*2.2,1.7)),lane=fbm(vec3(q*vec2(3.2,7.),9.));
  vec3 c=vec3(.0011,.0015,.0024);
  c+=band*dust*dust*dust*vec3(.050,.046,.050)*smoothstep(.70,.36,lane);
  // 原站背景的青黑色雾
  float mistA=fbm(vec3(q*.9+3.,4.2));
  c+=vec3(.0030,.0110,.0130)*smoothstep(.34,.74,mistA)+vec3(.0030,.0013,.0006)*smoothstep(.58,.84,fbm(vec3(q*1.4-5.,7.)));
  return c+stars(p+uTime*vec2(.0005,.0002));
}

// ---- 跃迁：星光从灭点向外拉成线 ----
vec3 streaks(vec2 p){
  float a=atan(p.y,p.x)/6.2831853,r=length(p)+1e-4,px=1./min(uRes.x,uRes.y);
  vec3 c=vec3(0);
  for(int i=0;i<4;i++){
    float n=70.+float(i)*53.,x=a*n+float(i)*.37,id=mod(floor(x),n),h=hash2(vec2(id,float(i)*7.+3.)),h2=hash2(vec2(id+9.,float(i)*3.));
    float z=1.-fract(h*17.+uWarpT*(.5+.7*h2));
    float R=(.03+.16*h2)/(z+.02),len=R*(.04+.62*uWarp)*(.4+.6*h);
    float w=abs(fract(x)-.5)/n*6.2831853*r/(px*(.7+R*1.1));
    float b=smoothstep(R-len,R,r)*smoothstep(R+px*2.,R,r)*exp(-w*w)*smoothstep(1.,.75,z);
    c+=b*mix(vec3(.55,.75,1.),vec3(1.,.93,.85),h2*h2)*(.4+.9*h);
  }
  return c;
}
vec2 lonlat(vec3 m,float spin){return vec2(atan(m.x,m.z)/6.2831853+spin,.5-asin(clamp(m.y,-1.,1.))/3.14159265);}
vec3 mapTex(vec2 uv){ // 取连续的那一侧求导，避开经度接缝
  float a=fract(uv.x),b=fract(uv.x+.5)-.5;
  uv.x=fwidth(a)<fwidth(b)+.0005?a:b;
  return pow(texture(uTex,uv).rgb,vec3(2.2));
}

// ---- 各行星表面，n 为自转坐标系下的单位向量 ----
vec3 surface(vec3 n,float k,out float gloss){
  gloss=0.;
  float lat=n.y;
  if(k<.5){ // 地球
    float h=fbm(n*2.1+vec3(1.3,.2,4.))+.45*fbm(n*6.);
    float land=smoothstep(.735,.765,h);
    vec3 sea=mix(vec3(.010,.045,.13),vec3(.02,.12,.22),smoothstep(.6,.75,h));
    vec3 soil=mix(vec3(.07,.13,.05),vec3(.33,.25,.14),smoothstep(.3,.75,fbm(n*4.+9.)));
    vec3 c=mix(sea,soil,land);
    c=mix(c,vec3(.85),smoothstep(.80,.90,abs(lat)+.10*fbm(n*7.)));
    vec3 w=n*3.+1.7*vec3(fbm(n*2.4+3.),fbm(n*2.4+8.),fbm(n*2.4+5.));
    float cl=smoothstep(.50,.78,fbm(w*vec3(1.,1.9,1.)));
    gloss=(1.-land)*(1.-cl);
    return mix(c,vec3(.92),cl*.92);
  }
  if(k<1.5){ // 火星
    float h=fbm(n*2.6+2.),d=fbm(n*9.);
    vec3 c=mix(vec3(.20,.085,.05),vec3(.62,.31,.17),smoothstep(.32,.66,h+.18*(d-.5)));
    c*=.82+.36*d;
    return mix(c,vec3(.93,.90,.87),smoothstep(.935,.96,abs(lat)+.07*(d-.45)));
  }
  if(k<2.5){ // 木星
    vec2 sp=vec2(atan(n.z,n.x)-.6,(lat+.37)*3.2);
    float spot=exp(-dot(sp*vec2(2.4,2.3),sp*vec2(2.4,2.3))*2.2);
    float t=fbm(vec3(n.x,lat*3.,n.z)*3.2);
    float y=lat+(.055*(t-.5)+.018*(fbm(n*vec3(9.,22.,9.))-.5))*(1.+spot*1.5);
    float b=noise(vec3(4.,y*8.5+20.,1.))*.65+noise(vec3(9.,y*21.+7.,1.))*.35;
    float fine=fbm(vec3(n.x*2.6,y*34.,n.z*2.6));
    float eddy=fbm(vec3(n.x*7.,y*26.,n.z*7.)+2.*t);
    vec3 c=mix(vec3(.20,.085,.040),vec3(.60,.50,.38),smoothstep(.30,.64,b*.74+fine*.20+eddy*.08));
    c=mix(c,vec3(.44,.26,.14),.5*smoothstep(.56,.76,eddy));
    c=mix(c,vec3(.30,.26,.24),smoothstep(.55,.95,abs(lat)));
    return mix(c,vec3(.44,.115,.05),spot*.9);
  }
  if(k<3.5){ // 土星
    float y=lat+.012*(fbm(n*5.)-.5);
    float b=.5+.5*sin(y*17.+1.2*sin(y*7.));
    float f=fbm(vec3(1.,y*26.,2.));
    vec3 c=mix(vec3(.42,.30,.16),vec3(.68,.57,.37),b*.55+f*.45);
    return mix(c,vec3(.38,.36,.28),smoothstep(.70,1.,lat)*.6);
  }
  if(k<4.5){ // 天王星
    float y=lat+.02*(fbm(n*2.)-.5);
    vec3 c=mix(vec3(.17,.45,.53),vec3(.36,.66,.69),smoothstep(-.6,.95,y));
    c+=.030*sin(y*13.)+.022*(fbm(vec3(n.x*1.2,y*15.,n.z*1.2))-.5);
    float puff=smoothstep(.70,.86,fbm(vec3(n.x*3.,y*13.,n.z*3.)+4.));
    return mix(c,vec3(.70,.88,.90),puff*.30);
  }
  if(k<5.5){ // 海王星
    float y=lat+.03*(fbm(n*3.)-.5);
    vec3 c=mix(vec3(.055,.14,.44),vec3(.15,.33,.72),.5+.5*sin(y*7.+1.));
    c+=.05*(fbm(vec3(n.x*2.,y*18.,n.z*2.))-.5);
    vec2 sp=vec2(atan(n.z,n.x)-1.1,(lat+.32)*3.);
    c*=1.-.55*exp(-dot(sp,sp)*7.);
    float ci=smoothstep(.62,.80,fbm(vec3(n.x*2.4,y*24.,n.z*2.4)+2.));
    return mix(c,vec3(.84,.90,.97),ci*.62);
  }
  if(k>6.5){float g=fbm(n*4.+2.);return mix(vec3(.16),vec3(.46,.45,.43),g);} // 月球
  // 冥王星：那颗心是真的，叫汤博区
  float h=fbm(n*3.1+5.),d=fbm(n*11.);
  vec3 c=mix(vec3(.17,.10,.07),vec3(.60,.48,.38),smoothstep(.30,.62,h+.25*(d-.5)+.22*lat));
  vec3 a=normalize(vec3(.12,-.06,1.));
  vec3 e1=normalize(cross(vec3(0,1,0),a)),e2=cross(a,e1);
  vec2 q=vec2(dot(n,e1),dot(n,e2))*1.75+.30*(vec2(fbm(n*4.5),fbm(n*4.5+4.))-.5);
  q.x=abs(q.x);q.y+=.42;
  float hd=q.y+q.x>1.?length(q-vec2(.25,.75))-.3535
          :min(length(q-vec2(0.,1.)),length(q-.5*max(q.x+q.y,0.)))*sign(q.x-q.y);
  float lobe=mix(.62,.92,smoothstep(.12,-.12,dot(n,e1)));
  c=mix(c,vec3(.80,.72,.62)*(.72+.5*d),step(0.,n.z)*lobe*smoothstep(.07,-.10,hd));
  return c;
}

float band(float r,float a,float b,float e){return smoothstep(a-e,a+e,r)*smoothstep(b+e,b-e,r);}
// ---- 行星环：返回亮度与不透明度 ----
vec4 rings(float r,float k){
  if(k>2.5&&k<3.5){
    float n=noise(vec3(r*62.,0.,0.))*.5+noise(vec3(r*190.,3.,0.))*.35+.25;
    float a=band(r,1.24,1.53,.01)*.22+band(r,1.53,1.95,.006)*(.62+.38*n)+band(r,2.03,2.27,.005)*.62;
    a*=1.-.8*band(r,2.206,2.216,.002);
    return vec4(mix(vec3(.62,.52,.38),vec3(.93,.84,.66),n)*(.55+.55*n),a);
  }
  if(k>3.5&&k<4.5){
    float e=.0022/max(uRadius,.1);
    float a=.30*band(r,1.640,1.644,e)+.30*band(r,1.665,1.669,e)+.42*band(r,1.748,1.754,e)+.42*band(r,1.786,1.792,e)
           +.30*band(r,1.834,1.838,e)+.40*band(r,1.862,1.867,e)+.42*band(r,1.888,1.894,e)+.95*band(r,1.990,2.012,e);
    a+=.014*band(r,1.60,2.02,.03);
    return vec4(vec3(.80,.86,.88),a);
  }
  return vec4(0);
}

void main(){
  vec2 at=gl_FragCoord.xy;
  float unit=min(uRes.y,uRes.x*1.06);
  vec2 p=(at-.5*uRes)/unit;
  vec2 ctr=vec2(uCenter.x-.5,.5-uCenter.y)*uRes/unit+uLook*.012;
  vec3 col=sky(p*1.05+uLook*.004)*(1.-.9*uWarp);
  if(uWarp>.002)col+=streaks((at-vec2(uVan.x,1.-uVan.y)*uRes)/unit)*uWarp*1.5;
  vec2 q=(p-ctr)/uRadius;
  float k=uKind,r2=dot(q,q);
  vec3 L=normalize(vec3(-sin(uPhase)*.93,sin(uPhase)*.36,cos(uPhase)));
  vec3 N=k>2.5&&k<3.5?normalize(vec3(.20,.88,.36)):k>3.5&&k<4.5?normalize(vec3(.88,.27,.40)):vec3(0,1,0);
  // 自转轴
  vec3 ax=k<.5?normalize(vec3(.36,.92,.12)):k<1.5?normalize(vec3(-.38,.90,.20)):k<2.5?normalize(vec3(.05,1.,.04))
         :k<4.5?N:k<5.5?normalize(vec3(.42,.88,-.20)):normalize(vec3(.10,.99,.05));
  bool hasRing=k>2.5&&k<4.5;

  float aa=1.5/(unit*uRadius);
  float cover=smoothstep(1.+aa,1.-aa,sqrt(r2));
  vec3 planet=vec3(0);
  float z=0.;
  if(r2<1.02){
    z=sqrt(max(0.,1.-r2));
    vec3 n=normalize(vec3(q,z));
    vec3 ex=normalize(cross(ax,vec3(0,0,1))),ez=cross(ex,ax);
    vec3 m=vec3(dot(n,ex),dot(n,ax),dot(n,ez));
    float gloss;
    vec3 alb;
    if(uTexOn>.5){
      gloss=0.;
      alb=mapTex(lonlat(m,uSpin+uTime*.0011));
      if(k>1.5&&k<2.5)alb*=vec3(1.02,.94,.86);
      if(k>5.5)alb*=k>6.5?1.25:.95; else if(k>4.5)alb*=vec3(1.2,1.25,1.3); else if(k<1.5)alb*=vec3(.95,1.05,1.1);
    } else alb=surface(rotY(k>5.5?-.25+.12*sin(uTime*.02):uTime*(k<1.5?.010:.016)+k*1.3)*m,k,gloss);
    float nl=dot(n,L);
    float lit=smoothstep(-.07,.95,nl)*1.18*pow(max(0.,nl)*.9+.1,.35);
    if(hasRing){ // 环在星球上的影子
      float t=-dot(n,N)/dot(L,N);
      if(t>0.){vec4 rg=rings(length(n+L*t),k);lit*=1.-(k<3.5?.78:.22)*rg.a;}
    }
    planet=alb*lit;
    vec3 hv=normalize(L+vec3(0,0,1));
    planet+=gloss*pow(max(0.,dot(n,hv)),70.)*.55*vec3(1.,.93,.80);
    float rim=pow(1.-z,3.);
    vec3 air=k<.5?vec3(.30,.58,1.):k<1.5?vec3(.75,.45,.30):k<2.5?vec3(.7,.6,.5):k<3.5?vec3(.8,.7,.5):k<4.5?vec3(.62,.93,.96):k<5.5?vec3(.35,.55,1.):vec3(.45,.6,.8);
    planet+=air*rim*smoothstep(-.25,.6,nl)*(k<.5?.75:k>6.5?0.:k>5.5?.12:.32);
  }
  col=mix(col,planet,cover*uAlpha);
  // 大气辉光，只在向光的一侧
  float d=sqrt(r2)-1.;
  if(d>0.&&d<.5){
    vec3 g=k<.5?vec3(.22,.48,1.):k<1.5?vec3(.5,.3,.2):k<3.5?vec3(.45,.36,.22):k<4.5?vec3(.35,.75,.80):k<5.5?vec3(.18,.36,.95):k<6.5?vec3(.25,.38,.6):vec3(0);
    float side=smoothstep(-.35,.8,dot(normalize(q),normalize(L.xy))*sin(uPhase)+.25*cos(uPhase));
    float back=smoothstep(1.4,2.6,uPhase);
    col+=g*side*(exp(-d*(k<.5?34.:95.))*(k<.5?.34:.16)+(.05+.5*back)*exp(-d*60.)*.5+.010*exp(-d*7.))*uAlpha;
  }
  if(hasRing){
    float zr=-(N.x*q.x+N.y*q.y)/N.z;
    vec3 P=vec3(q,zr);
    float rr=length(P);
    if(rr<2.4&&(r2>1.||zr>z)){
      vec4 rg=rings(rr,k);
      float b=dot(P,L);
      float sh=b<0.?smoothstep(.97,1.03,length(P-L*b)):1.; // 星球投在环上的影子
      float fwd=mix(1.,1.7,smoothstep(1.6,2.7,uPhase));
      col=mix(col,rg.rgb*sh*fwd*(k<3.5?.92:.80),rg.a*uAlpha*(.25+.75*sh));
    }
  }
  col=1.-exp(-col*1.55);
  col=pow(col,vec3(.4545*1.06));
  col+=(hash2(at+fract(uTime)*61.)-.5)/90.; // 胶片颗粒，顺便消除色带
  frag=vec4(col,1.);
}`;
