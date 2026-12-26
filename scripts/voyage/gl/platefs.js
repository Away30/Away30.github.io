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
