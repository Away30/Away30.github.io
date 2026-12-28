/*
 * 用显卡画星球和巨环。由 js/voyage.js 按需加载；没有显卡加速时 create() 返回 null，由 voyage.js 退回后台线程那一套（js/globe.js）。
 *
 * 星球：每个像素射一条光线，和带起伏的球面求交，再算阳光、影子、大气。停靠、飞行、文章页是同一颗星球、同一个镜头，
 *   只是远近不同，所以放多近都是按屏幕的像素重新画的，不是放大图片。
 *   - 气体行星：云沿着风的方向一直在流（两份错开的位移来回淡化），风暴在转，夜面有闪电；
 *   - 岩石和城市：高低起伏有自己的影子，灯在明灭，沿着街道有光点在跑；
 *   - 近看时再叠一层现算的细节，贴面的格子不会露出来。
 * 巨环：真的立体模型，一段 15 度里几千个方块，重复 24 段。
 * 贴面在 img/voyage/，由 scripts/voyage/gl/ 和 scripts/voyage/live/ 生成。
 */
(function (window) {
  'use strict';
  var FACE_VS = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}';
  // 贴面的展开方式（scripts/voyage/live/bake.osl）→ 显卡的立方体贴图
  var MERGE_FS = '#version 300 es\nprecision highp float;uniform sampler2D a,b;uniform vec4 ra,rb,rc,rd,re;uniform ivec2 f;uniform float n;layout(location=0) out vec4 o;\n' +
    'vec2 at(vec4 r,float pf,vec2 w,vec2 size){vec2 c=vec2(mod(pf,r.w),floor(pf/r.w));float g=r.z/64.;return (r.xy+c*(r.z+2.*g)+g+((w*(1.-4./(n))+1.)*.5)*r.z)/size;}\n' +
    'void main(){vec2 t=gl_FragCoord.xy/float(f.y)*2.-1.,w;int i=f.x;if(i==0)w=vec2(-t.y,-t.x);else if(i==1)w=vec2(-t.y,t.x);else if(i==2)w=t;else if(i==3)w=vec2(t.x,-t.y);else if(i==4)w=vec2(t.x,-t.y);else w=vec2(-t.x,-t.y);\n' +
    'float pf=float(i);\n#ifdef COLOR\n o=vec4(texture(a,at(ra,pf,w,vec2(textureSize(a,0)))).rgb,rb.z>0.?texture(b,at(rb,pf,w,vec2(textureSize(b,0)))).r:re.x>0.?texture(b,at(ra,pf,w,vec2(textureSize(b,0)))).b:0.);\n#endif\n' +
    '#ifdef GEO\n vec2 zb=vec2(textureSize(b,0));float na=(texture(b,at(ra,pf,w,zb)).r*255.-128.)/127.,nb=(texture(b,at(rb,pf,w,zb)).r*255.-128.)/127.,h=texture(b,at(rc,pf,w,zb)).r;if(re.x>0.){vec3 q=texture(a,at(ra,pf,w,vec2(textureSize(a,0)))).rgb;na=(q.r*255.-128.)/127.;nb=(q.g*255.-128.)/127.;}\n' +
    ' vec2 l=sign(w)*(1.2732395-sqrt(max(vec2(1.6211389)-1.092958*abs(w),0.)))/.546479;vec3 d;float s=1.-2.*mod(pf,2.);if(i<2)d=vec3(s,l);else if(i<4)d=vec3(l.x,s,l.y);else d=vec3(l,s);d=normalize(d);\n' +
    ' vec3 m;float q;if(i<2){m.y=d.y+na;m.z=d.z+nb;q=1.-m.y*m.y-m.z*m.z;m.x=s*sqrt(max(q,0.));}else if(i<4){m.x=d.x+na;m.z=d.z+nb;q=1.-m.x*m.x-m.z*m.z;m.y=s*sqrt(max(q,0.));}else{m.x=d.x+na;m.y=d.y+nb;q=1.-m.x*m.x-m.y*m.y;m.z=s*sqrt(max(q,0.));}\n' +
    ' o=vec4((normalize(m)-d)*.5+.5,h);\n#endif\n#ifdef HUE\n o=vec4(texture(b,at(rd,pf,w,vec2(textureSize(b,0)))).r);\n#endif\n}';
  // 可以无缝重复的三维噪声：r = 数值，gba = 三个方向的坡度
  var NOISE_FS = '#version 300 es\nprecision highp float;uniform float z;out vec4 o;\n' +
    'vec3 gr(ivec3 p){p=p&15;uint h=uint(p.x)*374761393u+uint(p.y)*668265263u+uint(p.z)*2246822519u;h=(h^(h>>13))*1274126177u;h^=h>>16;h*=2654435761u;h^=h>>15;float a=float(h&1023u)/1023.*6.2831853,c=float((h>>10)&1023u)/511.5-1.;return vec3(cos(a)*sqrt(1.-c*c),sin(a)*sqrt(1.-c*c),c);}\n' +
    'void main(){vec3 p=vec3(gl_FragCoord.xy,z+.5)/64.*16.;ivec3 i=ivec3(floor(p));vec3 f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.);float v[8];vec3 g[8];for(int k=0;k<8;k++){ivec3 c=ivec3(k&1,(k>>1)&1,k>>2);g[k]=gr(i+c);v[k]=dot(g[k],f-vec3(c));}\n' +
    'float a0=mix(v[0],v[1],u.x),a1=mix(v[2],v[3],u.x),a2=mix(v[4],v[5],u.x),a3=mix(v[6],v[7],u.x),b0=mix(a0,a1,u.y),b1=mix(a2,a3,u.y);\n' +
    'vec3 q=mix(mix(mix(g[0],g[1],u.x),mix(g[2],g[3],u.x),u.y),mix(mix(g[4],g[5],u.x),mix(g[6],g[7],u.x),u.y),u.z)+du*vec3(mix(mix(v[1]-v[0],v[3]-v[2],u.y),mix(v[5]-v[4],v[7]-v[6],u.y),u.z),mix(a1-a0,a3-a2,u.z),b1-b0);o=vec4(mix(b0,b1,u.z)*.5+.5,q*.25+.5);}';

  var GLOBE_FS = [
    'precision highp float;precision highp samplerCube;precision highp sampler3D;',
    'uniform mat3 uM;uniform vec3 uEye,uA,uB,uC,uSun,uSunC,uFill,uFillC,uAmb,uBeta,uHaze;uniform vec2 uP,uH;uniform float uO,uT,uPx,uAtm,uEmi,uFar,uLand,uRelief,uFlow,uCloud,uSeed,uLod;uniform vec4 uRing;uniform vec3 uRingN,uDusk,uHoopX,uHoopY;uniform float uHoop;uniform sampler2D tH;\n#ifdef SONG\nuniform vec3 uGl[7],uTint;uniform float uNight;\n#endif\n',
    'uniform samplerCube tC,tG,tU,tF,tK;uniform sampler3D tN;uniform sampler2D tR,tL;layout(location=0) out vec4 o;layout(location=1) out vec4 oh;',
    'vec3 cu(vec3 d){vec3 a=abs(d);d/=max(a.x,max(a.y,a.z));return d*(1.2732395-.2732395*abs(d));}',
    'float h1(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}',
    'float ns(vec3 p){return textureLod(tN,p/16.,0.).r*2.-1.;}',
    'vec4 ng(vec3 p){vec4 v=textureLod(tN,p/16.,0.);return vec4(v.r*2.-1.,(v.gba-.5)*4.);}',
    // 大气：沿视线走几步，累计被阳光照亮的气体
    'float chap(float x,float mu){float c=sqrt(1.5707963*x);return mu>=0.?c/((c-1.)*mu+1.):min(2.*c*exp(min(x-x*sqrt(max(1.-mu*mu,0.)),30.))-c/((c-1.)*-mu+1.),1e5);}',
    'vec3 air(vec3 ro,vec3 rd,float ta,float tb,out vec3 T,float jit){const int N=9;float H=uAtm,dt=(tb-ta)/float(N);vec3 L=vec3(0),od=vec3(0);float m=dot(rd,uSun),ph=.75*(1.+m*m),mie=.12/pow(max(1.36-1.2*m,.02),1.5);',
    ' for(int i=0;i<N;i++){vec3 p=ro+rd*(ta+(float(i)+.5+(jit-.5)*.35)*dt);float r=length(p),d=exp(-max(r-1.,0.)/H)*dt/H;float mu=dot(p,uSun)/r;vec3 ts=uBeta*exp(-max(r-1.,0.)/H)*chap(1./H,mu)*.55;vec3 st=uBeta*d;L+=(d*uBeta*ph+d*uHaze*mie)*exp(-od-st*.5-ts);od+=st+uHaze*d*.35;}',
    ' T=exp(-od);return L*uSunC*.34;}',
    'vec3 hue(float k){vec3 a,b;float t=k*6.99;',
    '#ifdef SONG\n k=clamp(k,0.,.999)*6.;int gi=int(k);return mix(uGl[gi],uGl[gi+1],fract(k));\n#else',
    '#ifdef CYAN',
    ' vec3 c0=vec3(.03,.68,1),c1=vec3(.06,.80,1),c2=vec3(.45,.92,1);',
    '#else',
    ' vec3 c0=vec3(.08,.34,1),c1=vec3(.28,.68,1),c2=vec3(.62,.88,1);',
    '#endif',
    ' vec3 c3=vec3(1,.92,.80),c4=vec3(1,.46,.12),c5=vec3(1,.30,.05),c6=vec3(1,.05,.03);if(k<.22)return mix(c0,c1,k/.22);if(k<.42)return mix(c1,c2,(k-.22)/.20);if(k<.55)return mix(c2,c3,(k-.42)/.13);if(k<.70)return mix(c3,c4,(k-.55)/.15);if(k<.85)return mix(c4,c5,(k-.70)/.15);return mix(c5,c6,(k-.85)/.15);\n#endif\n}',
    // 风吹着云走：同一处取两份错开半个周期的位移，来回淡化
    'vec3 pa,pb;float pw;void blow(vec3 p){vec3 v=texture(tF,cu(p)).xyz*2.-1.;v-=p*dot(v,p);float c=uT/7.+.8*ns(p*5.+uSeed),f0=fract(c),f1=fract(c+.5);pa=normalize(p-v*uFlow*(f0-.5));pb=normalize(p-v*uFlow*(f1-.5));pw=abs(2.*f0-1.);}',
    'float shadeRing(vec3 p){float e=dot(uSun,uRingN);if(uHoop>0.||uRing.y<=0.||abs(e)<1e-4)return 1.;float t=-dot(p,uRingN)/e;if(t<0.)return 1.;float r=(length(p+uSun*t)-uRing.x)/(uRing.y-uRing.x);if(r<=0.||r>=1.)return 1.;return 1.-.92*textureLod(tR,vec2(r,.5),0.).r;}',
    // 从低空抬头看到的星环：和环面求交，取俯视的贴图
    'vec4 arc(vec3 ro,vec3 rd,out float t){float e=dot(rd,uRingN);t=-dot(ro,uRingN)/e;if(uHoop<=0.||t<=0.||abs(e)<1e-4)return vec4(0);vec3 q=ro+rd*t;vec2 w=vec2(dot(q,uHoopX),dot(q,uHoopY)),z=max(abs(dFdx(w)),abs(dFdy(w)));if(max(abs(w.x),abs(w.y))>.5)return vec4(0);float r=length(q),l=log2(max(max(z.x,z.y)*float(textureSize(tH,0).x),1.))*.75;float f=smoothstep(.02,.002,max(z.x,z.y)),in1=1.-smoothstep(1.60,1.68,r);vec4 c=textureLod(tH,.5+vec2(w.x,-w.y),l);if(in1>0.){vec4 s=vec4(0);for(int i=0;i<9;i++){float k=(float(i)-4.)*.014,cs=cos(k),sn=sin(k);vec4 v=textureLod(tH,.5+vec2(w.x*cs-w.y*sn,-w.x*sn-w.y*cs),max(l,1.));s+=vec4(v.rgb*v.a,v.a);}s=vec4(s.rgb/max(s.a,.01),s.a/9.*smoothstep(1.195,1.26,r));c=mix(c,s,in1);}c.rgb*=1.+f*in1*(.20*ns(vec3(r*150.,5.,1.))+.16*ns(vec3(r*420.,2.,8.))+.10*ns(vec3(r*1100.,4.,4.)));c.a=clamp(c.a*(1.+f*(.35*ns(vec3(r*95.,3.,7.))+.25*ns(vec3(r*260.,9.,2.)))),0.,1.);c.rgb=pow(c.rgb,vec3(2.2))*1.7;float s=dot(q,uSun);if(s<0.)c.rgb*=mix(.03,1.,smoothstep(.97,1.03,length(q-uSun*s)));c.a*=uHoop;return c;}',
    'vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}',
    // 小环形坑：贴面里放不下的那些，按格子撒
    'vec3 pits(vec3 d,float fr){vec3 q=d*fr,i=floor(q-.5),g=vec3(0);for(int k=0;k<8;k++){vec3 c=i+vec3(k&1,(k>>1)&1,k>>2),h=h3(c);if(h.y<.45)continue;vec3 v=q-(c+.5+(h-.5)*.45);float R=.13+.30*h.z*h.z,r=length(v)/R;if(r<1.7)g+=v/(R*max(r,.05))*(r<1.?1.5*r*r*smoothstep(1.02,.86,r):-.55*smoothstep(1.7,1.05,r)*smoothstep(.98,1.08,r));}return g;}',
    '#if defined(WAVE)||defined(SEA)||defined(SAND)\n#define TOWN\n#endif',
    'float hgt(vec3 p,float l){return uH.x+(uH.y-uH.x)*textureLod(tG,cu(uM*p),l).a;}',
    // 地块：把城区切成大小不一的方格，每格一个高度，楼才有直墙和平顶。ft：一个像素在地面上有多大，远处格子大一些
    '#ifdef TOWN',
    'vec3 lot(vec3 k,float ft,out vec2 f,out vec2 F,out float id){vec3 a=abs(k);bool X=a.x>=a.y&&a.x>=a.z,Y=!X&&a.y>=a.z;vec2 u=X?k.yz:Y?k.xz:k.xy;float s=X?k.x:Y?k.y+4.:k.z+8.;F=vec2(128.);float h=h1(vec3(floor(u*F),s)),L=smoothstep(.0007,.0014,ft);if(h>.33+L)F.y=256.;if(h>.15+L&&h<.33||h>.50+L)F.x=256.;vec2 c=floor(u*F);id=h1(vec3(c,s+20.));float n=smoothstep(.00055,.00035,ft);if(id<.42*n){if(id<.27*n)F.x*=2.;if(id>.13*n)F.y*=2.;c=floor(u*F);id=h1(vec3(c,s+31.));}f=u*F-c;c=(c+.5)/F;return X?vec3(k.x,c):Y?vec3(c.x,k.y,c.y):vec3(c,k.z);}',
    'float town(vec3 k,float q){',
    '#ifdef SAND',
    ' vec3 c=textureLod(tC,k,2.).rgb;c*=c;return step((c.r-c.b)/(c.r+c.b+.01),.51);',
    '#elif defined(SEA)',
    ' vec3 c=textureLod(tC,k,1.5).rgb;c*=c;return step((c.b-c.r)/(c.b+c.r+.02),.22)*step(.012,textureLod(tC,k,5.).a);',
    '#else',
    ' return step(.012,textureLod(tC,k,5.).a);',
    '#endif',
    '}',
    // 这一格有多高。返回 [高度, 是不是城区]
    'vec2 block(vec3 k,vec3 c,float id,float l,float w){float q=textureLod(tG,c,max(l,.7)).a,m=town(c,q)*w,h=q+(id-.5)*.0030/(uH.y-uH.x);if(m<.999)h=mix(textureLod(tG,k,l).a,h,m);return vec2(uH.x+(uH.y-uH.x)*h,m);}',
    'float hgb(vec3 p,float l,float ft,float w){vec3 k=cu(uM*p);vec2 f,F;float id;vec3 c=lot(k,ft,f,F,id);return block(k,c,id,l,w).x;}',
    '#endif',
    'vec3 tone(vec3 c){c=max(c,0.);c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}',
    // 夜面的闪电：每一小格按自己的时间表闪几下
    'vec3 bolt(vec3 d,float night,float thick){if(night<=0.)return vec3(0);vec3 q=d*7.+uSeed,i=floor(q);vec3 s=vec3(0);for(int k=0;k<8;k++){vec3 c=i+vec3(k&1,(k>>1)&1,k>>2);float h=h1(c+uSeed),t=uT*(.10+.10*h)+h*17.,n=floor(t),f=fract(t)*9.;float on=step(.62,h1(c+n));vec3 w=c+vec3(h1(c+n+3.),h1(c+n+5.),h1(c+n+7.))*.8-.0;float g=max(0.,exp(-f*3.)+.8*exp(-abs(f-.55)*14.)+.5*exp(-abs(f-1.1)*18.)-.02)*on;s+=g*exp(-dot(q-w,q-w)*(20.+14.*uLand))*vec3(.55,.72,1.);}return s*night*thick;}',
    'void main(){',
    ' vec2 px=gl_FragCoord.xy-uP;vec3 off=px.x*uA+px.y*uB,ro=uEye+uO*off,rd=normalize(uC+(1.-uO)*off);float jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));',
    ' float b=dot(ro,rd),c=dot(ro,ro),rr=sqrt(max(c-b*b,0.));vec3 near=ro-rd*b;float foot=uPx*mix(max(-b,.02),1.,uO);if(b>0.&&c>1.)rr=9.;',
    ' float cov=clamp((1.-rr)/foot+.5,0.,1.),th=-b-sqrt(max(1.-min(rr,1.)*min(rr,1.),0.));vec3 p=rr<1.?ro+rd*th:near/rr;float hh=0.;',
    ' vec3 col=vec3(0);float gl0=0.,bw=0.,bs=0.,bi=0.,bk=0.;vec3 bc=vec3(0),bn=vec3(0);vec2 bf=vec2(0),bF=vec2(1);float lod=max(0.,log2(foot/max(-dot(rd,p),.12)*float(textureSize(tC,0).x)*.62));',
    '#ifdef ROCK',
    ' float top=1.+uH.y,bot=1.+uH.x;if(rr<top){float ta=-b-sqrt(top*top-rr*rr),q=bot*bot-rr*rr,te=q>0.?-b-sqrt(q):-b+(top-rr)*.3+.02;ta=max(ta,0.);int N=int(clamp((te-ta)/max(foot*3.,.0015),8.,uFar>0.?14.:56.));float dt=(te-ta)/float(N),t=ta+dt*jit*.5,was=ta,g=1.,gm=1e3;bool hit=false;float gl=max(lod-.5,0.)+uLod;float mg=0.;gl0=gl;\n#ifdef TOWN\nif(uLand>0.&&uPx*ta<.0024)mg=.004;\n#endif\n',
    '  int M=uLand>0.?N*2:N;float k0=uLand>0.?.22:1.,k1=uLand>0.?1.7:1.;for(int i=0;i<=M;i++){vec3 s=ro+rd*t;float r=length(s);g=r-1.-hgt(s,gl)-mg;gm=min(gm,g+mg);if(g<0.){hit=true;break;}was=t;if(t>te+dt)break;t+=dt*clamp(g/dt*.9,k0,k1);}',
    '#ifdef TOWN',
    '  bool got=false;if(mg>0.&&(hit||q>0.)){float tt=was,wv=0.;vec2 V=vec2(0);for(int i=0;i<56;i++){vec3 P=ro+rd*tt;float ft=uPx*tt,r=length(P);bk=smoothstep(.0024,.0016,ft);if(bk<=0.)break;vec3 d0=uM*(P/r),k=cu(d0),k2=cu(uM*(P+rd*.002)),dk=(k2-k)/.002,a=abs(k);bool X=a.x>=a.y&&a.x>=a.z,Y=!X&&a.y>=a.z;V=X?dk.yz:Y?dk.xz:dk.xy;bc=lot(k,ft,bf,bF,bi);vec2 H=block(k,bc,bi,gl,bk);float hr=r-1.,dr=dot(rd,P)/r;',
    '    if(hr<H.x-1e-5&&i>0||r<bot){got=true;hh=max(hr,uH.x);bw=H.y;bs=bw>.5?1.:0.;t=tt;}',
    '    else{vec2 tn=vec2((V.x>0.?1.-bf.x:bf.x)/bF.x/max(abs(V.x),1e-4),(V.y>0.?1.-bf.y:bf.y)/bF.y/max(abs(V.y),1e-4));float m=min(tn.x,tn.y);if(hr+dr*m<H.x){got=true;t=tt+max((H.x-hr)/min(dr,-1e-3),0.);hh=H.x;bw=H.y;bs=0.;}else{wv=tn.x<tn.y?1.:2.;tt+=m+.012/max(bF.x,bF.y);continue;}}',
    '    p=normalize(ro+rd*t);d0=uM*p;vec3 e=wv<1.5?(X?vec3(0,1,0):vec3(1,0,0)):(X||Y?vec3(0,0,1):vec3(0,1,0));e=normalize(e-d0*dot(e,d0));bn=bs>.5&&wv>0.?-sign(dot(uM*rd,e))*e:d0;cov=1.;break;}}',
    '  if(!got&&mg>0.&&hit){bw=bs=0.;hit=false;t=was;for(int i=0;i<40;i++){vec3 s=ro+rd*t;g=length(s)-1.-hgt(s,gl);gm=min(gm,g);if(g<0.){hit=true;break;}was=t;if(t>te+dt)break;t+=dt*clamp(g/dt*.9,k0,k1);}}if(!got)',
    '#endif',
    '  if(hit){float lo=was,hi=t;mg=0.;for(int i=0;i<5;i++){float m=.5*(lo+hi);vec3 s=ro+rd*m;if(length(s)-1.-hgt(s,gl)<0.)hi=m;else lo=m;}t=hi;p=ro+rd*t;hh=length(p)-1.;p/=1.+hh;cov=1.;}else if(q>0.){p=normalize(ro+rd*te);hh=uH.x;cov=1.;}else{cov=clamp(1.-gm/foot,0.,1.);p=normalize(ro+rd*-b);hh=uH.y*.5;}}else cov=0.;',
    ' foot=uPx*mix(max(dot(p*(1.+hh)-ro,rd),.02),1.,uO);',
    '#endif',
    ' float day=0.;vec3 d=uM*p;float mu=dot(p,uSun);',
    ' if(cov>0.){',
    '#ifdef GAS',
    '  blow(d);vec3 sb=uM*uSun;float bias=-.35+uLod;vec3 st=normalize(sb-d*dot(sb,d)+1e-5);float e=max(foot*1.5,.0016);vec3 a0=texture(tC,cu(pa),bias).rgb,b0=texture(tC,cu(pb),bias).rgb,al=mix(a0,b0,pw);vec3 a1=texture(tC,cu(pa+st*e),bias).rgb,b1=texture(tC,cu(pb+st*e),bias).rgb;const vec3 lw=vec3(.3,.59,.11);',
    '  float sl=dot(mix(a1,b1,pw)-al,lw);float gain=1.+.22*(1.-abs(2.*pw-1.));vec3 mean=textureLod(tC,cu(d),5.).rgb;al=max(mean+(al-mean)*gain,0.);float close=smoothstep(.0020,.0004,foot),ga=fwidth(dot(a0,lw)),gb=fwidth(dot(b0,lw));if(close>0.){vec3 sf=mix(texture(tC,cu(pa),bias+2.2).rgb,texture(tC,cu(pb),bias+2.2).rgb,pw);al=max(al+(al-sf)*.75*close,al*.35);}',
    '  float det=0.,ds=0.,am=1.,fr=34.,two=1./sqrt(pw*pw+(1.-pw)*(1.-pw));vec3 wob=vec3(0);for(int i=0;i<7;i++){float vis=smoothstep(.95,.30,foot*fr);if(vis<=0.)break;vec3 k=mix(vec3(1,1,2.2),vec3(1),clamp(float(i)*.5,0.,1.)),sh=vec3(float(i)*3.7);vec4 A=ng((pa*k+wob)*fr+sh),B=ng((pb*k+wob)*fr+sh),n=mix(A,B,pw)*vis*two;det+=n.x*am;ds+=dot(n.yzw*k,st)*am;wob+=n.yzw*.10/fr;am*=.66;fr*=2.03;}',
    // 细丝：把云的明暗当坐标去取噪声，等高线一样的细纹自然顺着云流的方向
    '  if(close>0.){float la0=dot(texture(tC,cu(pa),.9).rgb,lw),lb0=dot(texture(tC,cu(pb),.9).rgb,lw);la0+=.012*ns(pa*120.)+.009*ns(pa*330.)+.006*ns(pa*900.);lb0+=.012*ns(pb*120.)+.009*ns(pb*330.)+.006*ns(pb*900.);float fa=0.,am2=1.;for(int i=0;i<4;i++){float F=i==0?22.:i==1?47.:i==2?92.:150.,w=max(ga,gb)*F,vis=smoothstep(.75,.22,w);if(vis<=0.)break;fa+=mix(ns(vec3(la0*F,pa.xy*9.+float(i)*4.1)),ns(vec3(lb0*F,pb.xy*9.+float(i)*4.1)),pw)*two*vis*am2;am2*=.80;}det+=fa*1.5*close;}',
    '  al*=max(1.+det*uRelief*(.22+.06*close),.2);al=al*al;',
    '  float g0=sl/max(e,.0032)*.0105,bump=(g0*(1.+1.2*close)/(1.+abs(g0)*1.3)+ds*.085*close)*uRelief,wrap=.16,la=clamp((mu+wrap)/(1.+wrap),0.,1.);la=la*la*(1.6-.6*la);float edge=smoothstep(-.10,.30,mu);la=max(la*(1.-bump*.95*edge*(1.-.55*max(mu,0.))),0.);day=la;',
    '  vec3 sunset=mix(vec3(1.,.36,.16),vec3(1.),smoothstep(-.12,.40,mu));float limb=clamp(-dot(rd,p),0.,1.);la*=pow(limb,.30);col=al*uSunC*la*sunset*shadeRing(p);',
    '  float fl=.5+.5*dot(p,uFill);col+=al*(uFillC*fl*fl+uAmb)*(.35+.65*limb);',
    '  float ngt=smoothstep(.05,-.18,mu);col+=bolt(d,ngt,dot(al,lw)*3.+.25)*(.7+1.0*uLand);',
    '#endif',
    '#ifdef ROCK',
    '  float bias=-.45+uLod;vec3 qd=cu(d),gx=dFdx(qd),gy=dFdy(qd);float bs=exp2(bias),mx=foot*6.*bs;gx*=bs;gy*=bs;gx*=min(1.,mx/max(length(gx),1e-7));gy*=min(1.,mx/max(length(gy),1e-7));vec4 cm=textureGrad(tC,qd,gx,gy);vec4 gm4=textureGrad(tG,qd,gx,gy);vec3 al=cm.rgb*cm.rgb,nb=normalize(d+(gm4.xyz*2.-1.));\n#ifdef TOWN\nif(bw>.01){vec4 b4=textureLod(tC,bc,max(gl0,1.));vec3 a4=b4.rgb*b4.rgb*(.80+.40*fract(bi*7.7));a4*=bs>.5?.85:1.;if(bs<.5){vec2 kf=bf;vec2 ee=min(kf,1.-kf)/bF*.785;float ew=min(ee.x,ee.y);a4*=1.+.45*smoothstep(.00042+foot*.6,.00030,ew);}al=mix(al,a4,bw*.85);nb=normalize(mix(nb,bn,bw));gm4.xyz=mix(gm4.xyz,vec3(.5)+.5*(bn-d*dot(bn,d))*bs,bw);cm.a=mix(cm.a,bs>.5?b4.a:min(cm.a,b4.a+.1),bw*.8);}\n#endif\nfloat city=smoothstep(.02,.10,abs(dot(gm4.xyz*2.-1.,d)))*0.;',
    '  vec3 dn=vec3(0);float dv=0.,am=1.,fr=float(textureSize(tC,0).x)*.12;mat3 ro3=mat3(0.,.8,.6,-.8,.36,-.48,-.6,-.48,.64),tr=ro3;vec3 dw=vec3(0);for(int i=0;i<6;i++){float vis=smoothstep(.95,.30,foot*fr);if(vis<=0.)break;vec4 n=ng((tr*d*(1.+hh)+dw)*fr+float(i)*5.3)*vis;float rg=i>0&&i!=3?1.:0.;dw+=n.yzw*.10/fr;n.yzw=n.yzw*tr;vec3 gr=mix(n.yzw,-sign(n.x)*n.yzw*1.7,rg);tr=ro3*tr;dn+=(gr-d*dot(gr,d))*am;dv+=mix(n.x,(.34-abs(n.x)*1.7)*vis,rg)*am;am*=.74;fr*=2.07;}',
    '  vec3 nl=vec3(0);float sat=(al.r-al.b)/(al.r+al.b+.01);\n#ifdef SAND\nfloat made=(1.-smoothstep(.38,.66,sat))*smoothstep(.02,.05,(hh-uH.x)/(uH.y-uH.x)),hub=made\n#elif defined(CYAN)\nfloat made=(1.-smoothstep(.12,.34,-sat))*(1.-smoothstep(.05,.16,dot(al,vec3(.3,.59,.11)))),hub=made\n#else\nfloat made=0.,hub=smoothstep(.004,.035,textureLod(tC,cu(d),5.).a)\n#endif\n*smoothstep(.0026,.0009,foot)\n#ifdef SEA\n*(1.-smoothstep(.10,.45,(al.b-al.r)/(al.b+al.r+.02)))*smoothstep(.02,.05,(hh-uH.x)/(uH.y-uH.x))\n#endif\n;',
    '\n#ifdef SONG\nhub*=step(.01,uNight);\n#endif\n  if(hub>.01){vec3 g4=gm4.xyz*2.-1.,a=abs(d);bool X=a.x>a.y&&a.x>a.z,Y=!X&&a.y>a.z;vec2 uv=X?d.yz/d.x:Y?d.xz/d.y:d.xy/d.z,gv=X?g4.yz:Y?g4.xz:g4.xy;float wall=smoothstep(.22,.60,length(g4));',
    '   float pt=1.,sm=0.;for(int i=0;i<3;i++){float F=i==0?150.:i==1?410.:1130.,w=foot*F,vis=smoothstep(.50,.16,w);if(vis<=0.)break;vec2 q=uv*F*(1.+hh);q.x*=i==1?.5:1.;vec2 c=floor(q),e=abs(fract(q)-.5);float k=h1(vec3(c,F));pt*=1.+(k-.5)*(i==0?.30:.34)*vis;float ed=max(e.x,e.y);sm=max(sm,smoothstep(.5-.05-w*.8,.5-.02,ed)*vis*step(.45,k));}',
    '   al*=mix(1.,pt*(1.-.38*sm),hub*(1.-wall*.7));',
    '   float al1=abs(gv.x)>abs(gv.y)?uv.y:uv.x;for(int i=0;i<2;i++){float F=i==0?330.:900.,w=foot*F,vis=smoothstep(.45,.17,w);if(vis<=0.)break;vec2 q=vec2(al1*F,hh*F*1.3),c=floor(q),e=abs(fract(q)-.5);float k=h1(vec3(c,F+3.)),on=step((uEmi>2.9&&uRelief>.95?.93:.87),k)*(1.-smoothstep(.30,.30+w,e.x))*(1.-smoothstep(.22,.22+w,e.y));al*=1.-wall*hub*vis*.35*smoothstep(.40,.48,max(e.x,e.y));nl+=mix(vec3(1.,.62,.28),vec3(.75,.92,1.),step(.965,k))*on*wall*hub*vis*(.25+.75*h1(vec3(c.yx,F)));}',
    '   {float F=520.,w=foot*F,vis=smoothstep(.60,.22,w);vec2 q=uv*F,c=floor(q),e=fract(q)-.5;float k=h1(vec3(c,9.)),t=.75+.25*sin(uT*(1.+3.*k)+k*50.);nl+=mix(vec3(1.,.70,.38),vec3(.6,.9,1.),step(.965,k))*step(.955,k)*smoothstep(.20+w*.5,.05,length(e))*t*hub*(1.-wall)*vis*.9;}}',
    '  float soft=smoothstep(.10,.02,cm.a);made=max(made,hub);dn*=.095*(1.-.80*made);dv*=1.-.75*made;',
    '#ifdef PITS',
    '  for(int i=0;i<3;i++){float f=i==0?46.:i==1?118.:290.,vis=smoothstep(.30,.08,foot*f);if(vis<=0.)break;vec3 z=pits(d,f)*vis;dn+=(z-d*dot(z,d))*.34;}',
    '#endif',
    '#ifdef CYAN\n  float ice=(1.-made)*soft;dn*=1.-.72*ice;dv*=1.-.6*ice;float gl2=0.;{vec3 a=abs(d);bool X=a.x>a.y&&a.x>a.z,Y=!X&&a.y>a.z;vec2 uv=X?d.yz/d.x:Y?d.xz/d.y:d.xy/d.z;for(int i=0;i<3;i++){float f=i==0?24.:i==1?83.:270.,v=smoothstep(.40,.12,foot*f);if(v<=0.)break;vec2 q=uv*f+.10*vec2(ns(d*f*1.3),ns(d*f*1.3+9.)),c=floor(q),z=q-c,nr=vec2(9),n2=vec2(9),nc=vec2(0);float m=99.,m2=99.;for(int k=0;k<9;k++){vec2 g=vec2(k%3-1,k/3-1);float hx=h1(vec3(c+g,f));vec2 o=g+.12+.76*vec2(hx,fract(hx*57.31))-z;float l=dot(o,o);if(l<m){m2=m;n2=nr;m=l;nr=o;nc=c+g;}else if(l<m2){m2=l;n2=o;}}float e=.5*(m2-m)/max(length(n2-nr),1e-3);float w=foot*f*.9,has=smoothstep(-.25,.15,ns(d*f*.31+float(i)*3.1)),cr=smoothstep(.014+w,.004,e)*v*ice*has,hc=h1(vec3(nc,f));al*=1.-cr*(i==0?.60:.42);al*=1.+(hc-.5)*(i==0?.10:.15)*v*ice;al+=smoothstep(.055+w,.018,e)*(1.-smoothstep(.014+w,.004,e))*v*ice*has*vec3(.035,.055,.06);vec3 tl=(h3(vec3(nc,f+2.))-.5)*.9;dn+=(tl-d*dot(tl,d))*v*ice*.05;}}al*=1.+ice*.16*smoothstep(.9,.3,foot*900.)*ns(d*900.);\n#endif\n  \n#ifdef TIDE\n{float wet=1.-smoothstep(.0003,.0012,hh-uH.x-.0005);dn*=1.-wet;dv*=1.-.8*wet;}\n#endif\nnb=normalize(nb-dn*soft*uRelief);al*=max(1.+dv*.22*uRelief,.3);{float st=smoothstep(.28,.85,length(gm4.xyz*2.-1.))*uLand*(1.-.85*made);if(st>.01){float a=ns(vec3(hh*420.,d.x*26.,d.y*26.)),b=ns(vec3(hh*1300.,d.y*64.,d.z*64.))*smoothstep(.0030,.0008,foot);al*=clamp(1.+st*(.75*a+.55*b),.25,1.9);nb=normalize(nb+d*st*(.55*a+.45*b));}}vec3 n=nb*uM;',
    '  float la=max(dot(n,uSun),0.)*smoothstep(-.10,.06,mu+hh*.5);',
    '  if(la>.003&&uFar<.5){vec3 s0=p*(1.+hh+.0008)+(bn*uM)*bs*.0012;float sh=1.,t=.004;for(int i=0;i<12;i++){vec3 s=s0+uSun*t;float r=length(s),q=r-1.-\n#ifdef TOWN\n(bw>.01?hgb(s,max(lod-.5,1.),foot,bk):hgt(s,max(lod-.5,1.)))\n#else\nhgt(s,max(lod-.5,1.))\n#endif\n;sh=min(sh,.5+q/(.0012+t*.055));if(sh<=0.||r>1.+uH.y)break;t*=1.42;}la*=smoothstep(0.,1.,clamp(sh,0.,1.));}',
    '  \n#ifdef CYAN\n{vec3 hv=normalize(uSun-rd);float sp=pow(max(dot(n,hv),0.),60.),tw=step(.985,h1(floor(d*1400.)))*smoothstep(.7,.3,foot*1400.);col+=(1.-made)*soft*la*uSunC*(sp*.22+tw*.35*pow(max(dot(n,hv),0.),6.));}\n#endif\n  day=smoothstep(-.05,.25,mu);vec3 sunset=mix(uDusk,vec3(1.),smoothstep(0.,.35,mu));',
    '#ifdef TIDE',
    '  {float sea=1.-smoothstep(.0003,.0012,hh-uH.x-.0005);vec3 hv=normalize(uSun-rd);vec4 w1=ng(d*300.+vec3(uT*.22,0,uT*.1)),w2=ng(d*1100.-vec3(0,uT*.42,0));float v1=smoothstep(.9,.3,foot*300.),v2=smoothstep(.9,.3,foot*1100.);vec3 wv=w1.yzw*.035*v1+w2.yzw*.05*v2;float sp=pow(max(dot(normalize(p+wv*uM),hv),0.),70.),fre=pow(1.-max(-dot(rd,p),0.),4.);col+=sea*(sp*.55+fre*.05*max(mu,0.))*uSunC*sunset*smoothstep(-.02,.1,mu);al*=1.+sea*(w2.x*.16*v2);}',
    '#endif',
    '#ifdef SEA',
    '  float sea=smoothstep(.30,.10,(hh-uH.x)/(uH.y-uH.x)*8.)*step(cm.a,.12);vec3 hv=normalize(uSun-rd);vec3 wv=ng(d*420.+vec3(uT*.25,0,0)).yzw*.05*smoothstep(.0035,.0008,foot);vec4 w2=ng(d*1500.+vec3(0,uT*.5,0)),w3=ng(d*3400.-vec3(uT*.6,0,0));float v2=smoothstep(.9,.3,foot*1500.),v3=smoothstep(.9,.3,foot*3400.);wv+=w2.yzw*.05*v2+w3.yzw*.04*v3;col*=1.+sea*(w2.x*.30*v2+w3.x*.24*v3);col+=sea*smoothstep(.40,.62,w3.x+.35*ns(d*190.))*v3*.16*uSunC*smoothstep(0.,.2,mu);float sp=pow(max(dot(normalize(p+wv*uM),hv),0.),90.);float fre=pow(1.-max(-dot(rd,p),0.),4.);col+=sea*(sp*1.5+fre*.10*max(mu,0.))*uSunC*sunset*smoothstep(-.02,.1,mu);',
    '#endif',
    '  col+=al*uSunC*la*sunset*shadeRing(p);float fl=.5+.5*dot(n,uFill);col+=al*(uFillC*fl*fl*fl+uAmb*(.6+.4*dot(n,-rd)));col+=nl*mix(1.1,.26,day)*min(uEmi,3.)*.5;',
    // 灯：整片轻轻明灭，沿着街道有光点在跑
    '  float em=cm.a*cm.a*uEmi;\n#ifdef SONG\nem*=1.-uNight*day;\n#endif\n if(em>.004){vec3 g=floor(d*240.);float h=h1(g+uSeed),run=fract(dot(d,vec3(61.,47.,83.))*1.7-uT*.22+h*.25);float tw=.80+.20*sin(uT*(1.1+3.*h)+h*40.)+.9*smoothstep(.10,.0,abs(run-.5))*step(.45,h);',
    '#ifdef PULSE',
    '   tw*=.62+.75*smoothstep(-.2,.7,ns(d*3.2+vec3(0,0,uT*.22))+.35*ns(d*9.-uT*.3));',
    '#endif',
    '   col+=hue(texture(tU,cu(d)).r)*em*tw*mix(1.,.55,day*la);}',
    '#ifdef WAVE',
    '  {float an=acos(clamp(dot(d,uRingN),-1.,1.))/.46;if(an<1.12){float w=fract(an*2.2+uT*.16);col+=hue(texture(tU,cu(d)).r)*em*1.6*pow(max(1.-w,0.),6.);}}',
    '#endif',
    '#endif',
    '#ifdef CLOUDS',
    // 云在地面上方单独一层，有影子，自己在流动
    '  {float r1=1.+uCloud,q=r1*r1-rr*rr;if(q>0.){float tc=-b-sqrt(q);vec3 cp=(ro+rd*tc)/r1;vec3 cd=uM*cp;blow(cd);float k0=mix(texture(tK,cu(pa),-.4).r,texture(tK,cu(pb),-.4).r,pw);float am=1.,fr=60.,dt=0.;for(int i=0;i<5;i++){float vis=smoothstep(.9,.25,foot*fr);if(vis<=0.)break;dt+=ns(mix(pa,pb,step(.5,pw))*fr+float(i)*2.9)*am*vis;am*=.62;fr*=2.1;}k0=clamp(k0+dt*.34*k0*(1.6-k0),0.,1.);vec3 sb=uM*uSun,st=normalize(sb-cd*dot(sb,cd)+1e-5);float k1=mix(texture(tK,cu(pa+st*.006),-.4).r,texture(tK,cu(pb+st*.006),-.4).r,pw);float cmu=dot(cp,uSun),lit=clamp((cmu+.12)/1.12,0.,1.)*clamp(1.-(k1-k0)*1.6,.35,1.5);',
    '   vec3 sd=normalize(p+uSun*uCloud*1.6);float ks=texture(tK,cu(uM*sd),1.).r;col*=1.-.55*smoothstep(.25,.8,ks)*day;',
    '   vec3 cc=\n#ifdef SONG\nuTint*.92\n#else\nvec3(.80,.86,.92)\n#endif\n*(uSunC*lit*mix(vec3(1.,.60,.38),vec3(1.),smoothstep(-.06,.20,cmu))*.62+uFillC*.30*pow(.5+.5*dot(cp,uFill),2.)+uAmb);cc+=bolt(cd,smoothstep(.02,-.2,cmu),k0*2.4);float a=smoothstep(.16,.85,k0)*.93;col=mix(col,cc,a);cov=max(cov,a*clamp((r1-rr)/foot,0.,1.)*.0);}}',
    '#endif',
    ' }',
    // 大气
    ' vec3 T=vec3(1),L=vec3(0);if(uAtm>0.){float R1=1.+uAtm*7.;if(rr<R1&&!(b>0.&&c>R1*R1)){float ta=max(-b-sqrt(R1*R1-rr*rr),0.),tb=-b+sqrt(R1*R1-rr*rr);float ts=cov>.5?dot(p*(1.+hh)-ro,rd):tb;if(cov>.5&&rr<1.)ts=min(ts,-b-sqrt(1.-rr*rr)+uAtm*.5);vec3 L1=air(ro,rd,ta,max(ts,ta),T,jit);if(cov>0.&&cov<1.){vec3 T2,L2=air(ro,rd,ta,cov>.5?tb:-b,T2,jit);L=cov>.5?mix(L2,L1,cov):mix(L1,L2,cov);}else L=L1;}}',
    ' float ht,ha=0.;vec4 hc=arc(ro,rd,ht);if(hc.a>0.){bool fr=cov<.5||ht<dot(p*(1.+hh)-ro,rd);if(fr&&rr<1.&&cov>.5){col=mix(col*T*cov+L,hc.rgb,hc.a);L=vec3(0);T=vec3(1);ha=1.;}else{col=col*cov+hc.rgb*hc.a*(1.-cov);ha=max(cov,hc.a);T=mix(T,vec3(1),.0);}}',
    ' col=col*T*(ha>0.?1.:cov)+L;vec3 v=tone(col);float a=max(max(cov,ha),clamp(max(v.r,max(v.g,v.b))*1.0,0.,1.));v+=(fract(52.9829189*fract(dot(gl_FragCoord.xy+3.7,vec2(.06711056,.00583715))))-.5)/255.*a;o=vec4(clamp(v,0.,a),a);oh=vec4(cov>0.?clamp((hh-uH.x)/max(uH.y-uH.x,1e-5),0.,1.):0.);}'
  ].join('\n');

  /* ---------------- 巨环：真的立体模型。一段 15 度里两三千个方块，重复 24 段；底下的筒身贴烘好的环面 */
  var RING_VS = '#version 300 es\nprecision highp float;layout(location=0) in vec3 aP;layout(location=1) in vec4 aS;uniform vec3 uE,uR,uU,uF;uniform float uK,uSpin,uPart;uniform int uFrom;out vec3 vP,vN,vL;flat out float vM,vH;out float vZ;\n' +
    'const float ST=.2617993878;void main(){vec3 p,n;float an;vH=0.;if(uPart<.5){int s=gl_InstanceID%24;an=aP.x*(ST+.2)-.1+float(s)*ST+uSpin;float r=aP.y*5.+9.,z=aP.z*10.-9.;vec3 sz=aS.xyz*aS.xyz*9.;vM=floor(aS.w*255.+.5);vH=fract(float(gl_InstanceID/24+uFrom)*.61803+float(s)*.37);\n' +
    ' int f=gl_VertexID/6,k=gl_VertexID%6;vec2 q=k==0||k==3?vec2(-1,-1):k==1?vec2(1,-1):k==2||k==4?vec2(1,1):vec2(-1,1);float sg=f%2==0?1.:-1.;if(sg<0.)q.x=-q.x;vec3 c;if(f/2==0){c=vec3(sg,q.x,q.y);n=vec3(sg,0,0);}else if(f/2==1){c=vec3(q.y,sg,q.x);n=vec3(0,sg,0);}else{c=vec3(q.x,q.y,sg);n=vec3(0,0,sg);}\n' +
    ' vec3 T=vec3(-sin(an),cos(an),0.),O=vec3(cos(an),sin(an),0.);p=O*(r+c.y*sz.y*.5)+T*c.x*sz.x*.5+vec3(0,0,z+c.z*sz.z*.5);n=O*n.y+T*n.x+vec3(0,0,n.z);vL=vec3(fract((atan(p.y,p.x)-uSpin)/ST),length(p.xy),p.z);}\n' +
    ' else{int i=gl_VertexID/6,k=gl_VertexID%6,m=int(uPart+.5)-1;float a0=(float(i)+(k==1||k==2||k==4?1.:0.))/576.*6.2831853,w=k==2||k==4||k==5?1.:0.;an=a0+uSpin;vec3 O=vec3(cos(an),sin(an),0.);float r=m==0||m==3?mix(9.7,12.75,w):m==1?10.015:12.415,z=m==0?.012:m==3?-8.22:mix(.0,-8.2,w);p=O*r+vec3(0,0,z);n=m==0?vec3(0,0,1):m==3?vec3(0,0,-1):m==1?-O:O;vM=20.+float(m);vL=vec3(float(i)/24.+(k==1||k==2||k==4?1./24.:0.),r,z);}\n' +
    ' vP=p;vN=n;vec3 d=p-uE;float z=dot(d,uF);vZ=z;gl_Position=vec4(dot(d,uR)*uK,dot(d,uU)*uK,(z-46.)/34.*z,z);}';
  var RING_FS = '#version 300 es\nprecision highp float;in vec3 vP,vN,vL;flat in float vM,vH;in float vZ;uniform sampler2D tA0,tA1,tA2,tE0,tE1,tE2,tLm;uniform vec3 uL[4],uLc[4],uCore,uE;uniform float uT;out vec4 o;\n' +
    'vec3 lm(int m,float a,float v){vec3 c=textureLod(tLm,vec2((float(m)+clamp(fract(a),.004,.996))/3.,clamp(v,.02,.98)),0.).rgb*2.;return c*c;}\n' +
    'void main(){int m=int(vM+.5);vec3 n=normalize(vN),al,em=vec3(0);float r=length(vP.xy),ang=atan(vP.y,vP.x)/6.2831853;vec3 O=vec3(vP.xy/r,0.);int s;float v;\n' +
    ' if(m>=20){s=m-20;if(s==3){al=vec3(.030,.040,.047);s=2;v=.95;}else{v=s==0?(r-9.)/4.8:(.6-vP.z)/9.4;vec2 uv=vec2(vL.x,v);vec4 t;if(s==0){t=texture(tA0,uv);if(t.a<.5)discard;em=texture(tE0,uv).rgb;}else if(s==1){t=texture(tA1,uv);em=texture(tE1,uv).rgb;}else{t=texture(tA2,uv);em=texture(tE2,uv).rgb;}al=t.rgb*t.rgb;em*=1.6;em*=em;}}\n' +
    ' else{s=r>12.41&&vP.z<-.05?2:r<10.05&&vP.z<-.02?1:0;v=s==0?(r-9.)/4.8:(.6-vP.z)/9.4;float k=.55+.9*vH;al=m==0?vec3(.115,.145,.155)*k:m==1?vec3(.024,.032,.038)*(.7+.6*vH):m==2?vec3(.40,.165,.050)*(.80+.36*vH):vec3(.05,.065,.072)*(.8+.4*vH);\n' +
    '  if(m>3){float tw=.72+.28*sin(uT*(.8+2.6*vH)+vH*50.),run=fract(ang*6.-uT*.075);al=vec3(0);em=m==4?vec3(1,.30,.05)*2.0*(1.+1.5*pow(run,14.)):m==5?vec3(1,.46,.12)*1.7*tw:m==6?vec3(.45,.88,1)*1.5*tw:vec3(.8,.93,1)*1.4*tw;}}\n' +
    ' vec3 base=lm(s,ang,v),E;vec3 sn=s==0?vec3(0,0,1):s==1?-O:O;float f=dot(n,sn);E=base*(f>.5?1.:.42);float open=s==1?.12:1.;for(int i=0;i<4;i++){float w=max(dot(n,uL[i]),0.)*smoothstep(-.25,.35,dot(sn,uL[i]));if(f<.9)E+=uLc[i]*w*open*.75;}\n' +
    ' if(s==1){vec3 c=uCore-vP;float d2=dot(c,c);E+=vec3(1,.40,.10)*max(dot(n,c)/sqrt(d2),0.)*(f<.9?26.:0.)/d2;if(m!=2&&m<4||m>=20)E+=vec3(1.,.20,.028)*(1.7+.9*dot(-O,uL[1]));}\n' +
    ' if(m<20&&f<.5){float h=s==0?vP.z:s==1?10.-r:r-12.4;E*=mix(.45,1.,smoothstep(0.,.45,h));}\n' +
    ' vec3 V=normalize(uE-vP);vec3 H=normalize(uL[2]+V);E+=uLc[2]*pow(max(dot(n,H),0.),24.)*.9*open;o=vec4(al*E*1.25+em,1.);}';
  /* ---------------- 长出一颗歌的星球：和 scripts/radio/planet.py 同一套噪声、同一份配方，直接在显卡里算成贴面，要多细有多细，不用下载 */
  var GROW_FS = 'uniform ivec2 f;uniform int uS;uniform vec4 uPal[6],uWat[6],uCrk[6];uniform vec4 uK,uStorm,uLit;uniform float uCov,uBump,uGeo,uMean;layout(location=0) out vec4 oC;layout(location=1) out vec4 oH;layout(location=2) out vec4 oU;layout(location=3) out vec4 oK;\n' +
    'vec3 way(vec2 t,int i){vec2 w;if(i==0)w=vec2(-t.y,-t.x);else if(i==1)w=vec2(-t.y,t.x);else if(i==2)w=t;else if(i==3)w=vec2(t.x,-t.y);else if(i==4)w=vec2(t.x,-t.y);else w=vec2(-t.x,-t.y);vec2 l=sign(w)*(1.2732395-sqrt(max(vec2(1.6211389)-1.092958*abs(w),0.)))/.546479;float s=1.-2.*float(i&1);return normalize(i<2?vec3(s,l):i<4?vec3(l.x,s,l.y):vec3(l,s));}\n' +
    '#ifndef NORM\n' +
    'float hs(ivec3 i,int s){uint h=uint(i.x)*374761393u+uint(i.y)*668265263u+uint(i.z)*2147483647u+uint(s)*1274126177u;h=(h^(h>>13))*1274126177u;return float((h^(h>>16))&0xffffffu)/16777215.;}\n' +
    'float vn(vec3 p,int s){vec3 g=floor(p),q=p-g,u=q*q*q*(q*(q*6.-15.)+10.);ivec3 i=ivec3(g);return mix(mix(mix(hs(i,s),hs(i+ivec3(1,0,0),s),u.x),mix(hs(i+ivec3(0,1,0),s),hs(i+ivec3(1,1,0),s),u.x),u.y),mix(mix(hs(i+ivec3(0,0,1),s),hs(i+ivec3(1,0,1),s),u.x),mix(hs(i+ivec3(0,1,1),s),hs(i+ivec3(1,1,1),s),u.x),u.y),u.z);}\n' +
    'float fbm(vec3 p,int s,int o){float r=0.,a=1.,t=0.,m=1.;if(o>5)o+=2;for(int k=0;k<o;k++){r+=a*vn(p*m+float(k)*17.3,s+k);t+=a;a*=.5;m*=2.03;}return r/t;}\n' +
    'float ridge(vec3 p,int s,int o){float r=0.,a=1.,t=0.,m=1.;for(int k=0;k<o;k++){float v=1.-abs(2.*vn(p*m+float(k)*9.1,s+k)-1.);r+=a*v*v;t+=a;a*=.5;m*=2.05;}return r/t;}\n' +
    'float pit(vec3 p,int s,float c){vec3 q=p*c;ivec3 i=ivec3(floor(q));float b=0.;for(int k=0;k<27;k++){ivec3 j=i+ivec3(k%3-1,(k/3)%3-1,k/9-1);vec3 o=vec3(hs(j,s),hs(j,s+1),hs(j,s+2));float z=hs(j,s+7),r=.12+.36*z*z,d=length(q-(vec3(j)+o))/r;if(d>1.75)continue;b+=((d<1.?-.75*(1.-d*d)+.12:.12*smoothstep(1.14,1.,d))+.38*exp(-pow((d-1.02)/.15,2.)))*r*1.6;}return b;}\n' +
    'vec3 ramp(float t,vec4 s[6]){t=clamp(t,0.,1.);vec3 c=s[0].rgb;for(int i=1;i<6;i++)c=mix(c,s[i].rgb,clamp((t-s[i-1].a)/max(s[i].a-s[i-1].a,1e-5),0.,1.));return c;}\n' +
    'void main(){vec3 d=way(gl_FragCoord.xy/float(f.y)*2.-1.,f.x),Q=d.xzy,col=vec3(0);float h=0.,emi=0.,hue=0.,cl=0.;vec3 warp=vec3(fbm(Q*1.6,uS+50,4),fbm(Q*1.6+1.,uS+53,4),fbm(Q*1.6+2.,uS+56,4))-.5;\n' +
    '#if defined(gas)\n float lat=Q.y+.16*(fbm(Q*vec3(1.2,4,1.2),uS,5)-.5)+.10*warp.x,t=.62*(.5+.5*sin(lat*uK.x+3.*fbm(Q*vec3(.6,7,.6),uS+3,4)))+.38*fbm(Q*vec3(2.2,11,2.2)+warp*2.2,uS+9,6);\n' +
    ' if(uStorm.w>0.){float x=atan(d.x,-d.y)-uStorm.y;x=mod(x+3.14159265,6.2831853)-3.14159265;float y=asin(clamp(d.z,-1.,1.))-uStorm.x,e=length(vec2(x/1.7,y))/uStorm.z,an=atan(y,x/1.7),w=exp(-e*e*e);t=t*(1.-w)+w*(.80-.22*exp(-pow((e-.72)/.16,2.))+.30*(fbm(vec3(e*3.2,cos(an+e*2.4)*1.2,sin(an+e*2.4)*1.2),uS+60,4)-.5)*smoothstep(.02,.34,e));}\n col=ramp(t,uPal);h=t*.02;\n' +
    '#elif defined(ocean)\n float sea=uK.x,e=fbm(Q*1.7+warp*1.3,uS,7),land=smoothstep(sea,sea+.02,e);col=mix(ramp(smoothstep(.3,sea,e),uWat),ramp(e,uPal),land);h=max(e-sea,0.)*.42;\n if(uLit.w>0.){float shore=smoothstep(sea-.004,sea+.012,e)*(1.-smoothstep(sea+.03,sea+.10,e)),g=smoothstep(.44,.62,vn(Q*62.,uS+120)*vn(Q*31.,uS+121));emi=g*max(shore,.35*land*smoothstep(.5,.6,fbm(Q*3.1,uS+122,4)))*1.5;hue=.5;}\n' +
    '#elif defined(ice)\n float e=ridge(Q*2.+warp*1.6,uS,5),cr=smoothstep(.62,.86,e);col=mix(ramp(fbm(Q*2.6+warp,uS+4,6),uPal),ramp(cr,uCrk),cr);h=-cr*.06+fbm(Q*6.,uS+8,4)*.05;emi=cr*uK.y*.25;hue=cr;\n' +
    '#elif defined(lava)\n float e=ridge(Q*1.9+warp*1.9,uS,5),cr=smoothstep(.66,.9,e);col=ramp(fbm(Q*3.+warp,uS+4,6),uPal);emi=pow(cr,1.2)*uK.y*1.5+.10*smoothstep(.45,.72,e);hue=max(cr,.12);h=-cr*.05+fbm(Q*5.,uS+8,5)*.10;\n' +
    '#elif defined(rock)\n float e=fbm(Q*2.+warp*1.1,uS,7),p=pit(Q,uS,2.3)+.6*pit(Q,uS+21,5.1)+.35*pit(Q,uS+33,10.7);col=ramp(e+p*.25,uPal);h=p*.13+e*.08;\n if(uLit.w>0.){float g=smoothstep(.42,.60,vn(Q*62.,uS+120)*vn(Q*31.,uS+121)),web=smoothstep(.70,.92,ridge(Q*4.2+warp,uS+130,3));emi=(g*max(smoothstep(.48,.60,fbm(Q*3.1,uS+122,4)),.8*web)+.05*web)*1.9;hue=.5;}\n' +
    '#else\n vec3 w=Q+warp*.5;float r=.5+.5*sin(w.y*30.+6.*fbm(Q*2.3,uS,4)),e=fbm(Q*1.5+warp,uS+2,6);col=ramp(.55*e+.45*r*smoothstep(.4,.6,e)+.1,uPal);h=r*.012*smoothstep(.4,.6,e)+e*.12;\n#endif\n' +
    ' if(uCov>0.)cl=smoothstep(uCov,uCov+.17,fbm(Q*vec3(1.9,2.6,1.9)+warp*1.9,uS+90,7));\n' + // 云单独一层，自己会飘
    ' oC=vec4(clamp(col,0.,1.),sqrt(clamp(emi/3.,0.,1.)));oH=vec4(h);oU=vec4(hue);oK=vec4(cl);}\n' +
    '#else\n uniform samplerCube tH;uniform vec2 uR;vec3 cu(vec3 d){vec3 a=abs(d);d/=max(a.x,max(a.y,a.z));return d*(1.2732395-.2732395*abs(d));}\n' +
    'void main(){float e=2./float(f.y);vec2 t=gl_FragCoord.xy*e-1.;vec3 d=way(t,f.x),a=way(t+vec2(e,0),f.x),b=way(t-vec2(e,0),f.x),c=way(t+vec2(0,e),f.x),g=way(t-vec2(0,e),f.x);vec3 n=normalize(cross(a*(1.+uBump*textureLod(tH,cu(a),0.).r)-b*(1.+uBump*textureLod(tH,cu(b),0.).r),c*(1.+uBump*textureLod(tH,cu(c),0.).r)-g*(1.+uBump*textureLod(tH,cu(g),0.).r)));if(dot(n,d)<0.)n=-n;\n' +
    ' oC=vec4((n-d)*.5+.5,clamp(((textureLod(tH,cu(d),0.).r-uMean)*uGeo-uR.x)/max(uR.y-uR.x,1e-5),0.,1.));}\n#endif';
  // 风往哪吹：一条条东西向的急流，加上风暴眼周围的旋转
  var WIND_FS = 'uniform ivec2 f;uniform vec4 uK,uStorm;layout(location=0) out vec4 oC;\n' +
    'void main(){vec2 t=gl_FragCoord.xy/float(f.y)*2.-1.,w;int i=f.x;if(i==0)w=vec2(-t.y,-t.x);else if(i==1)w=vec2(-t.y,t.x);else if(i==2)w=t;else if(i==3)w=vec2(t.x,-t.y);else if(i==4)w=vec2(t.x,-t.y);else w=vec2(-t.x,-t.y);vec2 l=sign(w)*(1.2732395-sqrt(max(vec2(1.6211389)-1.092958*abs(w),0.)))/.546479;float s=1.-2.*float(i&1);vec3 d=normalize(i<2?vec3(s,l):i<4?vec3(l.x,s,l.y):vec3(l,s));\n' +
    ' vec3 v=vec3(-d.y,d.x,0.)*(.45+.55*sin(d.z*max(uK.x,5.)*1.1+1.3));if(uStorm.w>0.){vec3 c=vec3(cos(uStorm.x)*sin(uStorm.y),-cos(uStorm.x)*cos(uStorm.y),sin(uStorm.x));float r=length(d-c)/uStorm.z;v=mix(v,cross(c,d)/max(length(cross(c,d)),1e-3)*min(r*1.2,1.),exp(-r*r*.45));}oC=vec4(clamp(v,-1.,1.)*.5+.5,1.);}';
  /* ---------------- 放映：把底片按此刻的镜头转到位。球面上的点跟着自转走，大气和光晕跟着镜头走。
     底片除了颜色还记着每个像素的高度（z0、z1），楼和山按真实高度移动，两张叠起来不重影 */
  var WARP_FS = '#version 300 es\nprecision highp float;uniform sampler2D t0,t1,z0,z1;uniform mat3 uM,M0,M1;uniform vec3 uEye,uA,uB,uC,E0,A0,B0,C0,P0,E1,A1,B1,C1,P1;uniform vec2 uP,uH;uniform float uO,uMix;uniform vec4 S0,S1;out vec4 o;\n' +
    'vec2 at(vec3 p,vec3 E,vec3 A,vec3 B,vec3 C,vec3 P){float k=dot(A,A);if(P.z>.5)return vec2(dot(p,A),dot(p,B))/k+P.xy;vec3 v=p-E;float z=max(dot(v,C),.02);return vec2(dot(v,A),dot(v,B))/(k*z)+P.xy;}\n' +
    'vec2 on(vec3 q,vec3 E,vec3 A,vec3 B,vec3 C,vec3 P,vec4 S,out float ok){float r=length(q);if(P.z>.5){ok=smoothstep(-.02,.16,q.z);if(q.z<0.){q.z=0.;q=normalize(q)*r*.9985;}}else{float e=length(E),c=r*r/e;vec3 n=E/e;float z=dot(q,n);ok=smoothstep(-.02,.1,z-c);if(z<c){vec3 s=q-n*z;q=n*c+s*(sqrt(max(r*r-c*c,0.))/max(length(s),1e-4))*.9995;}}return clamp(at(q,E,A,B,C,P),vec2(1.),S.zw-1.)/S.xy;}\n' +
    'vec4 get(sampler2D t,sampler2D z,vec3 ro,vec3 rd,float b,float r2,mat3 M,vec3 E,vec3 A,vec3 B,vec3 C,vec3 P,vec4 S,out float ok){float top=1.+uH.y;if(r2>top*top||b>0.){ok=1.;return texture(t,clamp(at(ro+rd*max(-b,.25),E,A,B,C,P),vec2(1.),S.zw-1.)/S.xy);}\n' +
    ' float h=uH.x;vec2 u;for(int i=0;i<4;i++){float R=1.+h,q=R*R-r2;vec3 p=ro+rd*(q>0.?-b-sqrt(q):-b);u=on((uM*p)*M,E,A,B,C,P,S,ok);if(uH.y<=uH.x||i==3)break;h=mix(uH.x,uH.y,texture(z,u).r);}return texture(t,u);}\n' +
    'void main(){vec2 px=gl_FragCoord.xy-uP;vec3 off=px.x*uA+px.y*uB,ro=uEye+uO*off,rd=normalize(uC+(1.-uO)*off);float b=dot(ro,rd),r2=dot(ro,ro)-b*b;\n' +
    ' float a,e=0.;vec4 x=get(t0,z0,ro,rd,b,r2,M0,E0,A0,B0,C0,P0,S0,a),y=x;if(uMix>=0.)y=get(t1,z1,ro,rd,b,r2,M1,E1,A1,B1,C1,P1,S1,e);a=(a+.02)*(1.-max(uMix,0.));e=(e+.02)*max(uMix,0.);o=(x*a+y*e)/max(a+e,1e-5);}';
  /* 巨环的放映：光线和环的四个面求交，绕环轴转回底片那一刻，再投到底片的镜头里。
     每张底片先问一句“当时看得见这个点吗”：转头时新露出来的墙，旧底片上没有，就只用新的那张 */
  var RINGWARP_FS = '#version 300 es\nprecision highp float;uniform sampler2D t0,t1;uniform vec3 uE,uR,uU,uF,E0,R0,U0,F0,E1,R1,U1,F1;uniform vec2 uN,uS;uniform float uK,uMix;out vec4 o;\n' +
    'float disc(vec3 e,vec3 d,float z,float w,float m){float t=(z-e.z)/d.z;float r=length(e.xy+d.xy*t);return t>0.&&t<m&&r>9.75-w&&r<12.75+w?t:m;}\n' +
    'float tube(vec3 e,vec3 d,float r,float m){float a=dot(d.xy,d.xy),b=dot(e.xy,d.xy),c=dot(e.xy,e.xy)-r*r,q=b*b-a*c;if(q<0.)return m;q=sqrt(q);float t=(-b-q)/a,z=e.z+d.z*t;if(t>0.&&t<m&&z<0.&&z>-8.3)m=t;t=(-b+q)/a;z=e.z+d.z*t;if(t>0.&&t<m&&z<0.&&z>-8.3)m=t;return m;}\n' +
    'float ray(vec3 e,vec3 d,float w){d.z=abs(d.z)<1e-4?1e-4:d.z;return tube(e,d,12.5+w,tube(e,d,10.-w,disc(e,d,-8.22-w,w,disc(e,d,w*.5,w,1e4))));}\n' +
    'vec4 get(sampler2D t,vec3 p,float hit,vec3 E,vec3 R,vec3 U,vec3 F,float s,out float ok){vec3 v=p-E;float l=length(v),m=ray(E,v/l,hit>.5?0.:.28);ok=hit>.5?1.-smoothstep(.35,.9,abs(m-l)):m>9e3?1.:0.;if(hit>.2){float c=cos(s),n=sin(s);p.xy=vec2(p.x*c-p.y*n,p.x*n+p.y*c);v=p-E;}float z=dot(v,F);return texture(t,clamp(vec2(dot(v,R),dot(v,U))*uK/z*.5+.5,vec2(.001),vec2(.999)));}\n' +
    'void main(){vec2 q=(gl_FragCoord.xy/uN*2.-1.)/uK;vec3 d=normalize(uF+uR*q.x+uU*q.y);float m=ray(uE,d,0.),hit=1.;if(m>9e3){hit=.3;m=tube(uE,d,13.2,m);}if(m>9e3){hit=0.;m=dot(vec3(0.,0.,-4.)-uE,uF)/dot(d,uF);}vec3 p=uE+d*m;\n' +
    ' float a,b=0.;vec4 x=get(t0,p,hit,E0,R0,U0,F0,uS.x,a),y=x;if(uMix>=0.)y=get(t1,p,hit,E1,R1,U1,F1,uS.y,b);a*=1.-max(uMix,0.);b*=max(uMix,.002);vec4 none=hit>.5?length(p.xy)<11.?vec4(.16,.055,.012,1.):vec4(.03,.024,.02,1.):vec4(.05,.024,.008,.0);o=a+b<.001?none:(x*a+y*b)/(a+b);}';
  // 抗锯齿：低空时墙和山脊的边很多，画完再顺一遍边缘；孤零零的一个亮点或暗点也抹掉
  var EDGE_FS = '#version 300 es\nprecision highp float;uniform sampler2D t,tz;layout(location=0) out vec4 o;layout(location=1) out vec4 oh;uniform float ice;float L(vec4 c){return dot(c.rgb,vec3(.299,.587,.114))+c.a*.2;}\n' +
    'void main(){oh=texelFetch(tz,ivec2(gl_FragCoord.xy),0);vec2 z=1./vec2(textureSize(t,0)),u=gl_FragCoord.xy*z;vec4 M=texture(t,u),N=texture(t,u+vec2(0,z.y)),S=texture(t,u-vec2(0,z.y)),E=texture(t,u+vec2(z.x,0)),W=texture(t,u-vec2(z.x,0));float m=L(M),n=L(N),s=L(S),e=L(E),w=L(W),lo=min(min(n,s),min(e,w)),hi=max(max(n,s),max(e,w));\n' +
    // 天王星的细冰缝和站灯只占一两个像素。球内保留局部对比，轮廓仍走原来的抗锯齿。
    ' if(ice>.5&&M.a>.999&&min(min(N.a,S.a),min(E.a,W.a))>.999){vec3 mean=(N.rgb+S.rgb+E.rgb+W.rgb)*.25;float k=.48*(1.-smoothstep(.09,.34,hi-lo));vec3 v=M.rgb+clamp((M.rgb-mean)*k,vec3(-.032),vec3(.032));o=vec4(clamp(v,0.,1.),M.a);return;}\n' +
    ' if(m>hi+.01||m<lo-.01){M=mix(M,(N+S+E+W)*.25,.75);m=L(M);}\n' +
    ' float a=L(texture(t,u+vec2(-z.x,z.y))),b=L(texture(t,u+z)),c=L(texture(t,u-z)),d=L(texture(t,u+vec2(z.x,-z.y)));lo=min(min(lo,m),min(min(a,b),min(c,d)));hi=max(max(hi,m),max(max(a,b),max(c,d)));if(hi-lo<max(.03,hi*.10)){o=M;return;}\n' +
    ' vec2 g=vec2((c+d+2.*s)-(a+b+2.*n),(a+c+2.*w)-(b+d+2.*e));float k=1./(min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03,.008));g=clamp(vec2(g.x,g.y)*k,-6.,6.)*z;vec4 A=.5*(texture(t,u-g/6.)+texture(t,u+g/6.)),B=A*.5+.25*(texture(t,u-g*.5)+texture(t,u+g*.5));float q=L(B);o=q<lo||q>hi?A:B;}';
  var BLUR_FS = '#version 300 es\nprecision highp float;uniform sampler2D t;uniform vec2 d;uniform float hi,s;out vec4 o;void main(){vec2 p=gl_FragCoord.xy*d.xy*0.;vec2 z=1./vec2(textureSize(t,0));vec2 u=gl_FragCoord.xy*z*s;vec4 a=vec4(0);float w=0.;for(int i=-7;i<=7;i++){float g=exp(-float(i*i)/18.);vec4 c=texture(t,u+d*z*float(i));if(hi>0.){float m=max(c.r,max(c.g,c.b));c.rgb*=smoothstep(.55,1.3,m);}a+=c*g;w+=g;}o=a/w;}';
  var MIX_FS = '#version 300 es\nprecision highp float;uniform sampler2D t,b1,b2;uniform float n;out vec4 o;vec3 tone(vec3 c){c=max(c,0.);c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}void main(){vec2 u=gl_FragCoord.xy/n;vec4 c=texture(t,u);vec3 g=texture(b1,u).rgb*.13+texture(b2,u).rgb*.10;vec3 v=tone(c.rgb+g);float a=max(c.a,max(v.r,max(v.g,v.b)));o=vec4(min(v,vec3(a)),a);}';

  /* ---------------- 飞船：真的立体模型（Pioneer 的 Malabar，见 img/voyage/CREDITS.txt），每帧按朝向现画，转身是连续的 */
  var SHIP_VS = '#version 300 es\nprecision highp float;layout(location=0) in vec4 aP;layout(location=1) in vec2 aU;uniform mat3 uB;uniform vec3 uE,uR,uU,uF,uO;uniform float uK,uA,uFlat;uniform vec3 uSr,uSu,uSf;out vec3 vP,vS;out vec2 vU;flat out float vM;\n' +
    'void main(){vec3 p=uB*(aP.xyz*40.-uO)+uO;vP=p;vU=aU;vM=floor(aP.w*32767.+.5);vec3 q=p-uO;vS=vec3(dot(q,uSr),dot(q,uSu),dot(q,uSf))/46.;if(uFlat>.5){gl_Position=vec4(vS,1.);return;}vec3 d=p-uE;float z=dot(d,uF);gl_Position=vec4(dot(d,uR)*uK,dot(d,uU)*uK*uA,(z-122.)/60.*z,z);}';
  var SHIP_FS = '#version 300 es\nprecision highp float;precision highp sampler2DShadow;in vec3 vP,vS;in vec2 vU;flat in float vM;uniform sampler2D tS;uniform sampler2DShadow tD;uniform mat3 uB;uniform vec3 uE,uL0,uL1,uL2,uO;uniform float uFlat,uTh,uT;out vec4 o;\n' +
    'vec3 tone(vec3 c){c=max(c,0.);c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}\n' +
    'void main(){if(uFlat>.5){o=vec4(1);return;}if(vM>.5){o=vec4(tone(vM>1.5?vec3(.55,.85,1)*(1.+3.5*uTh):vec3(.10,.42,1)*(.8+2.2*uTh)),1.);return;}\n' +
    ' vec2 u=vec2(vU.x,1.-vU.y);vec3 al=texture(tS,vec2(u.x*.5,u.y*.6666667)).rgb,nt=texture(tS,vec2(.5+u.x*.5,u.y*.6666667)).rgb,em=texture(tS,vec2(u.x*.25,.6666667+u.y*.3333333)).rgb,mr=texture(tS,vec2(.25+u.x*.25,.6666667+u.y*.3333333)).rgb;al*=al;em*=em*2.4;vec3 n=normalize(uB*(nt*2.-1.)),v=normalize(uE-vP);if(dot(n,v)<0.)n=normalize(n-v*dot(n,v)*1.02);float ao=mr.b,me=mr.r,ro=clamp(mr.g,.2,1.);\n' +
    ' float nl=max(dot(n,uL0),0.),sh=0.;vec3 sp=vS*.5+.5;sp.z-=.0025+.004*(1.-nl);for(int i=0;i<9;i++)sh+=texture(tD,sp+vec3(float(i%3)-1.,float(i/3)-1.,0.)*.0011);sh/=9.;\n' +
    ' vec3 f0=mix(vec3(.04),al,me),df=al*(1.-me)/3.14159,col=vec3(0);vec3 Ls[3]=vec3[3](uL0,uL1,uL2);vec3 Cs[3]=vec3[3](vec3(1,.74,.52)*11.*sh,vec3(.20,.42,.54)*1.15*(.4+.6*ao),vec3(.46,.52,.58)*.95*ao);\n' +
    ' for(int i=0;i<3;i++){vec3 h=normalize(Ls[i]+v);float l=max(dot(n,Ls[i]),0.),nh=max(dot(n,h),0.),nv=max(dot(n,v),.05),a=ro*ro,a2=a*a,D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.)),k=(ro+1.)*(ro+1.)/8.,G=1./((l*(1.-k)+k)*(nv*(1.-k)+k)*4.);vec3 F=f0+(1.-f0)*pow(1.-max(dot(h,v),0.),5.);col+=(df+D*G*F)*l*Cs[i];}\n' +
    ' vec3 r=reflect(-v,n);vec3 ev=vec3(1,.55,.28)*1.3*pow(max(dot(r,uL0),0.),3.)+vec3(.06,.15,.20)*pow(max(dot(r,uL1),0.),2.)+vec3(.012,.018,.022);col+=ev*(f0+.04*pow(1.-max(dot(n,v),0.),4.))*ao*(1.2-ro);\n' +
    ' vec3 q=transpose(uB)*(vP-uO)+uO;for(int i=0;i<3;i++){vec3 c=(i==0?vec3(-12.9,-26.5,1.4):i==1?vec3(12.9,-26.5,1.4):vec3(0,-29.5,4.4))-q;float d2=dot(c,c)+2.;col+=al*(1.-me*.5)*vec3(.20,.55,1)*max(dot(transpose(uB)*n,c)/sqrt(d2),0.)*(i==2?9.:24.)*(.35+1.5*uTh)/d2;}\n' +
    ' o=vec4(tone(col*ao*1.05+al*vec3(.010,.013,.015)*ao+em*(1.+.10*sin(uT*1.7+vP.y*.4))),1.);}';
  var COPY_FS = '#version 300 es\nprecision highp float;uniform sampler2D t;out vec4 o;void main(){o=texelFetch(t,ivec2(gl_FragCoord.xy),0);}';

  // ---------------------------------------------------------------- 每颗星的光、大气和降落点
  /*
   * ax 自转轴，h 起伏的最低最高处，sun / sc / si 太阳的方向、颜色、亮度，fill / fc 背光面的冷光，amb 环境光，atm 大气厚度，beta / haze 大气的颜色，
   * land：读文章时降到低空的镜头。site = 从星球上哪里开始飞 [纬度, 经度, 往哪飞]，alt 离地多高（半径的倍数），hy 地平线在屏幕多高（手机竖屏再高 .12，不然会被正文卡片挡住），f 焦距，roll 地平线倾斜。
   */
  var DIR = '/img/voyage/', RAD = Math.PI / 180;
  function unit(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
  function dot(u, v) { return u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function blend(a, b, t) { return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }
  function times(v, k) { return [v[0] * k, v[1] * k, v[2] * k]; }
  function sum(a, x, b, y) { return [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y]; }
  function tilt(t, r) { return [Math.cos(t) * Math.sin(r), -Math.sin(t), Math.cos(t) * Math.cos(r)]; }
  function turnAbout(k, a, v) { var c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c); return [v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d, v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d, v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d]; }
  // 朝向用四元数插值：从停靠到低空，星球只转最短的那一段
  function quat(m) {
    var t = m[0] + m[4] + m[8], s; if (t > 0) { s = Math.sqrt(t + 1) * 2; return [(m[5] - m[7]) / s, (m[6] - m[2]) / s, (m[1] - m[3]) / s, s / 4]; }
    if (m[0] > m[4] && m[0] > m[8]) { s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; return [s / 4, (m[3] + m[1]) / s, (m[6] + m[2]) / s, (m[5] - m[7]) / s]; }
    if (m[4] > m[8]) { s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; return [(m[3] + m[1]) / s, s / 4, (m[7] + m[5]) / s, (m[6] - m[2]) / s]; }
    s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; return [(m[6] + m[2]) / s, (m[7] + m[5]) / s, s / 4, (m[1] - m[3]) / s];
  }
  function unquat(q) { var x = q[0], y = q[1], z = q[2], w = q[3]; return [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]; }
  function slerp(a, b, t, was) { // was：上一帧走的是哪一边，中途不换边
    var c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = was.side || (c < 0 ? -1 : 1), o = Math.acos(Math.max(-1, Math.min(1, c * s))), n = Math.sin(o), u = n < 1e-4 ? 1 - t : Math.sin((1 - t) * o) / n, v = n < 1e-4 ? t : Math.sin(t * o) / n; was.side = s; return a.map(function (x, i) { return x * u + b[i] * v * s; });
  }
  var SKY = {
    earth: { defs: ['SEA', 'CLOUDS'], dusk: [1, .76, .58], ax: [0, 0, 1], kind: 'ROCK', h: [-0.001, 0.0575], sun: [.86, -.34, .38], sc: [1, .93, .84], si: 2.9, fill: [-.93, -.30, -.12], fc: [.020, .075, .095], amb: [.004, .008, .011], atm: .012, beta: [.045, .12, .30], haze: [.03, .035, .04], relief: .8, flow: .05, cloud: .020, emi: 3, land: { site: [4, -85, 20], at: [.10, .10], alt: .34, head: 0, hy: .42, f: .95, roll: -8}}, 
    moon: { defs: ['WAVE', 'PITS'], dusk: [1, .86, .74], ax: [0, 0, 1], kind: 'ROCK', h: [-0.2445, 0.0671], sun: [.86, -.30, .36], sc: [1, .86, .70], si: 3.0, fill: [-.93, -.30, -.12], fc: [.020, .085, .105], amb: [.003, .007, .009], atm: .006, beta: [.004, .010, .013], haze: [.002, .004, .005], relief: 1, emi: 3, ringN:  unit([Math.cos(.16) * Math.cos(-1.02), Math.cos(.16) * Math.sin(-1.02), Math.sin(.16)]), land: { site: [-26, -62, 0], at: [.10, .10], alt: .52, head: 0, hy: .42, f: .95, roll: -7, tall: .7}}, 
    mars: { ring: [1.31, 1.59, 0, 0], ra: [.03, .03, .04, .04, .05, .05, .05, .06, .07, .09, .11, .13, .16, .58, .89, .99, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, .99, .99, .99, .99, .99, .99, .99, .98, .96, .75, .38, .13, .11, .09, .07, .06, .05, .05, .04], defs: ['SAND'], ax: tilt(.30, .34), kind: 'ROCK', h: [-0.1085, 0.2398], sun: [.86, -.32, .38], sc: [1, .78, .62], si: 2.7, fill: [-.93, -.30, -.12], fc: [.045, .060, .085], amb: [.007, .005, .005], atm: .011, beta: [.10, .055, .030], haze: [.09, .040, .018], relief: 1, emi: 3, land: { site: [-25, -70, -30], at: [.10, .10], alt: .34, head: 0, hy: .42, f: .95, roll: -8}}, 
    uranus: { defs: ['CYAN', 'PULSE'], dusk: [.9, .75, .6], ax: unit([.93, -.27, .26]), kind: 'ROCK', h: [-0.0563, 0.2367], sun: [.84, -.36, .40], sc: [1, .93, .84], si: 2.3, fill: [-.93, -.30, -.12], fc: [.012, .070, .085], amb: [.003, .008, .010], atm: .012, beta: [.020, .11, .13], haze: [.012, .04, .045], relief: .7, emi: 3, land: { site: [-6, -75, 20], at: [.10, .10], alt: .34, head: 0, hy: .42, f: .95, roll: -8}}, 
    pluto: { defs: ['PITS'], dusk: [1, .72, .52], ax: [0, 0, 1], kind: 'ROCK', h: [-0.0464, 0.0554], sun: [.34, .10, .93], sc: [1, .90, .78], si: 3.2, fill: [-.93, -.30, -.12], fc: [.020, .070, .095], amb: [.004, .006, .008], atm: .014, beta: [.025, .050, .095], haze: [.012, .018, .026], relief: 1, emi: 3, land: { site: [-14, -84, 20], at: [.10, .30], alt: .34, head: 0, hy: .42, f: .95, roll: -7}}, 
    ice: { dusk: [1, .86, .74], ax: [0, 0, 1], kind: 'ROCK', h: [-0.0293, 0.2608], sun: [.80, -.50, .34], sc: [1, .86, .70], si: 3.0, fill: [-.93, -.30, -.12], fc: [.035, .060, .095], amb: [.004, .006, .009], atm: .008, beta: [.010, .022, .036], haze: [.004, .006, .009], relief: 1, emi: 3, land: { site: [10, -90, 0], at: [-.3, .0], alt: .4, head: 10, hy: .42, f: .95, roll: -7}}, 
    saturn: { ring: [1.2, 2.03, 0, 0], ra: [.06, .13, .16, .19, .24, .27, .26, .25, .28, .29, .27, .28, .25, .31, .46, .84, .93, .93, .9, .9, .89, .88, .89, .89, .89, .87, .86, .87, .9, .94, .94, .93, .93, .92, .92, .93, .95, .93, .92, .89, .55, .94, 1.0, 1.0, .97, .32, .55, .64, .65, .64, .68, .68, .7, .69, .63, .6, .42, .48, .64, .66, .58, .27, .1, .47, .02], ax: tilt(.25, -.40), kind: 'GAS', sun: [.80, -.40, .44], sc: [1, .86, .68], si: 1.35, fill: [-.93, -.30, -.12], fc: [.016, .024, .034], amb: [.002, .0025, .004], atm: .009, beta: [.045, .040, .036], haze: [.05, .032, .016], relief: .55, flow: .06, land: { site: [-30, -60, 0], at: [.10, .10], alt: .34, head: 0, hy: .42, f: .95, roll: -6}}, 
    neptune: { ax: [0, 0, 1], kind: 'GAS', sun: [.80, -.46, .34], sc: [.92, .96, 1], si: 1.9, fill: [-.93, -.30, -.12], fc: [.012, .026, .060], amb: [.0015, .003, .008], atm: .010, beta: [.020, .050, .130], haze: [.012, .022, .040], relief: .9, flow: .09, land: { site: [-15, -92, 46], at: [.10, .10], alt: .50, head: 0, hy: .42, f: .95, roll: -9}}, 
    jupiter: { ax: [0, 0, 1], kind: 'GAS', sun: [.84, -.42, .34], sc: [1, .80, .60], si: 1.45, fill: [-.93, -.30, -.12], fc: [.016, .024, .038], amb: [.002, .0025, .004], atm: .0065, beta: [.030, .030, .034], haze: [.030, .017, .009], relief: 1, flow: .07, land: { site: [-34, -100, 40], at: [.10, .10], alt: .34, head: 0, hy: .42, f: .95, roll: -9}}
  };
  SKY.saturn.hoop = { a: [Math.cos(-.40), 0, -Math.sin(-.40)], b: [Math.sin(-.40) * Math.sin(.25), Math.cos(.25), Math.cos(-.40) * Math.sin(.25)], w: 41.2 }; ['mars', 'saturn'].forEach(function (k) { SKY[k].ringN = SKY[k].ax; });
  function view(id, o) { // 镜头和光 → 着色器的参数
    var q = SKY[id], C = o.C, L = o.land || 0, g = q.land, P, T, back = function (v) { return turnAbout(q.ax, -(o.spin || 0) * RAD, v); }, m = [].concat(back(C[0]), back(C[1]), back(C[2])), see = function (v) { return [dot(v, C[0]), dot(v, C[1]), dot(v, C[2])]; }, mem = q.mem || (q.mem = {});
    if (L) {
      P = unit([g.at[0], g.at[1], Math.sqrt(1 - g.at[0] * g.at[0] - g.at[1] * g.at[1])]); T = cross(P, unit(cross([0, 1, 0], P)));
      var N = cross(T, P), a = g.site[0] * RAD, b = g.site[1] * RAD, c = g.site[2] * RAD, f = (o.fly || 0) * RAD, s0 = [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)], east = unit(cross([0, 0, 1], s0)), h0 = sum(cross(s0, east), Math.cos(c), east, Math.sin(c)), s1 = sum(s0, Math.cos(f), h0, Math.sin(f)), h1 = sum(h0, Math.cos(f), s0, -Math.sin(f)), c1 = cross(h1, s1), m1 = [], i, k;
      for (i = 0; i < 3; i += 1) { for (k = 0; k < 3; k += 1) { m1[i * 3 + k] = s1[k] * P[i] + h1[k] * T[i] + c1[k] * N[i]; } }
      m = L >= 1 ? m1 : unquat(slerp(quat(m), quat(m1), L < .8 ? L * L * (3 - 2 * L / .8) / .64 : 1, mem));
    } else { mem.side = 0; }
    var here = function (v) { return [0, 1, 2].map(function (i) { return m[i * 3] * v[0] + m[i * 3 + 1] * v[1] + m[i * 3 + 2] * v[2]; }); }, tall = mix(1, g ? g.tall || .6 : 1, L); // 低空时把起伏压低一点，悬崖不会拉花
    var u = { uM: m, uSun: unit(g && g.sun && L ? blend(see(unit(q.sun)), g.sun, L) : see(unit(q.sun))), uSunC: times(q.sc, q.si), uFill: unit(see(unit(q.fill))), uFillC: q.fc, uAmb: q.amb, uBeta: q.beta, uHaze: q.haze, uAtm: q.atm, uT: o.t || 0, uRelief: q.relief, uFlow: q.flow || 0, uSeed: 3.1, uEmi: q.emi || 3, uFar: o.far ? 1 : 0, uLand: L, uCloud: q.cloud || 0, uH: [(q.h || [0, 0])[0] * tall, (q.h || [0, 0])[1] * tall], uRing: q.ring || [0, 0, 0, 0], uRingN: q.ringN ? here(q.ringN) : [0, 0, 1], uDusk: q.dusk || [1, .5, .28], uNight: q.night || 0, uTint: q.tint || [.8, .86, .92], uHoop: 0, uHoopX: [0, 0, 0], uHoopY: [0, 0, 0] };
    if (q.hoop && L) { var tw = (o.spin || 0) * RAD, z = 10 / q.hoop.w; u.uHoopX = times(here(turnAbout(q.ax, tw, q.hoop.a)), z); u.uHoopY = times(here(turnAbout(q.ax, tw, q.hoop.b)), z); u.uHoop = Math.min(1, L * 3); }
    if (!L) { u.uO = 1; u.uEye = [0, 0, 4]; u.uA = [1 / o.R, 0, 0]; u.uB = [0, 1 / o.R, 0]; u.uC = [0, 0, -1]; u.uP = [o.cx, o.cy]; u.uPx = 1 / o.R; return u; }
    /* 停靠时相当于在 60 倍半径外用长焦看；降落 = 距离和焦距一起按对数往下走，同一个镜头从头连到尾。
       镜头朝哪由地平线定：地平线（一开始是星球的上沿）在画面上的位置从停靠时的位置平稳移到低空时的位置，星球不会跑出画面 */
    var far = 60, d = Math.exp(mix(Math.log(far - 1), Math.log(g.alt), L)) + 1, F = Math.exp(mix(Math.log(o.R * Math.sqrt(far * far - 1)), Math.log(g.f * o.H), L)), dir = unit(blend([0, 0, 1], P, L)), t = unit(sum([0, 1, 0], 1, dir, -dir[1]));
    var th = Math.asin(1 / d) - Math.atan(mix(o.R, (.5 - (o.W < o.H * .8 ? g.hy - .12 : g.hy)) * o.H, L) / F), fw = sum(t, Math.sin(th), dir, -Math.cos(th)), up = turnAbout(fw, (g.roll || 0) * RAD * L, sum(t, Math.cos(th), dir, Math.sin(th)));
    u.uO = 0; u.uEye = times(dir, d); u.uA = times(cross(fw, up), 1 / F); u.uB = times(up, 1 / F); u.uC = fw; u.uP = [mix(o.cx, o.W * (o.W < o.H * .8 ? .5 : g.hx || .5), L), mix(o.cy, o.H / 2, L) - (o.sink || 0) * o.H * L]; u.uPx = 1 / F; return u;
  }
  // 巨环的镜头：透视，离环心 46，和 ring.py 一致。turn：绕行时怎么转
  var RINGCAM = { c: [.601815, 0, .798636], rt: [-.774913, -.241922, .583939], up: [.193207, -.970296, -.145592] };
  var RINGSUN = (function () { var q = RINGCAM, S = [[.35, -.75, -.55], [-.75, .35, -.5], [.85, -.1, -.35], [-.2, .9, -.3]].map(function (s) { return unit([0, 1, 2].map(function (i) { return -(q.rt[i] * s[0] + q.up[i] * s[1] + q.c[i] * s[2]); })); }), c = [[1, .42, .14, 1.6], [1, .45, .16, .9], [.08, .50, .62, 1.3], [.07, .36, .46, .6]].map(function (c) { return times(c, c[3] / Math.PI * 1.6); }); return { L: [].concat.apply([], S), c: [].concat.apply([], c) }; }());
  function ringView(o) {
    var q = RINGCAM, e = o.lift * RAD, z = o.a * RAD, turn = function (v) { return turnAbout(q.up, z, turnAbout(q.rt, e, v)); }, C = turn(sum(q.c, 46, q.rt, -.9));
    return { e: [C[0], C[1], C[2] - 1.6], r: turn(q.rt), u: turn(q.up), f: turn(times(q.c, -1)), k: 2 * 46 / 36.5, spin: o.spin * RAD, t: o.t, L: RINGSUN.L, Lc: RINGSUN.c, core: [0, 1, 2].map(function (i) { return (i === 2 ? -4.51 : 0) + q.rt[i] * 1.5 - q.up[i] * 2.5; }) };
  }

  function create(opt) {
    opt = opt || {};
    var cv = document.createElement('canvas'), gl = null, dead = false;
    try { gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !opt.force, preserveDrawingBuffer: false }); } catch (e) { /* 没有就算了 */ }
    if (!gl) { return null; }
    var big = gl.getParameter(gl.MAX_TEXTURE_SIZE), aniso = gl.getExtension('EXT_texture_filter_anisotropic'), para = gl.getExtension('KHR_parallel_shader_compile');
    if (big < 8192) { return null; }
    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); dead = true; if (api.onlost) { api.onlost(); } });
    var vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    function shader(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
    function program(fs, vs) {
      var p = gl.createProgram(), v = shader(gl.VERTEX_SHADER, vs || FACE_VS), f = shader(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
      var q = { p: p, u: {}, ok: null, done: function () { return q.ok !== null || !para || !!gl.getProgramParameter(p, para.COMPLETION_STATUS_KHR); } }; q.check = function () { // 晚一点再查结果，编译在驱动里并行做，不卡页面
        if (q.ok === null) { q.ok = !!gl.getProgramParameter(p, gl.LINK_STATUS); if (!q.ok) { api.error = (gl.getShaderInfoLog(v) || '') + (gl.getShaderInfoLog(f) || '') + (gl.getProgramInfoLog(p) || ''); if (window.console) { console.warn('[voyage] 着色器没编译过', api.error); } } else { for (var i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i += 1) { var a = gl.getActiveUniform(p, i); q.u[a.name] = gl.getUniformLocation(p, a.name); } } } return q.ok;
      }; return q;
    }
    var fbo = gl.createFramebuffer(), merges = {}, progs = {}, stars = {};
    function draw3(q) { gl.useProgram(q.p); }
    // 噪声：显卡自己算，一层一层画进三维贴图
    var noise = gl.createTexture(); (function () {
      var q = program(NOISE_FS); if (!q.check()) { dead = true; return; } gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, noise); gl.texStorage3D(gl.TEXTURE_3D, 7, gl.RGBA8, 64, 64, 64); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, 64, 64); draw3(q);
      for (var z = 0; z < 64; z += 1) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, noise, 0, z); gl.uniform1f(q.u.z, z); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.generateMipmap(gl.TEXTURE_3D); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); ['S', 'T', 'R'].forEach(function (a) { gl.texParameteri(gl.TEXTURE_3D, gl['TEXTURE_WRAP_' + a], gl.REPEAT); });
      gl.deleteProgram(q.p);
    }());
    function cubeTex(n, f) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.floor(Math.log2(n)) + 1, f || gl.RGBA8, n, n); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR); if (aniso) { gl.texParameterf(gl.TEXTURE_CUBE_MAP, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); } return t; }
    function flat(im, grey, mips) { // 分条上传，条与条之间让出主线程，大图也不会卡一下
      var t = gl.createTexture(), w = im.width, h = im.height, step = Math.max(64, Math.floor(1.6e6 / w)), y = 0; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, grey ? gl.R8 : gl.RGBA8, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); ['WRAP_S', 'WRAP_T'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE); }); if (mips && aniso) { gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
      function next() {
        if (dead) { return t; } var n = Math.min(step, h - y); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, n, grey ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, im); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); y += n;
        if (y < h) { return rest().then(next); } if (mips) { gl.generateMipmap(gl.TEXTURE_2D); } im.close(); return t;
      }
      return Promise.resolve(next());
    }
    function bake(kind, n, out, A, B, rects, N) { // 把一张平铺的贴面转进立方体贴图
      var q = merges[kind] || (merges[kind] = program(MERGE_FS.replace('precision highp float;', 'precision highp float;\n#define ' + kind + '\n'))); if (!q.check()) { return false; }
      draw3(q); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A || B); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B || A); gl.uniform1i(q.u.a, 0); gl.uniform1i(q.u.b, 1); gl.uniform1f(q.u.n, N); ['ra', 'rb', 'rc', 'rd', 're'].forEach(function (k) { if (q.u[k]) { gl.uniform4fv(q.u[k], rects[k] || [0, 0, 0, 1]); } });
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, n, n); for (var f = 0; f < 6; f += 1) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, out, 0); gl.uniform2i(q.u.f, f, n); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, out); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); return true;
    }
    function get(url) { return (opt.before ? opt.before() : Promise.resolve()).then(function () { return window.fetch(url); }).then(function (r) { if (!r.ok) { throw new Error(url); } return r; }); } // opt.before：下载前要等的事（网页文件优先）
    function grab(url) { return get(url).then(function (r) { return r.blob(); }).then(function (b) { return window.createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }); }
    function rest() { return new Promise(function (ok) { (window.requestIdleCallback || window.setTimeout)(ok, window.requestIdleCallback ? { timeout: 120 } : 16); }); }
    /* 取一颗星的贴面。lv：0 = 每面 512，1 = 1024，2 = 2048。先到的先用，更大的到了再换上 */
    function load(id, lv) {
      if (id === 'ring') { return loadRing(lv); } if (SKY[id] && SKY[id].song) { return grow(id, lv); } if (id === 'ship') { return loadShip(lv); }
      var k = SKY[id], gas = k.kind === 'GAS', s = stars[id] || (stars[id] = { id: id, tex: {}, N: 0, wait: {}, at: 0 }), N = 512 << lv; if (dead || s.N >= N || s.wait[N]) { return s.wait[N] || Promise.resolve(s); }
      var key = k.kind + (k.defs || []).join(); s.q = progs[key] || (progs[key] = program('#version 300 es\n#define ' + k.kind + '\n' + (k.defs || []).map(function (d) { return '#define ' + d + '\n'; }).join('') + GLOBE_FS));
      var P = N + N / 32, h = N / 2, p2 = h + h / 32, x = lv ? '' : '-s', url = function (f) { return DIR + id + f; }, once = function (name, f) { return !s.tex[name] && f ? grab(url(f)) : null; };
      s.wait[N] = Promise.all([grab(url(lv > 1 ? '-2.avif' : gas ? '-1' + x + '.webp' : '-c' + x + '.webp')), gas ? null : grab(url(lv > 1 ? '-2n.avif' : '-g' + x + '.webp')), gas || lv < 2 ? null : grab(url('-2h.webp')), once('flow', gas || k.cloud ? '-f.webp' : ''), once('cloud', k.cloud ? '-k.webp' : ''), once('hoop', k.hoop ? '-h.webp' : '')]).then(function (im) {
        if (stars[id] !== s || dead) { im.forEach(function (m) { if (m) { m.close(); } }); return s; } var T = {}, A, B, H;
        return flat(im[0]).then(function (t) { A = t; return im[1] ? flat(im[1], lv < 2) : null; }).then(function (t) { B = t; return im[2] ? flat(im[2], true) : null; }).then(function (t) {
          H = t; T.C = cubeTex(N); bake('COLOR', N, T.C, A, B, { ra: [0, 0, N, 3], rb: B && !H ? [0, 2 * P, N, 3] : [0, 0, 0, 1], re: [H ? 1 : 0, 0, 0, 0] }, N); return rest();
        }).then(function () {
          if (B) { var q = N / 2; T.G = cubeTex(N); if (H) { bake('GEO', N, T.G, B, H, { ra: [0, 0, N, 3], rb: [0, 0, h, 3], rc: [0, 0, h, 3], re: [1, 0, 0, 0] }, N); } else { bake('GEO', N, T.G, null, B, { ra: [0, 0, N, 3], rb: [0, 4 * P, h, 6], rc: [0, 4 * P + p2, h, 6] }, N); } T.U = cubeTex(q, gl.R8); bake('HUE', q, T.U, null, H || B, { rd: H ? [0, 2 * p2, h, 3] : [0, 4 * P + 2 * p2, h, 6] }, N); gl.deleteTexture(B); if (H) { gl.deleteTexture(H); } } gl.deleteTexture(A); return rest();
        }).then(function () {
          gl.activeTexture(gl.TEXTURE0); [[3, 'flow'], [4, 'cloud']].forEach(function (k) { var m = im[k[0]], t; if (!m) { return; } var n = m.width, y; t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); for (y = 0; y < 6; y += 1) { gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y * n); gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + y, 0, k[1] === 'flow' ? gl.RGBA8 : gl.R8, n, n, 0, k[1] === 'flow' ? gl.RGBA : gl.RED, gl.UNSIGNED_BYTE, m); } gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); m.close(); s.tex[k[1]] = t; });
          if (k.ra && !s.tex.ra) { var ra = new Uint8Array(k.ra.map(function (v) { return Math.round(v * 255); })), t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ra.length, 1, 0, gl.RED, gl.UNSIGNED_BYTE, ra); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); s.tex.ra = t; }
          return im[5] ? flat(im[5], false, true).then(function (t) { s.tex.hoop = t; }) : null;
        }).then(function () {
          if (s.N > N || stars[id] !== s) { Object.keys(T).forEach(function (k) { gl.deleteTexture(T[k]); }); return s; } // 更大的那份已经先到了
          ['C', 'G', 'U'].forEach(function (k) { if (T[k]) { if (s.tex[k]) { gl.deleteTexture(s.tex[k]); } s.tex[k] = T[k]; } }); s.soft = s.N ? Math.log2(N / s.N) : 0; s.N = N; return s;
        });
      }).catch(function (e) { s.fail = e; return s; });
      return s.wait[N];
    }
    function drop(id) { var s = stars[id]; if (!s) { return; } Object.keys(s.tex).forEach(function (k) { gl.deleteTexture(s.tex[k]); }); delete stars[id]; }
    function size(w, h) { w = Math.ceil(w / 256) * 256; h = Math.ceil(h / 256) * 256; if (cv.width < w || cv.height < h) { cv.width = Math.max(w, cv.width); cv.height = Math.max(h, cv.height); } } // 只放大不缩小，飞行时不会一直重新分配
    function ready(id) { // 贴面到了、着色器也编好了
      if (dead) { return false; } if (id === 'ring') { return !!(hoop && hoop.ready); } if (id === 'ship') { return !!(boat && boat.ready); }
      var s = stars[id]; if (!s || !s.N || !s.q.done()) { return false; } if (!s.q.check()) { fall(); return false; } return true;
    }
    function fall() { dead = true; if (api.onlost) { api.onlost(); } }
    // ---------------- 底片
    /*
     * 完整画一次星球很费显卡，可是星球停着时一秒只转约一度，前后两帧几乎一样，没必要每帧重画。
     * 所以分成两步：
     *   冲洗：按屏幕的满分辨率（有富余还更细一点）把整颗星画到一张贴图上，叫一张底片。一张切成很多小条，分摊到几十帧里画；
     *   放映：每一帧只把底片按星球此刻的朝向、大小和镜头转到位贴上去，几乎不费显卡。
     * 手上总有两张底片在慢慢叠化，第三张在后台冲洗，所以云在流、灯在闪、光影在变，画面不会一跳一跳。
     * 冲洗的速度按显卡的快慢自动调（spend）：慢的机器只是换底片换得慢一点，清晰度和流畅度都不变。
     */
    var sets = {}, meter = { cost: 14, left: 0, at: -1, sets: 1, seen: 0, moving: false, hot: false, q: [], fps: 60, late: 0 }, timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), warpQ = program(WARP_FS), warpR = program(RINGWARP_FS), edgeQ = program(EDGE_FS); // cost：画一百万个像素大约几毫秒
    function warm() { if (dead || !warpQ.done() || !warpR.done() || !edgeQ.done()) { return false; } if (!warpQ.check() || !warpR.check() || !edgeQ.check()) { fall(); return false; } return true; }
    function frame(now) { // 新的一帧：算一下这帧能花多少像素
      if (now === meter.at) { return; } var gap = now - meter.at; meter.previous = meter.at; meter.moving = meter.hot; meter.hot = false; meter.sets = Math.max(1, meter.seen); meter.seen = 0; meter.at = now; if (gap > 0 && gap < .2) { meter.fps += (1 / gap - meter.fps) * .05; }
      while (meter.q.length && gl.getQueryParameter(meter.q[0].q, gl.QUERY_RESULT_AVAILABLE)) { var r = meter.q.shift(), ms = gl.getQueryParameter(r.q, gl.QUERY_RESULT) / 1e6; if (!gl.getParameter(timer.GPU_DISJOINT_EXT) && ms > 0 && r.n > 1500) { var c = clamp(ms / r.n * 1e6, .3, 900); meter.cost += (c - meter.cost) * (c > meter.cost ? .35 : .12); meter.known = true; } gl.deleteQuery(r.q); }
      meter.left = spend() * 1e6;
    }
    function spend() { return (meter.moving ? 3.2 : 2.2) / meter.cost * (1 - .6 * meter.late); } // 这一帧最多画多少（百万像素）。late：0–1，帧率跟不上时先让路
    function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
    function film(w, h, plain) { // 一张空底片：颜色一张，高度一张（plain：不要高度）
      var f = { w: w, h: h, f: gl.createFramebuffer() }, sheet = function (kind, at) { var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, kind, w, h); ['MIN_FILTER', 'MAG_FILTER'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.LINEAR); }); ['WRAP_S', 'WRAP_T'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE); }); gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, t, 0); return t; };
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.f); f.t = sheet(gl.RGBA8, gl.COLOR_ATTACHMENT0); if (!plain) { f.z = sheet(gl.R8, gl.COLOR_ATTACHMENT1); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); } return f;
    }
    function burn(f) { if (f) { gl.deleteTexture(f.t); if (f.z) { gl.deleteTexture(f.z); } gl.deleteFramebuffer(f.f); } }
    function blank(S, w, h) { // 从用过的里面挑一张够大的，没有才新建：飞行时大小一直在变，不反复申请显存
      w = Math.ceil(w); h = Math.ceil(h); var i, best = -1; for (i = 0; i < S.bin.length; i += 1) { var f = S.bin[i]; if (f.w >= w && f.h >= h && f.w * f.h < 12 * w * h + 4e5 && (best < 0 || f.w * f.h < S.bin[best].w * S.bin[best].h)) { best = i; } } if (best >= 0) { return S.bin.splice(best, 1)[0]; }
      if (S.bin.length > 1) { burn(S.bin.shift()); } return film(Math.ceil(w / 64) * 64, Math.ceil(h / 64) * 64);
    }
    function lose(id) { var S = sets[id]; if (!S) { return; } delete sets[id]; if (S.firstSync) { gl.deleteSync(S.firstSync); } S.bin.forEach(burn); [S.a, S.b, S.c].forEach(function (p) { if (p) { burn(p.film); } }); }
    function follow(S, o, now) { // 记下镜头和大小变得多快，下一张底片按“叠到最实的那一刻”的姿势来画
      var w = S.was, dt = w ? now - w.now : 0; S.seen = now; if (w && dt > .3) { S.v = null; } if (dt > .0005 && dt <= .3) {
        var v = S.v || (S.v = { a: 0, spin: 0, R: 0, land: 0, fly: 0, lift: 0 }), k = 1 - Math.exp(-dt * 22), f = function (key, d) { v[key] += (clamp(d / dt, -220, 220) - v[key]) * k; }; f('a', o.a - w.a); f('spin', o.spin - w.spin); f('R', Math.log(o.R / w.R)); f('land', (o.land || 0) - (w.land || 0)); f('fly', (o.fly || 0) - (w.fly || 0));
      }
      S.was = { now: now, a: o.a, spin: o.spin, R: o.R, land: o.land, fly: o.fly }; var u = S.v; S.fast = u ? Math.max(Math.abs(u.a) / 9, Math.abs(u.R) / .16, Math.abs(u.land) / .08) : 0; if (S.fast > 1) { meter.hot = true; }
    }
    function ahead(S, o, d) { // d 秒以后的姿势
      var v = S.v, q = Object.assign({}, o); if (!v) { return q; } q.a = clamp(o.a + clamp(v.a * d, -16, 16), -83, 83); q.spin = o.spin + v.spin * d; q.R = o.R * Math.exp(clamp(v.R * d, -.5, .5)); q.land = clamp((o.land || 0) + v.land * d, 0, 1); q.fly = (o.fly || 0) + v.fly * d; q.t = o.t + d; if (o.land === 0 && v.land <= 0) { q.land = 0; } return q;
    }
    function turnover(S, now) { // 叠化完了就往前翻一张
      // 更清晰的底片已完成时，尽快结束两张旧底片间的过渡。保留当前混合比例，避免闪帧。
      var clearer = S.c && S.c.done && S.b && S.b.o && S.c.o &&
        (S.c.N > S.b.N || S.c.o.R > S.b.o.R * 1.25);
      if (S.b && (S.fast > 1 || clearer) && S.D > .1) {
        var k = clamp((now - S.t0) / S.D, 0, 1);
        S.D = .1; S.t0 = now - k * S.D;
      }
      if (S.b && now - S.t0 >= S.D) { S.bin.push(S.a.film); S.a = S.b; S.b = null; }
      if (S.c && S.c.done && !S.b) {
        if (S.a) {
          S.b = S.c; S.t0 = now; S.D = S.gap;
          // 高清底片就绪后尽快淡出旧图。巨环没有姿态字段 o，沿用原本的时长。
          if (S.a.o && S.b.o && (S.b.o.R > S.a.o.R * 1.25 || S.b.N > S.a.N)) { S.D = Math.min(.16, S.D); }
        } else { S.a = S.c; }
        S.c = null;
      }
    }
    function mixOf(S, now) { return S.b ? clamp((now - S.t0) / S.D, 0, 1) : -1; }

    /* o：{ a: 镜头绕到多少度, spin, t, R, cx, cy: 半径和球心（像素，左下角为原点）, w, h: 画多大, land: 降到低空的程度 0–1, W, H: 整个画面, fly: 低空飞过了多少度, now: 真实时间（秒） }。
       画在画布左下角，返回画布；取用时从 (0, cv.height - h) 开始。底片还没好时返回 null */
    function plan(id, S, o) { // 定下一张底片：多大、什么姿势、分多久画完
      var fast = S.fast > 1, area, gap = fast ? .085 : S.a ? .85 : .30, rate, q, p, land = (o.land || 0) > 0 || S.v && S.v.land > .02; p = ahead(S, o, gap * (S.a ? 2 : 1)); p.land = land ? p.land : 0; p.sink = 0; // 地平线往下沉只是把画面往下移，底片总按没沉的时候画
      var m = land ? .035 * Math.max(o.W, o.H) : p.R * (fast ? .16 : .05), full = 1.17 * p.R, sky = land && SKY[id].ring && SKY[id].hoop ? .5 : 0, box = land ? [0, 0, o.W, o.H] : [Math.min(full, o.cx * p.R / o.R + m), Math.min(full, o.cy * p.R / o.R + m), Math.min(full, (o.w - o.cx) * p.R / o.R + m), Math.min(full, (o.h - o.cy) * p.R / o.R + m)];
      if (land) { area = (o.W + 2 * m) * (o.H * (1 + sky * .4) + 2 * m); } else { box = box.map(function (v) { return Math.max(v, 2); }); area = Math.min((box[0] + box[2]) * (box[1] + box[3]), 3.6 * p.R * p.R); }
      rate = spend() * 1e6 * meter.fps / meter.sets; q = Math.sqrt(rate * gap / area); q = fast ? clamp(q, S.a ? .45 : .3, 1) : clamp(q, land ? .75 : 1, land ? 1 : opt.fine || 1.35); if (p.R * q > 1500 && !land) { q = Math.max(.5, 1500 / p.R); } if (land && o.W * q > 3200) { q = 3200 / o.W; }
      S.gap = clamp(area * q * q / rate, gap, fast ? .30 : 2.6);
      var w = Math.ceil(land ? (o.W + 2 * m) * q : (box[0] + box[2]) * q), h = Math.ceil(land ? (o.H * (1 + sky) + 2 * m) * q : (box[1] + box[3]) * q); w = Math.min(w, big); h = Math.min(h, big);
      p.R *= q; p.cx = land ? o.cx * q : box[0] * q; p.cy = land ? o.cy * q : box[1] * q; p.W = o.W * q; p.H = o.H * q; p.C = opt.camera(p.a); p.far = p.R < 150; var u = view(id, p); if (land) { u.uP = [u.uP[0] + m * q, u.uP[1] + m * q]; } // 冰面细裂纹在第二次投影时还会做一次线性采样，停靠时保留更细的一级。
      u.uLod = id === 'uranus' && !fast && !land ? -.42 : 0;
      return { o: p, N: S.N, u: u, w: w, h: h, y: 0, n: 0, film: blank(S, w, h), rows: land ? null : p.R * 1.06, cy: p.cy, cx: p.cx, start: o.now, gap: S.gap };
    }
    function expose(id, S) { // 画几条
      var p = S.c, s = stars[id], share = meter.left / Math.max(1, meter.sets - meter.seen + 1), y0 = p.y, px = 0, x0 = p.w, x1 = 0; if (!S.a && S.fast > 1) { share = Math.max(share, Math.min(spend() * 3e6, p.w * p.h)); } if (share < 200) { return; }
      if (p.gap > .5 && S.a) { share = Math.min(share, Math.max(p.w * p.h / (p.gap * .9 * meter.fps), 3000)); } // 停着的时候不赶，匀着画
      while (p.y < p.h && px < share) { var y = p.y, n = Math.min(4, p.h - y), a = 0, b = p.w; if (p.rows) { var d = Math.abs(y + 2 - p.cy), c = d < p.rows ? Math.sqrt(p.rows * p.rows - d * d) + 6 : p.w / 2; a = Math.max(0, Math.floor(p.cx - c)); b = Math.min(p.w, Math.ceil(p.cx + c)); if (d >= p.rows) { a = 0; b = p.w; px -= (b - a) * n * .8; } } x0 = Math.min(x0, a); x1 = Math.max(x1, b); px += (b - a) * n; p.y += n; }
      if (p.y === y0) { return; } if (p.h - p.y < 8) { p.y = p.h; } var q = s.q, unit = 0, u = p.u, ask = timer && meter.q.length < 6 ? gl.createQuery() : null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, p.film.f); gl.viewport(0, 0, p.w, p.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, p.w, p.y - y0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.scissor(x0, y0, x1 - x0, p.y - y0); gl.useProgram(q.p);
      function tex(name, kind, t) { if (!q.u[name]) { return; } gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t || null); gl.uniform1i(q.u[name], unit); unit += 1; }
      tex('tC', gl.TEXTURE_CUBE_MAP, s.tex.C); tex('tG', gl.TEXTURE_CUBE_MAP, s.tex.G); tex('tU', gl.TEXTURE_CUBE_MAP, s.tex.U); tex('tF', gl.TEXTURE_CUBE_MAP, s.tex.flow); tex('tK', gl.TEXTURE_CUBE_MAP, s.tex.cloud); tex('tN', gl.TEXTURE_3D, noise); tex('tR', gl.TEXTURE_2D, s.tex.ra); tex('tH', gl.TEXTURE_2D, s.tex.hoop); put(q, u); if (SKY[id].song) { gl.uniform3fv(q.u['uGl[0]'], [].concat.apply([], SKY[id].glow)); }
      if (ask) { gl.beginQuery(timer.TIME_ELAPSED_EXT, ask); } gl.drawArrays(gl.TRIANGLES, 0, 3); if (ask) { gl.endQuery(timer.TIME_ELAPSED_EXT); meter.q.push({ q: ask, n: Math.max(px, 1) }); } gl.disable(gl.SCISSOR_TEST); meter.left -= px;
      if (p.y >= p.h) { if (SKY[id].kind === 'ROCK') { smoothEdge(S, p, id === 'uranus' && !p.o.land && p.o.R >= 170); } p.done = true; }
    }
    function smoothEdge(S, p, ice) { // 冲洗完顺一遍边缘：楼顶、环形坑的边线不起锯齿
      var f = blank(S, p.w, p.h); gl.bindFramebuffer(gl.FRAMEBUFFER, f.f); gl.viewport(0, 0, p.w, p.h); gl.useProgram(edgeQ.p); gl.uniform1f(edgeQ.u.ice, ice ? 1 : 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, p.film.t); gl.uniform1i(edgeQ.u.t, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, p.film.z); gl.uniform1i(edgeQ.u.tz, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); S.bin.push(p.film); p.film = f;
    }
    function put(q, u) { Object.keys(u).forEach(function (k) { var l = q.u[k], v = u[k]; if (!l) { return; } if (typeof v === 'number') { gl.uniform1f(l, v); } else if (v.length === 9) { gl.uniformMatrix3fv(l, false, v); } else { gl['uniform' + v.length + 'fv'](l, v); } }); }
    function develop(id, o) { // 推进一颗星的底片。返回：能不能放映了
      if (!ready(id) || !warm()) { return false; } var S = sets[id] || (sets[id] = { bin: [], a: null, b: null, c: null, t0: 0, D: .5, gap: .5, fast: 0 }), s = stars[id]; frame(o.now); if (S.turn === o.now) { return !!S.a; } S.turn = o.now; meter.seen += 1;
      // 首张近景就绪前继续用海报，避免 Canvas 读取未完成的 WebGL 帧时同步等待。
      if (S.firstSync) {
        if (gl.clientWaitSync(S.firstSync, 0, 0) === gl.TIMEOUT_EXPIRED) { return false; }
        gl.deleteSync(S.firstSync); S.firstSync = null;
      }
      if (S.a && S.seen !== meter.previous && o.now - S.seen > 1.2) { [S.a, S.b, S.c].forEach(function (p) { if (p) { S.bin.push(p.film); } }); S.a = S.b = S.c = null; while (S.bin.length > 3) { burn(S.bin.shift()); } } // 只回收隔了很久才又用到的底片。上一帧还在用时，慢帧或切回标签页也要保留。
      follow(S, o, o.now);
      // 贴面升级时保留正在显示的两张，清掉排队的旧分辨率底片，直接开始画高清画面。
      if (S.N !== s.N) {
        if (S.c) { S.bin.push(S.c.film); S.c = null; }
        S.N = s.N;
      }
      turnover(S, o.now); if (S.c && S.fast > 1 && S.c.gap > .4 && S.c.y < S.c.h * .7) { S.bin.push(S.c.film); S.c = null; } // 刚起飞：那张慢慢画的不要了，换快的
      if (!S.c) { S.c = plan(id, S, o); } if (!S.c.done) {
        expose(id, S);
        if (!S.a && S.c.done && SKY[id].song) {
          S.firstSync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          if (S.firstSync) { gl.flush(); return false; }
        }
      }
      if (S.c && S.c.done) { turnover(S, o.now); } return !!S.a;
    }
    function globe(id, o) {
      if (!develop(id, o)) { return null; } var S = sets[id], w = Math.ceil(o.w), h = Math.ceil(o.h), q = warpQ, k = mixOf(S, o.now), u; size(w, h); o.C = opt.camera(o.a); u = view(id, o);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, h); gl.useProgram(q.p); put(q, { uM: u.uM, uEye: u.uEye, uA: u.uA, uB: u.uB, uC: u.uC, uP: u.uP, uO: u.uO, uMix: k, uH: u.uH });
      [S.a, S.b || S.a].forEach(function (p, i) { var v = p.u, n = {}; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, p.film.t); gl.uniform1i(q.u['t' + i], i); gl.activeTexture(gl.TEXTURE2 + i); gl.bindTexture(gl.TEXTURE_2D, p.film.z); gl.uniform1i(q.u['z' + i], 2 + i); n['M' + i] = v.uM; n['E' + i] = v.uEye; n['A' + i] = v.uA; n['B' + i] = v.uB; n['C' + i] = v.uC; n['P' + i] = [v.uP[0], v.uP[1], v.uO]; n['S' + i] = [p.film.w, p.film.h, p.w, p.h]; put(q, n); });
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); return cv;
    }
    // ---------------- 歌的星球：按配方现场长出来
    var ROOTS = 'rock,ocean,ice,lava,dune,gas'.split(','), wide = !!gl.getExtension('EXT_color_buffer_float'), seeds = {};
    function enrol(id, q) { // q：img/radio/planets.json 里的一条，q.r 是配方。能画返回 true
      if (SKY[id]) { return !!SKY[id].song; } var r = q && q.r; if (!r || !wide || ROOTS.indexOf(r.kind) < 0) { return false; }
      var gas = r.kind === 'gas', a = r.atm, ai = Math.min(r.ai || 1, 1.1), c = q.col, near = r.near || {}, S = q.sun, defs = ['SONG'];
      if (r.cloud) { defs.push('CLOUDS'); } if (r.kind === 'ocean') { defs.push('TIDE'); } if (r.kind === 'rock' && !r.city) { defs.push('PITS'); }
      SKY[id] = { song: r, kind: gas ? 'GAS' : 'ROCK', defs: defs, dusk: [1, .72, .52], ax: tilt(q.ax[0], q.ax[1]), h: gas ? [0, 0] : r.h, sun: S, sc: c, si: gas ? 1.35 : 1.75, fill: [-S[0], -.30, -.12], fc: [.010, .030, .044], amb: [.002, .003, .005], atm: .010, beta: a.map(function (v) { return v * v * .09 * ai; }), haze: a.map(function (v) { return v * v * .012 * ai; }), relief: gas ? .8 : r.kind === 'rock' ? .8 : .55, flow: gas ? .07 : .045, cloud: r.cloud ? .010 : 0, emi: 3, night: q.night || 0, glow: q.glow, tint: r.cloud || [.8, .86, .92], ring: q.ra ? [q.ra[0], q.ra[1], 0, 0] : null, ra: q.ra ? q.ra.slice(2) : null,
        land: { site: [(near.lat || .05) / RAD, (near.lon || 0) / RAD - 90, 62], at: [.06, .14], alt: q.ra ? .95 : .60, head: 0, hy: .30, hx: .30, f: q.ra ? 1.0 : 1.12, roll: -15, tall: .8, sun: unit(near.sun ? [near.sun[0], near.sun[1] + .1, near.sun[2]] : [-.88, .34, .10]) } };
      if (q.ra) { var t = q.ax[0], o = q.ax[1]; SKY[id].ringN = SKY[id].ax; SKY[id].hoop = { a: [Math.cos(o), 0, -Math.sin(o)], b: [Math.sin(o) * Math.sin(t), Math.cos(t), Math.cos(o) * Math.sin(t)], w: q.ra[1] * 20.2 }; } return true;
    }
    function stops(list) { var o = [], i; for (i = 0; i < 6; i += 1) { var s = list[Math.min(i, list.length - 1)], c = s[1]; o.push(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255, s[0]); } return o; }
    function seed(kind, def) { return seeds[kind] || (seeds[kind] = program('#version 300 es\nprecision highp float;precision highp samplerCube;\n#define ' + kind + '\n' + def)); }
    function rawCube(n, f) { var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, f, n, n); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; }
    // 空闲回调只说明主线程有空。限制送进显卡的工作量，避免首次贴图时拖住整页合成。
    function drainTiles() {
      var fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) { return rest(); }
      gl.flush();
      function poll() {
        if (!dead && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
          return new Promise(function (resolve) { window.setTimeout(resolve, 8); }).then(poll);
        }
      }
      return rest().then(poll).finally(function () { gl.deleteSync(fence); });
    }
    function tiles(q, N, step, outs, set, current) { // 六个面切成小条，一条一条画，中间让开主线程
      var k = 0, per = Math.ceil(N / step), f = gl.createFramebuffer(), at = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2, gl.COLOR_ATTACHMENT3].slice(0, outs.length);
      function next() {
        if (!current()) { throw new Error('cancelled'); }
        if (k >= 6 * per) { return null; }
        var face = Math.floor(k / per), y = k % per * step; k += 1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, f); outs.forEach(function (t, i) { if (t) { gl.framebufferTexture2D(gl.FRAMEBUFFER, at[i], gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, t, 0); } }); gl.drawBuffers(at.map(function (v, i) { return outs[i] ? v : gl.NONE; }));
        gl.viewport(0, 0, N, N); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, N, step); gl.useProgram(q.p); set(q.u); gl.uniform2i(q.u.f, face, N); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return (k % 2 && k < 6 * per ? rest() : drainTiles()).then(next);
      }
      return Promise.resolve().then(next).finally(function () { gl.deleteFramebuffer(f); });
    }
    function until(ok) { return new Promise(function (go) { (function look() { if (dead || ok()) { go(); } else { window.setTimeout(look, 30); } }()); }); }
    function grow(id, lv) { // 和 load 一样：先小后大，大的好了再换上
      var k = SKY[id], r = k.song, s = stars[id] || (stars[id] = { id: id, tex: {}, N: 0, wait: {}, at: 0 }), N = 512 << lv; if (dead || s.N >= N || s.wait[N]) { return s.wait[N] || Promise.resolve(s); }
      var key = k.kind + k.defs.join(); s.q = progs[key] || (progs[key] = program('#version 300 es\n#define ' + k.kind + '\n' + k.defs.map(function (d) { return '#define ' + d + '\n'; }).join('') + GLOBE_FS));
      var q = seed(r.kind, GROW_FS), q2 = seed('NORM', GROW_FS), q3 = seed('WIND', WIND_FS), gas = r.kind === 'gas', T = {}, step = N > 1024 ? 64 : N > 512 ? 128 : 256, st = r.storm && r.storm[0], H, all = [q, q2, q3];
      var set = function (u) { gl.uniform1i(u.uS, r.seed); if (u['uPal[0]']) { gl.uniform4fv(u['uPal[0]'], stops(r.pal)); } if (u['uWat[0]']) { gl.uniform4fv(u['uWat[0]'], stops(r.water)); } if (u['uCrk[0]']) { gl.uniform4fv(u['uCrk[0]'], stops(r.crack)); } gl.uniform4f(u.uK, gas ? r.bands || 11 : r.sea || .53, r.glow === undefined ? r.kind === 'lava' ? 1.3 : .35 : r.glow, 0, 0); gl.uniform4f(u.uStorm, st ? st[0] : 0, st ? st[1] : 0, st ? st[2] : 1, st ? 1 : 0); gl.uniform4f(u.uLit, 0, 0, 0, r.city ? 1 : 0); gl.uniform1f(u.uCov, r.cloud ? r.ccov : 0); gl.uniform1f(u.uBump, .9 * (r.bump || 1)); gl.uniform1f(u.uGeo, r.g); gl.uniform1f(u.uMean, r.m); };
      // 切台、离页或更大一档先完成后，下一条就停。不要让旧任务占着显存继续画。
      function current() { return !dead && stars[id] === s && s.N < N; }
      s.wait[N] = until(function () { return !current() || all.every(function (p) { return p.done(); }); }).then(function () {
        if (!current() || !all.every(function (p) { return p.check(); })) { throw new Error('grow'); }
        var n = Math.min(N, 1024);
        T.C = cubeTex(N); H = rawCube(N, gl.R32F); T.U = cubeTex(n, gl.R8); T.cloud = cubeTex(n, gl.R8);
        // 同尺寸时一次输出底色、高度、灯色和云。2048 档只放大底色与高度，另外两层用 1024 档。
        return tiles(q, N, step, n === N ? [T.C, H, T.U, T.cloud] : [T.C, H], set, current);
      }).then(function () {
        if (N <= 1024) { return null; }
        return tiles(q, 1024, 128, [null, null, T.U, T.cloud], set, current);
      }).then(function () {
        if (gas) { return null; }
        T.G = cubeTex(N);
        return tiles(q2, N, 256, [T.G], function (u) { set(u); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, H); gl.uniform1i(u.tH, 0); gl.uniform2f(u.uR, r.h[0], r.h[1]); }, current);
      }).then(function () {
        if (s.tex.flow) { return null; }
        T.flow = cubeTex(128); return tiles(q3, 128, 128, [T.flow], set, current);
      }).then(function () {
        gl.deleteTexture(H); H = null;
        Object.keys(T).forEach(function (n) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, T[n]); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); });
        if (k.ra && !s.tex.ra) { T.ra = strand(k.ra); }
        if (k.ra && !s.tex.hoop) { return grab('/img/radio/' + id + '-h.webp').then(function (m) { return flat(m, false, true); }).then(function (t) { T.hoop = t; }).catch(function () { }); }
        return null;
      }).then(function () {
        if (!current()) { throw new Error('cancelled'); }
        Object.keys(T).forEach(function (n) { if (s.tex[n]) { gl.deleteTexture(s.tex[n]); } s.tex[n] = T[n]; });
        s.N = N; return s;
      }).catch(function (e) {
        if (H) { gl.deleteTexture(H); }
        Object.keys(T).forEach(function (n) { gl.deleteTexture(T[n]); });
        if (current()) { s.fail = e; }
        return s;
      });
      return s.wait[N];
    }
    function strand(list) { var ra = new Uint8Array(list.map(function (v) { return Math.round(v * 255); })), t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ra.length, 1, 0, gl.RED, gl.UNSIGNED_BYTE, ra); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; }

    // ---------------- 巨环
    var hoop = null;
    function strip(im, x, y, w, h, alpha) { // 从一张图里切一条出来，左右可以无缝接
      var c = document.createElement('canvas'), k = c.getContext('2d', { willReadFrequently: true }), d, e, i; c.width = w; c.height = h; k.drawImage(im, x, y, w, h, 0, 0, w, h); d = k.getImageData(0, 0, w, h); if (alpha !== undefined) { k.drawImage(im, alpha, y, w, h, 0, 0, w, h); e = k.getImageData(0, 0, w, h).data; for (i = 3; i < e.length; i += 4) { d.data[i] = e[i - 3]; } }
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (aniso) { gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); } return t;
    }
    function loadRing(lv) {
      if (hoop) { return hoop.wait; } hoop = { ready: false, tex: {} }; var q = hoop;
      q.wait = Promise.all([grab(DIR + 'ring-2.webp'), get(DIR + 'ring-b.bin').then(function (r) { return r.arrayBuffer(); })]).then(function (v) {
        if (hoop !== q || dead) { return; } var im = v[0], w = im.width / 3, k = w / 192, h = [240 * k, 472 * k, 472 * k], y = 0, i; gl.activeTexture(gl.TEXTURE0);
        for (i = 0; i < 3; i += 1) { q.tex['A' + i] = strip(im, 0, y, w, h[i], i ? undefined : 2 * w); q.tex['E' + i] = strip(im, w, y, w, h[i]); y += h[i]; } q.tex.L = strip(im, 0, y, 384, 48); im.close();
        q.prog = program(RING_FS, RING_VS); q.blur = program(BLUR_FS); q.mix = program(MIX_FS); q.n = Math.floor(v[1].byteLength / 10); q.most = [1800, 3600, 6400][lv]; q.vao = gl.createVertexArray(); gl.bindVertexArray(q.vao); var b = q.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, v[1], gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 10, 0); gl.vertexAttribDivisor(0, 24); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 10, 6); gl.vertexAttribDivisor(1, 24); gl.bindVertexArray(vao);
        var look = function () { if (dead || hoop !== q) { return null; } if (![q.prog, q.blur, q.mix].every(function (p) { return p.done(); })) { return new Promise(function (ok) { window.setTimeout(ok, 40); }).then(look); } if (q.prog.check() && q.blur.check() && q.mix.check()) { q.ready = true; } else { fall(); } return null; }; return rest().then(look);
      }).catch(function (e) { q.fail = e; hoop = null; }); return q.wait;
    }
    function target(n, samples, m, low) { // 高动态范围的中间画面
      m = m || n; var hi = half && !low ? gl.RGBA16F : gl.RGBA8, f = { n: n, m: m, f: gl.createFramebuffer() }, r; gl.bindFramebuffer(gl.FRAMEBUFFER, f.f);
      if (samples) { r = f.c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, hi, n, m); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r); r = f.d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, n, m); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); } else {
        f.t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, f.t); gl.texStorage2D(gl.TEXTURE_2D, 1, hi, n, m); ['MIN_FILTER', 'MAG_FILTER'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.LINEAR); }); ['WRAP_S', 'WRAP_T'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE); }); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.t, 0); } return f;
    }
    function scrap(f) { if (!f) { return; } gl.deleteFramebuffer(f.f); if (f.c) { gl.deleteRenderbuffer(f.c); gl.deleteRenderbuffer(f.d); } if (f.t) { gl.deleteTexture(f.t); } }
    var half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')), bufs = null;
    function put2(q, list) { list.forEach(function (v, i) { if (!q.u[v[0]]) { return; } gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, v[1]); gl.uniform1i(q.u[v[0]], i); }); }
    /* 巨环也走底片这一套：几千个方块分几十帧画进同一张大画面，再过一遍光晕，得到一张底片。n：边长（像素）；o：{ a, lift, spin（度）, t, now } */
    function studio(room) { // 中间画面：停着用大的，飞行用小的，各申请一次，飞行途中不重新申请
      bufs = bufs || {}; if (bufs[room]) { return bufs[room]; } Object.keys(bufs).forEach(function (k) { if (+k !== 896 && room !== 896) { strike(bufs[k]); delete bufs[k]; } });
      var sm = Math.ceil(room / 4), wd = Math.ceil(room / 16); return bufs[room] = { n: room, ms: target(room, 4), a: target(room), s1: target(sm), s2: target(sm), w1: target(wd), w2: target(wd) };
    }
    function strike(b) { [b.ms, b.a, b.s1, b.s2, b.w1, b.w2].forEach(scrap); }
    function ringExpose(S) { // 一次画一批方块。最后一批画完，再合成
      var q = hoop, p = S.c, cam = p.cam, u = q.prog.u, room = p.b.n, B = p.b, n = Math.ceil(q.vm * (S.fast > 1 ? 2.4 : 1) * (1 - .6 * meter.late)); if (p.gap > .5 && S.a) { n = Math.min(n, Math.ceil(p.most / (p.gap * .85 * meter.fps))); } n = Math.min(n, p.most - p.y);
      if (p.y < p.most) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, B.ms.f); gl.viewport(0, 0, room, room); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.useProgram(q.prog.p);
        if (!p.y) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
        put2(q.prog, [['tA0', q.tex.A0], ['tA1', q.tex.A1], ['tA2', q.tex.A2], ['tE0', q.tex.E0], ['tE1', q.tex.E1], ['tE2', q.tex.E2], ['tLm', q.tex.L]]);
        gl.uniform3fv(u.uE, cam.e); gl.uniform3fv(u.uR, cam.r); gl.uniform3fv(u.uU, cam.u); gl.uniform3fv(u.uF, cam.f); gl.uniform1f(u.uK, cam.k); gl.uniform1f(u.uSpin, cam.spin); gl.uniform1f(u.uT, cam.t); gl.uniform3fv(u['uL[0]'], cam.L); gl.uniform3fv(u['uLc[0]'], cam.Lc); gl.uniform3fv(u.uCore, cam.core);
        if (!p.y) { [1, 2, 3, 4].forEach(function (m) { gl.uniform1f(u.uPart, m); gl.drawArrays(gl.TRIANGLES, 0, 576 * 6); }); } // 先画底下的筒身，被挡住的方块就不用上色了
        gl.bindVertexArray(q.vao); gl.bindBuffer(gl.ARRAY_BUFFER, q.buf); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 10, 10 * p.y); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 10, 10 * p.y + 6); gl.uniform1f(u.uPart, 0); gl.uniform1i(u.uFrom, p.y); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n * 24); gl.bindVertexArray(vao); gl.disable(gl.DEPTH_TEST); p.y += n; return;
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, B.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, B.a.f); gl.blitFramebuffer(0, 0, room, room, 0, 0, room, room, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      var pass = function (from, to, dx, dy, hi, s) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.n, to.n); gl.useProgram(q.blur.p); put2(q.blur, [['t', from.t]]); gl.uniform2f(q.blur.u.d, dx, dy); gl.uniform1f(q.blur.u.hi, hi); gl.uniform1f(q.blur.u.s, s); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      pass(B.a, B.s1, 1.6, 0, 1, 4); pass(B.s1, B.s2, 0, 1, 0, 1); pass(B.s2, B.w1, 1.6, 0, 0, 4); pass(B.w1, B.w2, 0, 1, 0, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, p.film.f); gl.viewport(0, 0, room, room); gl.useProgram(q.mix.p); put2(q.mix, [['t', B.a.t], ['b1', B.s2.t], ['b2', B.w2.t]]); gl.uniform1f(q.mix.u.n, room); gl.drawArrays(gl.TRIANGLES, 0, 3); p.done = true;
    }
    function ringDevelop(n, o) {
      var q = hoop; if (dead || !q || !q.ready || !warm()) { return false; } var S = sets.ring || (sets.ring = { bin: [], a: null, b: null, c: null, t0: 0, D: .5, gap: .5, fast: 0 }); frame(o.now); if (S.turn === o.now) { return !!S.a; } S.turn = o.now; q.vm = 260; o.R = n;
      if (S.a && S.seen !== meter.previous && o.now - S.seen > 1.2) { [S.a, S.b, S.c].forEach(function (p) { if (p) { S.bin.push(p.film); } }); S.a = S.b = S.c = null; } follow(S, o, o.now); turnover(S, o.now); var fast = S.fast > 1;
      if (S.c && fast && S.c.gap > .4) { S.bin.push(S.c.film); S.c = null; }
      if (!S.c) {
        S.gap = fast ? .07 : S.a ? .9 : .4; var room = fast ? 896 : Math.min(1792, Math.max(896, Math.ceil(n * 1.12 / 64) * 64)), p = ahead(S, o, S.gap * (S.a ? 2 : 1)); if (!S.a && fast) { room = 896; } p.lift = opt.lift(p.a);
        for (var i = S.bin.length - 1; i >= 0; i -= 1) { if (S.bin[i].w !== room && S.bin.length > 2) { burn(S.bin.splice(i, 1)[0]); } } var f = S.bin.filter(function (b) { return b.w === room; })[0]; if (f) { S.bin.splice(S.bin.indexOf(f), 1); } else { f = film(room, room, true); }
        S.c = { cam: ringView(p), b: studio(room), film: f, y: 0, most: Math.min(q.n, Math.ceil(q.most * (fast ? .28 : 1))), gap: S.gap };
      }
      ringExpose(S); if (S.c && S.c.done) { turnover(S, o.now); } return !!S.a;
    }
    function ring(n, o) {
      if (!ringDevelop(n, o)) { return null; } n = Math.ceil(n / 8) * 8; size(n, n); var S = sets.ring, q = warpR, c = ringView(o), k = mixOf(S, o.now), A = S.a, B = S.b || S.a;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, n, n); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, n, n); gl.useProgram(q.p); put2(q, [['t0', A.film.t], ['t1', B.film.t]]);
      put(q, { uE: c.e, uR: c.r, uU: c.u, uF: c.f, uK: c.k, uN: [n, n], uMix: k, uS: [A.cam.spin - c.spin, B.cam.spin - c.spin], E0: A.cam.e, R0: A.cam.r, U0: A.cam.u, F0: A.cam.f, E1: B.cam.e, R1: B.cam.r, U1: B.cam.u, F1: B.cam.f });
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); return cv;
    }
    // ---------------- 飞船
    var boat = null, NOZ = [[-12.9, -22.3, 4], [-12.9, -22.3, -1.15], [12.9, -22.3, 4], [12.9, -22.3, -1.15], [0, -28.4, 4.4]], MID = [0, -.3, 1.3], LENS = 2 * 52 / 36;
    function loadShip(lv) { // ship-m.bin：头四个数 = 顶点数、索引数；每个顶点 12 字节：位置（-1 到 1 乘 40）、类别、贴图坐标
      if (boat) { return boat.wait; } boat = { ready: false }; var q = boat;
      q.wait = Promise.all([grab(DIR + (lv ? 'ship-t.webp' : 'ship-t-s.webp')), get(DIR + 'ship-m.bin').then(function (r) { return r.arrayBuffer(); })]).then(function (v) {
        if (dead) { return null; } return flat(v[0], false, true).then(function (t) {
          q.tex = t; var head = new Uint32Array(v[1], 0, 2), nv = head[0]; q.ni = head[1]; q.prog = program(SHIP_FS, SHIP_VS); q.copy = program(COPY_FS); q.vao = gl.createVertexArray(); gl.bindVertexArray(q.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(v[1], 8, nv * 12), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, true, 12, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 12, 8); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(v[1], 8 + nv * 12, q.ni * 2), gl.STATIC_DRAW); gl.bindVertexArray(vao);
          q.sf = gl.createFramebuffer(); q.st = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, q.st); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 1024, 1024); [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE'], ['COMPARE_MODE', 'COMPARE_REF_TO_TEXTURE'], ['COMPARE_FUNC', 'LEQUAL']].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k[0]], gl[k[1]]); }); gl.bindFramebuffer(gl.FRAMEBUFFER, q.sf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, q.st, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          var look = function () { if (dead) { return null; } if (!q.prog.done() || !q.copy.done()) { return new Promise(function (ok) { window.setTimeout(ok, 40); }).then(look); } if (q.prog.check() && q.copy.check()) { q.ready = true; } else { fall(); } return null; }; return rest().then(look);
        });
      }).catch(function (e) { q.fail = e; }); return q.wait;
    }
    /* w、h：画多大（像素）；o：{ az: 从哪个方位看（0 正后方，90 侧面船头向右）, el: 仰角, bank: 绕船身滚转, th: 推力, t }。返回 { cv, noz: 五个喷口在图里的位置（0–1）, aft: 喷口往后 20 米处 } */
    function drawShip(w, h, o) {
      var q = boat; if (dead || !q || !q.ready) { return null; } w = Math.ceil(w); h = Math.ceil(h); size(w, h); var rw = Math.ceil(w / 128) * 128, rh = Math.ceil(h / 128) * 128;
      if (!q.ms || q.ms.n < rw || q.ms.m < rh) { scrap(q.ms); scrap(q.out); rw = Math.max(rw, q.ms ? q.ms.n : 0); rh = Math.max(rh, q.ms ? q.ms.m : 0); q.ms = target(rw, 4, rh, true); q.out = target(rw, 0, rh, true); }
      var a = o.az * RAD, e = o.el * RAD, b = [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)], E = sum(MID, 1, b, 122), f = times(b, -1), r = unit(cross(f, [0, 0, 1])), up = cross(r, f), at = function (x, y, z) { return unit(sum(sum(r, x, up, y), 1, b, z)); }, c = Math.cos(o.bank * RAD), s = Math.sin(o.bank * RAD), B = [c, 0, -s, 0, 1, 0, s, 0, c], L = at(.89, .44, -.13), sr = unit(cross(L, [0, 0, 1])), su = cross(sr, L);
      var turn = function (p) { var d = sum(p, 1, MID, -1); return [MID[0] + B[0] * d[0] + B[6] * d[2], MID[1] + d[1], MID[2] + B[2] * d[0] + B[8] * d[2]]; }, spot = function (p) { var d = sum(turn(p), 1, E, -1), z = dot(d, f); return [.5 + dot(d, r) * LENS / z * .5, .5 - dot(d, up) * LENS * w / h / z * .5]; };
      gl.useProgram(q.prog.p); var u = q.prog.u; gl.bindVertexArray(q.vao); gl.enable(gl.DEPTH_TEST); gl.uniformMatrix3fv(u.uB, false, B);
      [['uE', E], ['uR', r], ['uU', up], ['uF', f], ['uO', MID], ['uSr', sr], ['uSu', su], ['uSf', times(L, -1)], ['uL0', L], ['uL1', at(-.93, -.05, .30)], ['uL2', at(-.2, .2, 1)]].forEach(function (k) { if (u[k[0]]) { gl.uniform3fv(u[k[0]], k[1]); } }); gl.uniform1f(u.uK, LENS); gl.uniform1f(u.uA, w / h); gl.uniform1f(u.uTh, o.th); gl.uniform1f(u.uT, o.t);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, q.tex); gl.uniform1i(u.tS, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.uniform1i(u.tD, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, q.sf); gl.viewport(0, 0, 1024, 1024); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniform1f(u.uFlat, 1); gl.drawElements(gl.TRIANGLES, q.ni, gl.UNSIGNED_SHORT, 0); // 先从太阳那边看一遍，记下影子
      gl.bindTexture(gl.TEXTURE_2D, q.st); gl.bindFramebuffer(gl.FRAMEBUFFER, q.ms.f); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, h); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform1f(u.uFlat, 0); gl.drawElements(gl.TRIANGLES, q.ni, gl.UNSIGNED_SHORT, 0); gl.disable(gl.DEPTH_TEST); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindVertexArray(vao);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, q.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, q.out.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(q.copy.p); put2(q.copy, [['t', q.out.t]]); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
      return { cv: cv, noz: NOZ.map(spot), aft: NOZ.map(function (p) { return spot([p[0], p[1] - 20, p[2]]); }) };
    }
    function keep(ids) { // 只留用得着的，其余的显存还回去
      Object.keys(stars).forEach(function (id) { if (ids.indexOf(id) < 0) { drop(id); lose(id); } });
      if (hoop && ids.indexOf('ring') < 0) { var q = hoop; hoop = null; Object.keys(q.tex).forEach(function (k) { gl.deleteTexture(q.tex[k]); }); if (q.vao) { gl.deleteVertexArray(q.vao); gl.deleteBuffer(q.buf); } if (bufs) { Object.keys(bufs).forEach(function (k) { strike(bufs[k]); }); bufs = null; } lose('ring'); }
    }
    var api = { gl: gl, canvas: cv, load: load, ready: ready, keep: keep, globe: globe, ring: ring, ship: drawShip, enrol: enrol, develop: develop, ringDevelop: ringDevelop, late: function (v) { meter.late = v; }, fit: size, meter: meter, sets: sets, stars: stars, name: (function () { var x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : ''; }()), ok: function () { return !dead; }, finish: function () { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }, error: '', onlost: null };
    return dead ? null : api;
  }
  window.AwayPlanet = { create: create };
}(window));
