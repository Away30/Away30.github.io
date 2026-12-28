/*
 * 用显卡画星球：每个像素射一条光线，和带起伏的球面求交，再算阳光、影子、大气。
 * 停靠、飞行、文章页是同一颗星球、同一套代码，只是镜头不同，所以放多近都是按屏幕的像素重新画的，不是放大图片。
 *   - 云带沿着风的方向一直在流（两份错开的位移来回淡化），风暴在转，夜面有闪电，城市的灯在跑；
 *   - 贴面每颗两份：小份（每面 1024）和后台线程用的是同一批文件，大份（每面 2048）到站后再下载；
 *   - 近看时再叠一层按三维噪声算的细节，贴面的格子不会露出来。
 * 没有显卡加速时 create() 返回 null，由 js/voyage.js 退回后台线程那一套。
 */
(function (window) {
  'use strict';
  var FACE_VS = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}';
  // 贴面的展开方式（scripts/voyage/live/bake.osl）→ 显卡的立方体贴图
  var MERGE_FS = '#version 300 es\nprecision highp float;uniform sampler2D a,b;uniform vec4 ra,rb,rc,rd;uniform ivec2 f;uniform float n;layout(location=0) out vec4 o;\n' +
    'vec2 at(vec4 r,float pf,vec2 w,vec2 size){vec2 c=vec2(mod(pf,r.w),floor(pf/r.w));float g=r.z/64.;return (r.xy+c*(r.z+2.*g)+g+((w*(1.-4./(n))+1.)*.5)*r.z)/size;}\n' +
    'void main(){vec2 t=gl_FragCoord.xy/float(f.y)*2.-1.,w;int i=f.x;if(i==0)w=vec2(-t.y,-t.x);else if(i==1)w=vec2(-t.y,t.x);else if(i==2)w=t;else if(i==3)w=vec2(t.x,-t.y);else if(i==4)w=vec2(t.x,-t.y);else w=vec2(-t.x,-t.y);\n' +
    'float pf=float(i);\n#ifdef COLOR\n o=vec4(texture(a,at(ra,pf,w,vec2(textureSize(a,0)))).rgb,rb.z>0.?texture(b,at(rb,pf,w,vec2(textureSize(b,0)))).r:0.);\n#endif\n' +
    '#ifdef GEO\n vec2 zb=vec2(textureSize(b,0));float na=(texture(b,at(ra,pf,w,zb)).r*255.-128.)/127.,nb=(texture(b,at(rb,pf,w,zb)).r*255.-128.)/127.,h=texture(b,at(rc,pf,w,zb)).r;\n' +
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
    'uniform mat3 uM;uniform vec3 uEye,uA,uB,uC,uSun,uSunC,uFill,uFillC,uAmb,uBeta,uHaze;uniform vec2 uP,uH;uniform float uO,uT,uPx,uAtm,uEmi,uFar,uLand,uRelief,uFlow,uCloud,uSeed;uniform vec4 uRing;uniform vec3 uRingN,uDusk,uHoopX,uHoopY;uniform float uHoop;uniform sampler2D tH;',
    'uniform samplerCube tC,tG,tU,tF,tK;uniform sampler3D tN;uniform sampler2D tR,tL;out vec4 o;',
    'vec3 cu(vec3 d){vec3 a=abs(d);d/=max(a.x,max(a.y,a.z));return d*(1.2732395-.2732395*abs(d));}',
    'float h1(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}',
    'float ns(vec3 p){return texture(tN,p/16.).r*2.-1.;}',
    'vec4 ng(vec3 p){vec4 v=texture(tN,p/16.);return vec4(v.r*2.-1.,(v.gba-.5)*4.);}',
    // 大气：沿视线走几步，累计被阳光照亮的气体
    'float chap(float x,float mu){float c=sqrt(1.5707963*x);return mu>=0.?c/((c-1.)*mu+1.):min(2.*c*exp(min(x-x*sqrt(max(1.-mu*mu,0.)),30.))-c/((c-1.)*-mu+1.),1e5);}',
    'vec3 air(vec3 ro,vec3 rd,float ta,float tb,out vec3 T,float jit){const int N=9;float H=uAtm,dt=(tb-ta)/float(N);vec3 L=vec3(0),od=vec3(0);float m=dot(rd,uSun),ph=.75*(1.+m*m),mie=.12/pow(max(1.36-1.2*m,.02),1.5);',
    ' for(int i=0;i<N;i++){vec3 p=ro+rd*(ta+(float(i)+.5+(jit-.5)*.35)*dt);float r=length(p),d=exp(-max(r-1.,0.)/H)*dt/H;float mu=dot(p,uSun)/r;vec3 ts=uBeta*exp(-max(r-1.,0.)/H)*chap(1./H,mu)*.55;vec3 st=uBeta*d;L+=(d*uBeta*ph+d*uHaze*mie)*exp(-od-st*.5-ts);od+=st+uHaze*d*.35;}',
    ' T=exp(-od);return L*uSunC*.34;}',
    'vec3 hue(float k){vec3 a,b;float t=k*6.99;',
    '#ifdef CYAN',
    ' vec3 c0=vec3(.03,.68,1),c1=vec3(.06,.80,1),c2=vec3(.45,.92,1);',
    '#else',
    ' vec3 c0=vec3(.08,.34,1),c1=vec3(.28,.68,1),c2=vec3(.62,.88,1);',
    '#endif',
    ' vec3 c3=vec3(1,.92,.80),c4=vec3(1,.46,.12),c5=vec3(1,.30,.05),c6=vec3(1,.05,.03);if(k<.22)return mix(c0,c1,k/.22);if(k<.42)return mix(c1,c2,(k-.22)/.20);if(k<.55)return mix(c2,c3,(k-.42)/.13);if(k<.70)return mix(c3,c4,(k-.55)/.15);if(k<.85)return mix(c4,c5,(k-.70)/.15);return mix(c5,c6,(k-.85)/.15);}',
    // 风吹着云走：同一处取两份错开半个周期的位移，来回淡化
    'vec3 pa,pb;float pw;void blow(vec3 p){vec3 v=texture(tF,cu(p)).xyz*2.-1.;v-=p*dot(v,p);float c=uT/7.+.8*ns(p*5.+uSeed),f0=fract(c),f1=fract(c+.5);pa=normalize(p-v*uFlow*(f0-.5));pb=normalize(p-v*uFlow*(f1-.5));pw=abs(2.*f0-1.);}',
    'float shadeRing(vec3 p){float e=dot(uSun,uRingN);if(uHoop>0.||uRing.y<=0.||abs(e)<1e-4)return 1.;float t=-dot(p,uRingN)/e;if(t<0.)return 1.;float r=(length(p+uSun*t)-uRing.x)/(uRing.y-uRing.x);if(r<=0.||r>=1.)return 1.;return 1.-.92*texture(tR,vec2(r,.5)).r;}',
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
    ' float top=1.+uH.y,bot=1.+uH.x;if(rr<top){float ta=-b-sqrt(top*top-rr*rr),q=bot*bot-rr*rr,te=q>0.?-b-sqrt(q):-b+(top-rr)*.3+.02;ta=max(ta,0.);int N=int(clamp((te-ta)/max(foot*3.,.0015),8.,uFar>0.?14.:56.));float dt=(te-ta)/float(N),t=ta+dt*jit*.5,was=ta,g=1.,gm=1e3;bool hit=false;float gl=max(lod-.5,0.);float mg=0.;gl0=gl;\n#ifdef TOWN\nif(uLand>0.&&uPx*ta<.0024)mg=.004;\n#endif\n',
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
    '  blow(d);vec3 sb=uM*uSun;float bias=-.35;vec3 st=normalize(sb-d*dot(sb,d)+1e-5);float e=max(foot*1.5,.0016);vec3 a0=texture(tC,cu(pa),bias).rgb,b0=texture(tC,cu(pb),bias).rgb,al=mix(a0,b0,pw);vec3 a1=texture(tC,cu(pa+st*e),bias).rgb,b1=texture(tC,cu(pb+st*e),bias).rgb;const vec3 lw=vec3(.3,.59,.11);',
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
    '  float bias=-.45;vec3 qd=cu(d),gx=dFdx(qd),gy=dFdy(qd);float bs=exp2(bias),mx=foot*6.*bs;gx*=bs;gy*=bs;gx*=min(1.,mx/max(length(gx),1e-7));gy*=min(1.,mx/max(length(gy),1e-7));vec4 cm=textureGrad(tC,qd,gx,gy);vec4 gm4=textureGrad(tG,qd,gx,gy);vec3 al=cm.rgb*cm.rgb,nb=normalize(d+(gm4.xyz*2.-1.));\n#ifdef TOWN\nif(bw>.01){vec4 b4=textureLod(tC,bc,max(gl0,1.));vec3 a4=b4.rgb*b4.rgb*(.80+.40*fract(bi*7.7));a4*=bs>.5?.85:1.;if(bs<.5){vec2 kf=bf;vec2 ee=min(kf,1.-kf)/bF*.785;float ew=min(ee.x,ee.y);a4*=1.+.45*smoothstep(.00042+foot*.6,.00030,ew);}al=mix(al,a4,bw*.85);nb=normalize(mix(nb,bn,bw));gm4.xyz=mix(gm4.xyz,vec3(.5)+.5*(bn-d*dot(bn,d))*bs,bw);cm.a=mix(cm.a,bs>.5?b4.a:min(cm.a,b4.a+.1),bw*.8);}\n#endif\nfloat city=smoothstep(.02,.10,abs(dot(gm4.xyz*2.-1.,d)))*0.;',
    '  vec3 dn=vec3(0);float dv=0.,am=1.,fr=float(textureSize(tC,0).x)*.12;mat3 ro3=mat3(0.,.8,.6,-.8,.36,-.48,-.6,-.48,.64),tr=ro3;vec3 dw=vec3(0);for(int i=0;i<6;i++){float vis=smoothstep(.95,.30,foot*fr);if(vis<=0.)break;vec4 n=ng((tr*d*(1.+hh)+dw)*fr+float(i)*5.3)*vis;float rg=i>0&&i!=3?1.:0.;dw+=n.yzw*.10/fr;n.yzw=n.yzw*tr;vec3 gr=mix(n.yzw,-sign(n.x)*n.yzw*1.7,rg);tr=ro3*tr;dn+=(gr-d*dot(gr,d))*am;dv+=mix(n.x,(.34-abs(n.x)*1.7)*vis,rg)*am;am*=.74;fr*=2.07;}',
    '  vec3 nl=vec3(0);float sat=(al.r-al.b)/(al.r+al.b+.01);\n#ifdef SAND\nfloat made=(1.-smoothstep(.38,.66,sat))*smoothstep(.02,.05,(hh-uH.x)/(uH.y-uH.x)),hub=made\n#elif defined(CYAN)\nfloat made=(1.-smoothstep(.12,.34,-sat))*(1.-smoothstep(.05,.16,dot(al,vec3(.3,.59,.11)))),hub=made\n#else\nfloat made=0.,hub=smoothstep(.004,.035,textureLod(tC,cu(d),5.).a)\n#endif\n*smoothstep(.0026,.0009,foot)\n#ifdef SEA\n*(1.-smoothstep(.10,.45,(al.b-al.r)/(al.b+al.r+.02)))*smoothstep(.02,.05,(hh-uH.x)/(uH.y-uH.x))\n#endif\n;',
    '  if(hub>.01){vec3 g4=gm4.xyz*2.-1.,a=abs(d);bool X=a.x>a.y&&a.x>a.z,Y=!X&&a.y>a.z;vec2 uv=X?d.yz/d.x:Y?d.xz/d.y:d.xy/d.z,gv=X?g4.yz:Y?g4.xz:g4.xy;float wall=smoothstep(.22,.60,length(g4));',
    '   float pt=1.,sm=0.;for(int i=0;i<3;i++){float F=i==0?150.:i==1?410.:1130.,w=foot*F,vis=smoothstep(.50,.16,w);if(vis<=0.)break;vec2 q=uv*F*(1.+hh);q.x*=i==1?.5:1.;vec2 c=floor(q),e=abs(fract(q)-.5);float k=h1(vec3(c,F));pt*=1.+(k-.5)*(i==0?.30:.34)*vis;float ed=max(e.x,e.y);sm=max(sm,smoothstep(.5-.05-w*.8,.5-.02,ed)*vis*step(.45,k));}',
    '   al*=mix(1.,pt*(1.-.38*sm),hub*(1.-wall*.7));',
    '   float al1=abs(gv.x)>abs(gv.y)?uv.y:uv.x;for(int i=0;i<2;i++){float F=i==0?330.:900.,w=foot*F,vis=smoothstep(.45,.17,w);if(vis<=0.)break;vec2 q=vec2(al1*F,hh*F*1.3),c=floor(q),e=abs(fract(q)-.5);float k=h1(vec3(c,F+3.)),on=step((uEmi>2.9&&uRelief>.95?.93:.87),k)*(1.-smoothstep(.30,.30+w,e.x))*(1.-smoothstep(.22,.22+w,e.y));al*=1.-wall*hub*vis*.35*smoothstep(.40,.48,max(e.x,e.y));nl+=mix(vec3(1.,.62,.28),vec3(.75,.92,1.),step(.965,k))*on*wall*hub*vis*(.25+.75*h1(vec3(c.yx,F)));}',
    '   {float F=520.,w=foot*F,vis=smoothstep(.60,.22,w);vec2 q=uv*F,c=floor(q),e=fract(q)-.5;float k=h1(vec3(c,9.)),t=.75+.25*sin(uT*(1.+3.*k)+k*50.);nl+=mix(vec3(1.,.70,.38),vec3(.6,.9,1.),step(.965,k))*step(.955,k)*smoothstep(.20+w*.5,.05,length(e))*t*hub*(1.-wall)*vis*.9;}}',
    '  float soft=smoothstep(.10,.02,cm.a);made=max(made,hub);dn*=.095*(1.-.80*made);dv*=1.-.75*made;',
    '#ifdef PITS',
    '  for(int i=0;i<3;i++){float f=i==0?46.:i==1?118.:290.,vis=smoothstep(.30,.08,foot*f);if(vis<=0.)break;vec3 z=pits(d,f)*vis;dn+=(z-d*dot(z,d))*.34;}',
    '#endif',
    '#ifdef CYAN\n  float ice=(1.-made)*soft;dn*=1.-.72*ice;dv*=1.-.6*ice;float gl2=0.;{vec3 a=abs(d);bool X=a.x>a.y&&a.x>a.z,Y=!X&&a.y>a.z;vec2 uv=X?d.yz/d.x:Y?d.xz/d.y:d.xy/d.z;for(int i=0;i<3;i++){float f=i==0?24.:i==1?83.:270.,v=smoothstep(.40,.12,foot*f);if(v<=0.)break;vec2 q=uv*f+.10*vec2(ns(d*f*1.3),ns(d*f*1.3+9.)),c=floor(q),z=q-c,nr=vec2(9),n2=vec2(9),nc=vec2(0);float m=99.,m2=99.;for(int k=0;k<9;k++){vec2 g=vec2(k%3-1,k/3-1);float hx=h1(vec3(c+g,f));vec2 o=g+.12+.76*vec2(hx,fract(hx*57.31))-z;float l=dot(o,o);if(l<m){m2=m;n2=nr;m=l;nr=o;nc=c+g;}else if(l<m2){m2=l;n2=o;}}float e=.5*(m2-m)/max(length(n2-nr),1e-3);float w=foot*f*.9,has=smoothstep(-.25,.15,ns(d*f*.31+float(i)*3.1)),cr=smoothstep(.014+w,.004,e)*v*ice*has,hc=h1(vec3(nc,f));al*=1.-cr*(i==0?.60:.42);al*=1.+(hc-.5)*(i==0?.10:.15)*v*ice;al+=smoothstep(.055+w,.018,e)*(1.-smoothstep(.014+w,.004,e))*v*ice*has*vec3(.035,.055,.06);vec3 tl=(h3(vec3(nc,f+2.))-.5)*.9;dn+=(tl-d*dot(tl,d))*v*ice*.05;}}al*=1.+ice*.16*smoothstep(.9,.3,foot*900.)*ns(d*900.);\n#endif\n  nb=normalize(nb-dn*soft*uRelief);al*=max(1.+dv*.22*uRelief,.3);{float st=smoothstep(.28,.85,length(gm4.xyz*2.-1.))*uLand*(1.-.85*made);if(st>.01){float a=ns(vec3(hh*420.,d.x*26.,d.y*26.)),b=ns(vec3(hh*1300.,d.y*64.,d.z*64.))*smoothstep(.0030,.0008,foot);al*=clamp(1.+st*(.75*a+.55*b),.25,1.9);nb=normalize(nb+d*st*(.55*a+.45*b));}}vec3 n=nb*uM;',
    '  float la=max(dot(n,uSun),0.)*smoothstep(-.10,.06,mu+hh*.5);',
    '  if(la>.003&&uFar<.5){vec3 s0=p*(1.+hh+.0008)+(bn*uM)*bs*.0012;float sh=1.,t=.004;for(int i=0;i<12;i++){vec3 s=s0+uSun*t;float r=length(s),q=r-1.-\n#ifdef TOWN\n(bw>.01?hgb(s,max(lod-.5,1.),foot,bk):hgt(s,max(lod-.5,1.)))\n#else\nhgt(s,max(lod-.5,1.))\n#endif\n;sh=min(sh,.5+q/(.0012+t*.055));if(sh<=0.||r>1.+uH.y)break;t*=1.42;}la*=smoothstep(0.,1.,clamp(sh,0.,1.));}',
    '  \n#ifdef CYAN\n{vec3 hv=normalize(uSun-rd);float sp=pow(max(dot(n,hv),0.),60.),tw=step(.985,h1(floor(d*1400.)))*smoothstep(.7,.3,foot*1400.);col+=(1.-made)*soft*la*uSunC*(sp*.22+tw*.35*pow(max(dot(n,hv),0.),6.));}\n#endif\n  day=smoothstep(-.05,.25,mu);vec3 sunset=mix(uDusk,vec3(1.),smoothstep(0.,.35,mu));',
    '#ifdef SEA',
    '  float sea=smoothstep(.30,.10,(hh-uH.x)/(uH.y-uH.x)*8.)*step(cm.a,.12);vec3 hv=normalize(uSun-rd);vec3 wv=ng(d*420.+vec3(uT*.25,0,0)).yzw*.05*smoothstep(.0035,.0008,foot);vec4 w2=ng(d*1500.+vec3(0,uT*.5,0)),w3=ng(d*3400.-vec3(uT*.6,0,0));float v2=smoothstep(.9,.3,foot*1500.),v3=smoothstep(.9,.3,foot*3400.);wv+=w2.yzw*.05*v2+w3.yzw*.04*v3;col*=1.+sea*(w2.x*.30*v2+w3.x*.24*v3);col+=sea*smoothstep(.40,.62,w3.x+.35*ns(d*190.))*v3*.16*uSunC*smoothstep(0.,.2,mu);float sp=pow(max(dot(normalize(p+wv*uM),hv),0.),90.);float fre=pow(1.-max(-dot(rd,p),0.),4.);col+=sea*(sp*1.5+fre*.10*max(mu,0.))*uSunC*sunset*smoothstep(-.02,.1,mu);',
    '#endif',
    '  col+=al*uSunC*la*sunset*shadeRing(p);float fl=.5+.5*dot(n,uFill);col+=al*(uFillC*fl*fl*fl+uAmb*(.6+.4*dot(n,-rd)));col+=nl*mix(1.1,.26,day)*min(uEmi,3.)*.5;',
    // 灯：整片轻轻明灭，沿着街道有光点在跑
    '  float em=cm.a*cm.a*uEmi;if(em>.004){vec3 g=floor(d*240.);float h=h1(g+uSeed),run=fract(dot(d,vec3(61.,47.,83.))*1.7-uT*.22+h*.25);float tw=.80+.20*sin(uT*(1.1+3.*h)+h*40.)+.9*smoothstep(.10,.0,abs(run-.5))*step(.45,h);',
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
    '   vec3 cc=vec3(.80,.86,.92)*(uSunC*lit*mix(vec3(1.,.60,.38),vec3(1.),smoothstep(-.06,.20,cmu))*.62+uFillC*.30*pow(.5+.5*dot(cp,uFill),2.)+uAmb);cc+=bolt(cd,smoothstep(.02,-.2,cmu),k0*2.4);float a=smoothstep(.16,.85,k0)*.93;col=mix(col,cc,a);cov=max(cov,a*clamp((r1-rr)/foot,0.,1.)*.0);}}',
    '#endif',
    ' }',
    // 大气
    ' vec3 T=vec3(1),L=vec3(0);if(uAtm>0.){float R1=1.+uAtm*7.;if(rr<R1&&!(b>0.&&c>R1*R1)){float ta=max(-b-sqrt(R1*R1-rr*rr),0.),tb=-b+sqrt(R1*R1-rr*rr);float ts=cov>.5?dot(p*(1.+hh)-ro,rd):tb;if(cov>.5&&rr<1.)ts=min(ts,-b-sqrt(1.-rr*rr)+uAtm*.5);vec3 L1=air(ro,rd,ta,max(ts,ta),T,jit);if(cov>0.&&cov<1.){vec3 T2,L2=air(ro,rd,ta,cov>.5?tb:-b,T2,jit);L=cov>.5?mix(L2,L1,cov):mix(L1,L2,cov);}else L=L1;}}',
    ' float ht,ha=0.;vec4 hc=arc(ro,rd,ht);if(hc.a>0.){bool fr=cov<.5||ht<dot(p*(1.+hh)-ro,rd);if(fr&&rr<1.&&cov>.5){col=mix(col*T*cov+L,hc.rgb,hc.a);L=vec3(0);T=vec3(1);ha=1.;}else{col=col*cov+hc.rgb*hc.a*(1.-cov);ha=max(cov,hc.a);T=mix(T,vec3(1),.0);}}',
    ' col=col*T*(ha>0.?1.:cov)+L;vec3 v=tone(col);float a=max(max(cov,ha),clamp(max(v.r,max(v.g,v.b))*1.0,0.,1.));v+=(fract(52.9829189*fract(dot(gl_FragCoord.xy+3.7,vec2(.06711056,.00583715))))-.5)/255.*a;o=vec4(clamp(v,0.,a),a);}'
  ].join('\n');

  /* ---------------- 巨环：真的立体模型。一段 15 度里两三千个方块，重复 24 段；底下的筒身贴烘好的环面 */
  var RING_VS = '#version 300 es\nprecision highp float;layout(location=0) in vec3 aP;layout(location=1) in vec4 aS;uniform vec3 uE,uR,uU,uF;uniform float uK,uSpin,uPart;out vec3 vP,vN,vL;flat out float vM,vH;out float vZ;\n' +
    'const float ST=.2617993878;void main(){vec3 p,n;float an;vH=0.;if(uPart<.5){int s=gl_InstanceID%24;an=aP.x*(ST+.2)-.1+float(s)*ST+uSpin;float r=aP.y*5.+9.,z=aP.z*10.-9.;vec3 sz=aS.xyz*aS.xyz*9.;vM=floor(aS.w*255.+.5);vH=fract(float(gl_InstanceID/24)*.61803+float(s)*.37);\n' +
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
  // 抗锯齿：低空时墙和山脊的边很多，画完再顺一遍边缘；孤零零的一个亮点或暗点也抹掉
  var EDGE_FS = '#version 300 es\nprecision highp float;uniform sampler2D t;out vec4 o;uniform float ice;float L(vec4 c){return dot(c.rgb,vec3(.299,.587,.114))+c.a*.2;}\n' +
    'void main(){vec2 z=1./vec2(textureSize(t,0)),u=gl_FragCoord.xy*z;vec4 M=texture(t,u),N=texture(t,u+vec2(0,z.y)),S=texture(t,u-vec2(0,z.y)),E=texture(t,u+vec2(z.x,0)),W=texture(t,u-vec2(z.x,0));float m=L(M),n=L(N),s=L(S),e=L(E),w=L(W),lo=min(min(n,s),min(e,w)),hi=max(max(n,s),max(e,w));\n' +
    // 天王星的细冰缝和站灯只占一两个像素。球内保留局部对比，轮廓仍走原来的抗锯齿。
    ' if(ice>.5&&M.a>.999&&min(min(N.a,S.a),min(E.a,W.a))>.999){vec3 mean=(N.rgb+S.rgb+E.rgb+W.rgb)*.25;float k=.48*(1.-smoothstep(.09,.34,hi-lo));vec3 v=M.rgb+clamp((M.rgb-mean)*k,vec3(-.032),vec3(.032));o=vec4(clamp(v,0.,1.),M.a);return;}\n' +
    ' if(m>hi+.01||m<lo-.01){M=mix(M,(N+S+E+W)*.25,.75);m=L(M);}\n' +
    ' float a=L(texture(t,u+vec2(-z.x,z.y))),b=L(texture(t,u+z)),c=L(texture(t,u-z)),d=L(texture(t,u+vec2(z.x,-z.y)));lo=min(min(lo,m),min(min(a,b),min(c,d)));hi=max(max(hi,m),max(max(a,b),max(c,d)));if(hi-lo<max(.03,hi*.10)){o=M;return;}\n' +
    ' vec2 g=vec2((c+d+2.*s)-(a+b+2.*n),(a+c+2.*w)-(b+d+2.*e));float k=1./(min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03,.008));g=clamp(vec2(g.x,g.y)*k,-6.,6.)*z;vec4 A=.5*(texture(t,u-g/6.)+texture(t,u+g/6.)),B=A*.5+.25*(texture(t,u-g*.5)+texture(t,u+g*.5));float q=L(B);o=q<lo||q>hi?A:B;}';
  var BLUR_FS = '#version 300 es\nprecision highp float;uniform sampler2D t;uniform vec2 d;uniform float hi,s;out vec4 o;void main(){vec2 p=gl_FragCoord.xy*d.xy*0.;vec2 z=1./vec2(textureSize(t,0));vec2 u=gl_FragCoord.xy*z*s;vec4 a=vec4(0);float w=0.;for(int i=-7;i<=7;i++){float g=exp(-float(i*i)/18.);vec4 c=texture(t,u+d*z*float(i));if(hi>0.){float m=max(c.r,max(c.g,c.b));c.rgb*=smoothstep(.55,1.3,m);}a+=c*g;w+=g;}o=a/w;}';
  var MIX_FS = '#version 300 es\nprecision highp float;uniform sampler2D t,b1,b2;uniform float n;out vec4 o;vec3 tone(vec3 c){c=max(c,0.);c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}void main(){vec2 u=gl_FragCoord.xy/n;vec4 c=texture(t,u);vec3 g=texture(b1,u).rgb*.13+texture(b2,u).rgb*.10;vec3 v=tone(c.rgb+g);float a=max(c.a,max(v.r,max(v.g,v.b)));o=vec4(min(v,vec3(a)),a);}';

  function create(opt) {
    opt = opt || {};
    var cv = document.createElement('canvas'), gl = null, dead = false;
    try { gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !opt.force, preserveDrawingBuffer: false }); } catch (e) { /* 没有就算了 */ }
    if (!gl) { return null; }
    var big = gl.getParameter(gl.MAX_TEXTURE_SIZE), aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (big < 8192) { return null; }
    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); dead = true; if (api.onlost) { api.onlost(); } });
    var vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    function shader(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
    function program(fs, vs) {
      var p = gl.createProgram(), v = shader(gl.VERTEX_SHADER, vs || FACE_VS), f = shader(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
      var q = { p: p, u: {}, ok: null }; q.check = function () { // 晚一点再查结果，编译在驱动里并行做，不卡页面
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
    function flat(im, grey) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, grey ? gl.R8 : gl.RGBA8, grey ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, im); ['MIN_FILTER', 'MAG_FILTER'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.LINEAR); }); ['WRAP_S', 'WRAP_T'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE); }); return t; }
    function bake(kind, n, out, A, B, rects, N) { // 把一张平铺的贴面转进立方体贴图
      var q = merges[kind] || (merges[kind] = program(MERGE_FS.replace('precision highp float;', 'precision highp float;\n#define ' + kind + '\n'))); if (!q.check()) { return false; }
      draw3(q); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A || B); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B || A); gl.uniform1i(q.u.a, 0); gl.uniform1i(q.u.b, 1); gl.uniform1f(q.u.n, N); ['ra', 'rb', 'rc', 'rd'].forEach(function (k) { if (q.u[k]) { gl.uniform4fv(q.u[k], rects[k] || [0, 0, 0, 1]); } });
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, n, n); for (var f = 0; f < 6; f += 1) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, out, 0); gl.uniform2i(q.u.f, f, n); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, out); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); return true;
    }
    function get(url) { return (opt.before ? opt.before() : Promise.resolve()).then(function () { return window.fetch(url); }).then(function (r) { if (!r.ok) { throw new Error(url); } return r; }); } // opt.before：下载前要等的事（网页文件优先）
    function grab(url) { return get(url).then(function (r) { return r.blob(); }).then(function (b) { return window.createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }); }
    function rest() { return new Promise(function (ok) { (window.requestIdleCallback || window.setTimeout)(ok, window.requestIdleCallback ? { timeout: 120 } : 16); }); }
    // cfg：{ kind: 'GAS' | 'ROCK', defs: [...], ra: 星环透明度, c, g, flow, cloud: 地址, N }
    function load(id, cfg) {
      var s = stars[id] || (stars[id] = { id: id, tex: {}, N: 0, wait: {} }); if (dead || s.N >= cfg.N || s.wait[cfg.N]) { return s.wait[cfg.N] || Promise.resolve(s); }
      var src = '#version 300 es\n#define ' + cfg.kind + '\n' + (cfg.defs || []).map(function (d) { return '#define ' + d + '\n'; }).join('') + GLOBE_FS, key = cfg.kind + (cfg.defs || []).join(); s.q = progs[key] || (progs[key] = program(src));
      var N = cfg.N, P = N + N / 32, h = N / 2, p2 = h + h / 32, jobs = [grab(cfg.c), cfg.g ? grab(cfg.g) : null, cfg.flow && !s.tex.flow ? grab(cfg.flow) : null, cfg.cloud && !s.tex.cloud ? grab(cfg.cloud) : null, cfg.hoop && !s.tex.hoop ? grab(cfg.hoop) : null];
      s.wait[N] = Promise.all(jobs).then(function (im) {
        if (stars[id] !== s || dead) { return s; } var T = {}, A, B;
        return rest().then(function () { gl.activeTexture(gl.TEXTURE0); A = flat(im[0], false); im[0].close(); return rest(); }).then(function () {
          gl.activeTexture(gl.TEXTURE0); if (im[1]) { B = flat(im[1], true); im[1].close(); } return rest();
        }).then(function () {
          gl.activeTexture(gl.TEXTURE0); T.C = cubeTex(N); bake('COLOR', N, T.C, A, B, { ra: [0, 0, N, 3], rb: B ? [0, 2 * P, N, 3] : [0, 0, 0, 1] }, N); return rest();
        }).then(function () {
          gl.activeTexture(gl.TEXTURE0); if (B) { T.G = cubeTex(N); bake('GEO', N, T.G, null, B, { ra: [0, 0, N, 3], rb: [0, 4 * P, h, 6], rc: [0, 4 * P + p2, h, 6] }, N); T.U = cubeTex(h, gl.R8); bake('HUE', h, T.U, null, B, { rd: [0, 4 * P + 2 * p2, h, 6] }, N); gl.deleteTexture(B); } gl.deleteTexture(A);
          [[2, 'flow'], [3, 'cloud']].forEach(function (k) { var m = im[k[0]], t; if (!m) { return; } var n = m.width, y; t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); for (y = 0; y < 6; y += 1) { gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y * n); gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + y, 0, k[1] === 'flow' ? gl.RGBA8 : gl.R8, n, n, 0, k[1] === 'flow' ? gl.RGBA : gl.RED, gl.UNSIGNED_BYTE, m); } gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); m.close(); s.tex[k[1]] = t; });
          if (im[4]) { s.tex.hoop = flat(im[4], false); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (aniso) { gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); } im[4].close(); }
          if (cfg.ra && !s.tex.ra) { var ra = new Uint8Array(cfg.ra.map(function (v) { return Math.round(v * 255); })), t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ra.length, 1, 0, gl.RED, gl.UNSIGNED_BYTE, ra); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); s.tex.ra = t; }
          ['C', 'G', 'U'].forEach(function (k) { if (T[k]) { if (s.tex[k]) { gl.deleteTexture(s.tex[k]); } s.tex[k] = T[k]; } }); if (!s.q.check()) { dead = true; if (api.onlost) { api.onlost(); } } s.N = N; s.cfg = cfg; return s;
        });
      }).catch(function (e) { s.fail = e; delete s.wait[N]; return s; });
      return s.wait[N];
    }
    function drop(id) { var s = stars[id]; if (!s) { return; } Object.keys(s.tex).forEach(function (k) { gl.deleteTexture(s.tex[k]); }); delete stars[id]; }
    function size(w, h) { w = Math.ceil(w / 256) * 256; h = Math.ceil(h / 256) * 256; if (cv.width < w || cv.height < h) { cv.width = Math.max(w, cv.width); cv.height = Math.max(h, cv.height); } } // 只放大不缩小，飞行时不会一直重新分配
    /* u：镜头和光的参数（名字和着色器里一样）；w、h：画多大（像素）。画在画布左下角，返回画布；取用时从 (0, cv.height - h) 开始 */
    function draw(id, w, h, u) {
      var s = stars[id]; if (dead || !s || !s.N || !s.q.check()) { return null; } size(w, h); var q = s.q, unit = 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, h); gl.useProgram(q.p);
      function tex(name, kind, t) { if (!q.u[name]) { return; } gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t || null); gl.uniform1i(q.u[name], unit); unit += 1; }
      tex('tC', gl.TEXTURE_CUBE_MAP, s.tex.C); tex('tG', gl.TEXTURE_CUBE_MAP, s.tex.G); tex('tU', gl.TEXTURE_CUBE_MAP, s.tex.U); tex('tF', gl.TEXTURE_CUBE_MAP, s.tex.flow); tex('tK', gl.TEXTURE_CUBE_MAP, s.tex.cloud); tex('tN', gl.TEXTURE_3D, noise); tex('tR', gl.TEXTURE_2D, s.tex.ra); tex('tH', gl.TEXTURE_2D, s.tex.hoop);
      Object.keys(u).forEach(function (k) { var l = q.u[k], v = u[k]; if (!l) { return; } if (typeof v === 'number') { gl.uniform1f(l, v); } else if (v.length === 9) { gl.uniformMatrix3fv(l, false, v); } else { gl['uniform' + v.length + 'fv'](l, v); } });
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); return cv;
    }

    // ---------------- 巨环
    var hoop = null;
    function strip(im, x, y, w, h, alpha) { // 从一张图里切一条出来，左右可以无缝接
      var c = document.createElement('canvas'), k = c.getContext('2d', { willReadFrequently: true }), d, e, i; c.width = w; c.height = h; k.drawImage(im, x, y, w, h, 0, 0, w, h); d = k.getImageData(0, 0, w, h); if (alpha !== undefined) { k.drawImage(im, alpha, y, w, h, 0, 0, w, h); e = k.getImageData(0, 0, w, h).data; for (i = 3; i < e.length; i += 4) { d.data[i] = e[i - 3]; } }
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (aniso) { gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); } return t;
    }
    function loadRing(cfg) { // cfg：{ c: 环面贴图, b: 方块, most: 每段最多画多少块 }
      if (hoop) { return hoop.wait; } hoop = { ready: false, tex: {} }; var q = hoop;
      q.wait = Promise.all([grab(cfg.c), window.fetch(cfg.b).then(function (r) { if (!r.ok) { throw new Error(cfg.b); } return r.arrayBuffer(); })]).then(function (v) {
        if (hoop !== q || dead) { return; } var im = v[0], w = im.width / 3, k = w / 192, h = [240 * k, 472 * k, 472 * k], y = 0, i; gl.activeTexture(gl.TEXTURE0);
        for (i = 0; i < 3; i += 1) { q.tex['A' + i] = strip(im, 0, y, w, h[i], i ? undefined : 2 * w); q.tex['E' + i] = strip(im, w, y, w, h[i]); y += h[i]; } q.tex.L = strip(im, 0, y, 384, 48); im.close();
        q.prog = program(RING_FS, RING_VS); q.blur = program(BLUR_FS); q.mix = program(MIX_FS); q.n = Math.min(Math.floor(v[1].byteLength / 10), cfg.most || 9e9); q.vao = gl.createVertexArray(); gl.bindVertexArray(q.vao); var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, v[1], gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 10, 0); gl.vertexAttribDivisor(0, 24); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 10, 6); gl.vertexAttribDivisor(1, 24); gl.bindVertexArray(vao);
        return rest().then(function () { if (q.prog.check() && q.blur.check() && q.mix.check()) { q.ready = true; } else { dead = true; if (api.onlost) { api.onlost(); } } });
      }).catch(function (e) { q.fail = e; hoop = null; }); return q.wait;
    }
    function target(n, samples, depth) { // 高动态范围的中间画面
      var f = { n: n, f: gl.createFramebuffer() }, r; gl.bindFramebuffer(gl.FRAMEBUFFER, f.f);
      if (samples) { r = f.c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, half ? gl.RGBA16F : gl.RGBA8, n, n); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r); r = f.d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, n, n); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); } else {
        f.t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, f.t); gl.texStorage2D(gl.TEXTURE_2D, 1, half ? gl.RGBA16F : gl.RGBA8, n, n); ['MIN_FILTER', 'MAG_FILTER'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.LINEAR); }); ['WRAP_S', 'WRAP_T'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE); }); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.t, 0); } return f;
    }
    function scrap(f) { if (!f) { return; } gl.deleteFramebuffer(f.f); if (f.c) { gl.deleteRenderbuffer(f.c); gl.deleteRenderbuffer(f.d); } if (f.t) { gl.deleteTexture(f.t); } }
    var half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')), bufs = null;
    function put2(q, list) { list.forEach(function (v, i) { if (!q.u[v[0]]) { return; } gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, v[1]); gl.uniform1i(q.u[v[0]], i); }); }
    // cam：{ e: 镜头位置, r, u, f: 右、上、前, k: 1 / 半幅切线, spin, t, L: 四盏灯, Lc, core }；n：正方形的边长
    function drawRing(n, cam) {
      var q = hoop; if (dead || !q || !q.ready) { return null; } n = Math.ceil(n / 8) * 8; var room = Math.ceil(n / 256) * 256; size(n, n);
      if (!bufs || bufs.n !== room) { if (bufs) { [bufs.ms, bufs.a, bufs.s1, bufs.s2, bufs.w1, bufs.w2].forEach(scrap); } var sm = Math.ceil(room / 4), wd = Math.ceil(room / 16); bufs = { n: room, ms: target(room, 4), a: target(room), s1: target(sm), s2: target(sm), w1: target(wd), w2: target(wd) }; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, bufs.ms.f); gl.viewport(0, 0, room, room); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.useProgram(q.prog.p); var u = q.prog.u;
      put2(q.prog, [['tA0', q.tex.A0], ['tA1', q.tex.A1], ['tA2', q.tex.A2], ['tE0', q.tex.E0], ['tE1', q.tex.E1], ['tE2', q.tex.E2], ['tLm', q.tex.L]]);
      gl.uniform3fv(u.uE, cam.e); gl.uniform3fv(u.uR, cam.r); gl.uniform3fv(u.uU, cam.u); gl.uniform3fv(u.uF, cam.f); gl.uniform1f(u.uK, cam.k); gl.uniform1f(u.uSpin, cam.spin); gl.uniform1f(u.uT, cam.t); gl.uniform3fv(u['uL[0]'], cam.L); gl.uniform3fv(u['uLc[0]'], cam.Lc); gl.uniform3fv(u.uCore, cam.core);
      gl.bindVertexArray(q.vao); gl.uniform1f(u.uPart, 0); gl.frontFace(gl.CCW); gl.disable(gl.CULL_FACE); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, Math.min(q.n, cam.most || 9e9) * 24); gl.bindVertexArray(vao); [1, 2, 3, 4].forEach(function (m) { gl.uniform1f(u.uPart, m); gl.drawArrays(gl.TRIANGLES, 0, 576 * 6); }); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bufs.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, bufs.a.f); gl.blitFramebuffer(0, 0, room, room, 0, 0, room, room, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      var pass = function (from, to, dx, dy, hi, s) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.n, to.n); gl.useProgram(q.blur.p); put2(q.blur, [['t', from.t]]); gl.uniform2f(q.blur.u.d, dx, dy); gl.uniform1f(q.blur.u.hi, hi); gl.uniform1f(q.blur.u.s, s); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      pass(bufs.a, bufs.s1, 1.6, 0, 1, 4); pass(bufs.s1, bufs.s2, 0, 1, 0, 1); pass(bufs.s2, bufs.w1, 1.6, 0, 0, 4); pass(bufs.w1, bufs.w2, 0, 1, 0, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, n, n); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, n, n); gl.useProgram(q.mix.p); put2(q.mix, [['t', bufs.a.t], ['b1', bufs.s2.t], ['b2', bufs.w2.t]]); gl.uniform1f(q.mix.u.n, n); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); return cv;
    }
    var api = { ring: loadRing, drawRing: drawRing, hoop: function () { return hoop; }, gl: gl, canvas: cv, load: load, drop: drop, draw: draw, stars: stars, ok: function () { return !dead; }, finish: function () { gl.finish(); }, error: '' };
    return dead ? null : api;
  }
  window.AwayPlanet = { create: create };
}(window));
