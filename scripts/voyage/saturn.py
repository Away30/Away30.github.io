# 留言板 / 土星：巨大的冰粒星环，环缝里架着一圈采冰轨道，前面是深空通信站
R=10; M=rot(.25,-.40); PS=.6; ZC=-2.6; norm_=lambda v:v/np.linalg.norm(v,axis=-1,keepdims=True)
def one(x,seed,o=7,f0=1.): # 一维多层噪声，给云带和环缝用
    r=np.random.default_rng(seed); z=0; a=1; s=0
    for i in range(o):
        for _ in range(3): z=z+a*np.sin(x*f0*2**i*r.uniform(.8,1.25)*6.28+r.uniform(0,6.28))/3
        s+=a; a*=.62
    return z/s*1.9
o=globe('body',lambda u:np.full(u.shape[:-1],float(R)),attrmat('gas'),ny=1100,nx=2400,smooth=True); u=verts(o)/R@M; w=norm_(u+.010*np.stack([noise3(u*[1,1,3],4,3,seed=s) for s in(4,5,6)],-1)+.004*np.stack([noise3(u*[1,1,2],13,3,seed=s) for s in(7,8,9)],-1))
z=w[:,2]; l=np.clip(.52+.34*one(z,3,6,1.1)+.10*noise3(w*[1,1,12],2.2,4,seed=12)-.22*np.abs(z)**3,0,1); l=np.where(z>.90,l*np.clip(1.35-(z-.90)*6,.35,1),l)
paint(o,'col',ramp(l,[0,.3,.55,.8,1],[(.070,.046,.030),(.19,.125,.072),(.36,.255,.155),(.52,.40,.26),(.64,.53,.38)]))
k=np.linspace(1.20,2.03,900); f=one(k,11,8,3.); e=lambda a,b,s=.004:1/(1+np.exp(-(k-a)/s))*1/(1+np.exp((k-b)/s)); al=e(1.23,1.385,.012)*(.20+.14*f)+e(1.385,1.72)*np.clip(.90+.12*f,.45,.985)+e(1.785,1.985)*np.clip(.62+.16*f,.2,.9)*(1-.95*e(1.928,1.937,.0012))+e(2.012,2.020,.0012)*.55
annulus(k*R,ramp(np.clip(.52+.62*one(k,12,8,4.),0,1),[0,.5,1],[(.16,.115,.080),(.60,.49,.37),(1,.90,.76)]),np.clip(al,0,1),M,(0,0,0))
steel=mat('steel',(.13,.155,.165),.5,.3,var=1.2); dark=mat('dark',(.028,.036,.042),.5,.3); white=mat('white',(.46,.48,.48),.55,.1,var=1.5); org=mat('org',(.50,.15,.03),.5,.1,var=2); sol=mat('sol',(.02,.035,.07),.2,.5); ice=mat('ic',(.46,.40,.33),.8)
lamp=mat('lamp',emit=(1,.36,.07),es=1.5); hot=mat('hot',emit=(1,.30,.05),es=1.5); red=mat('red',emit=(1,.05,.03),es=2.2); cold=mat('cold',emit=(.35,.85,1),es=1.3)
def bits(n,r0,r1,h,sz,m): # 环里看得见的大冰块
    r=R*rng.uniform(r0,r1,n); t=rng.uniform(0,2*np.pi,n); q=rng.normal(size=(n,3)); E_=norm_(q); N_=norm_(np.cross(E_,rng.normal(size=(n,3)))); boxes('ib',np.stack([r*np.cos(t),r*np.sin(t),rng.normal(0,h,n)],-1)@M.T,(rng.gamma(1.6,sz,n)+.02)[:,None]*rng.uniform(.6,1.3,(n,3)),E_,N_,np.cross(E_,N_),m)
bits(16000,1.39,1.985,.018,.008,ice); bits(900,1.30,2.02,.04,.020,ice); bits(46,1.40,1.99,.07,.045,ice)
RP=ringgeo(17.52,.34,.09,M,(0,0,0),dark,steel,lamp,hot,n=900,grb=5000,lens=700,duty=6)
for a in np.arange(14)/14*2*np.pi: # 轨道上的采冰站
    t=RP(a,0,.16); T_,O_,Z_=[(np.array(v)[None]@M.T) for v in([-math.sin(a),math.cos(a),0],[math.cos(a),math.sin(a),0],[0,0,1.])]; boxes('ms',t[None],[[.85,.42,.26]],T_,O_,Z_,steel); boxes('ml',t+np.array([[x] for x in(-.3,0,.3)])*T_+Z_*.15,np.full((3,3),.05),np.tile(T_,(3,1)),np.tile(O_,(3,1)),np.tile(Z_,(3,1)),lamp)
# 深空通信站：一根长桁架，三面大天线朝着太阳系里面，下面挂居住舱和散热板
S0=np.array([-6.9,-27,-1.95]); SZ=1.4; KEEP={o_.name for o_ in bpy.data.objects}; ax,p_,q_=basis([.95,-.20,.16]); up=norm(np.array([0,-.10,1])-ax*(np.array([0,-.10,1])@ax)); fr=np.cross(ax,up); fr=fr if fr[1]<0 else -fr; AIM=norm([-.42,-.62,.52])
truss(S0-ax*4.3,S0+ax*4.3,.42,17,.045,steel); beam([S0-ax*4.3],[S0+ax*4.3],.12,dark)
for z_,r_,h_ in((-.3,1.55,.75),(-3.25,1.0,.55),(2.75,1.12,.55),(4.05,.45,.35)): dish(S0+ax*z_+up*.2,up,AIM,r_,h_,white,steel,red)
for z0,z1,r_,m_ in((-2.3,-.9,.36,white),(-.9,-.6,.26,dark),(-.6,.8,.42,white),(.8,1.05,.28,dark),(1.05,2.2,.36,org)): cyl(S0-up*.62,ax,z0,z1,r_,m_); skin(S0-up*.62,ax,z0,z1,r_,60,steel,1,lamp,16)
for z_ in(-3.6,3.3): 
    for s_ in(-1,1): panel(S0+ax*z_-up*.75+fr*s_*.15-up*(.0 if s_<0 else .0)+ax*s_*.55,up*.9+fr*.35,ax,1.5,.95,sol if z_>0 else org,steel,4)
beam([S0-up*.4,S0+ax*4.3,S0-ax*4.3],[S0-up*2.3,S0+ax*5.6+up*.25,S0-ax*5.5-up*.1],.05,steel); boxes('rd',np.stack([S0-up*2.3,S0+ax*5.6+up*.25,S0-ax*5.5-up*.1]),np.full((3,3),.11),np.tile(ax,(3,1)),np.tile(up,(3,1)),np.tile(fr,(3,1)),red)
t=np.linspace(-4.1,4.1,26); boxes('tl',S0+ax*t[:,None]+fr*.24,np.tile([.10,.04,.04],(26,1)),np.tile(ax,(26,1)),np.tile(up,(26,1)),np.tile(fr,(26,1)),lamp)
from mathutils import Matrix
for o_ in [o_ for o_ in bpy.data.objects if o_.name not in KEEP]: o_.matrix_world=Matrix.Translation(S0.tolist())@Matrix.Scale(SZ,4)@Matrix.Translation((-S0).tolist())@o_.matrix_world # 整站放大
sun((-.88,-.30,-.44),(1,.72,.48),5.6); sun((.93,.30,.12),(.10,.42,.55),.85); sun((.2,1,-.2),(.24,.40,.50),.34)
RC=bpy.data.collections.new('rings'); [RC.objects.link(o_) for o_ in bpy.data.objects if o_.type=='MESH' and o_.name in KEEP and o_.name!='body'] # 主光几乎贴着环面，星环会发暗，单独给它补一盏从上方来的灯
q=bpy.data.lights.new('s','SUN'); q.color=(1,.80,.58); q.energy=4.0; q.angle=.035; qo=bpy.data.objects.new('s',q); from mathutils import Vector as V_; qo.rotation_euler=V_((-.62,-.10,-.78)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(qo); qo.light_linking.receiver_collection=RC
cam((0,-120,ZC),(0,0,ZC),ortho=39.5)
FW=follow(KEEP)
def pose(t,rig): rig.rotation_euler=(0,0,t*PS); FW.rotation_euler=(0,0,t*PS*.5)
