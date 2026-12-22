# 首页 / 巨环：照着原站 top.jpg 那只环重做。由 24 段完全相同的扇段拼成，转 15 度就能无缝循环
SEG=24; ST=2*math.pi/SEG; Ri,Ro,DP=10.,12.4,8.2; sc.cycles.max_bounces=6
steel=mat('steel',(.115,.145,.155),.62,.15,var=1.2); dark=mat('dark',(.024,.032,.038),.5,.4); amber=mat('amber',(.36,.17,.055),.6,.1,var=0); hull=mat('hull',(.05,.065,.072),.5,.4,var=.8)
hot=mat('hot',emit=(1,.30,.05),es=2.1); lamp=mat('lamp',emit=(1,.46,.12),es=1.5); cold=mat('cold',emit=(.45,.88,1),es=1.3); wh=mat('wh',emit=(.8,.93,1),es=1.2)
def rep(name,a,r,z,s,m): # (角度, 半径, 轴向) → 复制 24 段；s=(切向,径向,轴向)
    a,r,z=np.broadcast_arrays(*[np.atleast_1d(np.asarray(x,float)) for x in(a,r,z)]); s=np.broadcast_to(np.asarray(s,float),(len(a),3)); A=(a[None]+np.arange(SEG)[:,None]*ST).ravel(); R_,Z_=np.tile(r,SEG),np.tile(z,SEG); S=np.tile(s,(SEG,1)); O=np.stack([np.cos(A),np.sin(A),0*A],-1); T=np.stack([-np.sin(A),np.cos(A),0*A],-1); U=np.tile([0,0,1.],(len(A),1)); boxes(name,O*R_[:,None]+U*Z_[:,None],S,T,O,U,m)
K=8; A0=(np.arange(K)+.5)/K*ST; arc=lambda r:ST/K*r*1.03
for r,z,dr,dz,m in((Ri+.12,-DP/2,.24,DP,hull),(Ro-.12,-DP/2,.24,DP,hull),((Ri+Ro)/2,-.12,Ro-Ri,.24,hull),((Ri+Ro)/2,-DP,Ro-Ri,.3,dark),(Ro+.10,-.30,.42,.60,dark),(Ri-.06,-.22,.30,.44,dark),(Ro+.12,-DP*.62,.40,.5,dark),(Ro+.12,-DP*.97,.5,.5,dark),(Ri-.05,-DP*.5,.22,.30,dark),(Ri-.05,-DP*.97,.3,.4,dark)): rep('sh',A0,r,z,np.array([arc(r),dr,dz]),m)
for r,z,w,m in((Ro+.06,.04,.13,hot),(Ri-.02,.03,.12,hot),(Ro-.75,.03,.035,lamp),(Ri+.6,.03,.03,lamp),(Ro+.34,-.60,.035,lamp),(Ri-.22,-DP*.5,.05,lamp),(Ri-.22,-DP*.965,.07,hot)): rep('li',A0[:7] if m is lamp else A0,r,z,np.array([arc(r),w,w]),m)
g=lambda a,n:rng.gamma(2,a,n)+.02
def tracks(n,r0,r1,face): # 顺着圆周的长条轨道：先分道，再在道里断断续续地铺
    ln=np.random.default_rng(8).uniform(r0,r1,26 if face else 34); i=rng.integers(0,len(ln),n); L=rng.gamma(2.2,.16,n)+.05; return ln[i]+rng.normal(0,.012,n),L
n=1500; r,L=tracks(n,Ri+.25,Ro-.2,1); rep('fa',rng.uniform(0,ST,n),r,.02,np.stack([L,rng.gamma(2,.012,n)+.018,g(.022,n)],-1),steel); n=900; r,L=tracks(n,Ri+.25,Ro-.2,1); rep('fb',rng.uniform(0,ST,n),r,.03,np.stack([L*.6,rng.gamma(2,.02,n)+.02,g(.04,n)],-1),dark)
n=1500; rep('fc',np.round(rng.uniform(0,1,n)*60)/60*ST,rng.uniform(Ri+.2,Ro-.15,n),.02,np.stack([g(.012,n),g(.045,n),g(.02,n)],-1),steel)
n=4200; z,L=tracks(n,.5,DP,0); rep('oa',rng.uniform(0,ST,n),Ro+.04,-z,np.stack([L*1.5,g(.035,n),rng.gamma(2,.012,n)+.02],-1),steel); n=1800; z,L=tracks(n,.5,DP,0); rep('ob',rng.uniform(0,ST,n),Ro+.06,-z,np.stack([L*.5,g(.06,n),g(.035,n)],-1),dark)
n=1500; rep('oc',np.round(rng.uniform(0,1,n)*40)/40*ST,Ro+.04,-rng.uniform(.6,DP,n),np.stack([g(.015,n),g(.04,n),g(.09,n)],-1),steel)
n=5200; z=-rng.uniform(.4,DP,n); rep('ia',np.round(rng.uniform(0,1,n)*48)/48*ST,Ri-.02,np.round(z*5)/5,np.stack([g(.095,n),g(.018,n),g(.03,n)],-1),amber); n=1500; rep('ib',np.round(rng.uniform(0,1,n)*48)/48*ST,Ri-.05,-rng.uniform(.4,DP,n),np.stack([g(.02,n),g(.03,n),g(.16,n)],-1),amber)
dash=lambda n,k,w:np.stack([rng.gamma(1.3,k,n)+.02,np.full(n,w),np.full(n,w)],-1); zz=lambda n:-np.random.default_rng(8).uniform(.5,DP,34)[rng.integers(0,34,n)]
n=230; rep('ol',rng.uniform(0,ST,n),Ro+.12,zz(n),dash(n,.05,.028),cold); n=70; rep('ow',rng.uniform(0,ST,n),Ro+.12,zz(n),dash(n,.16,.03),wh); n=110; rep('ow2',rng.uniform(0,ST,n),Ro+.12,zz(n),dash(n,.05,.028),lamp); n=60; rep('fl',rng.uniform(0,ST,n),rng.uniform(Ri+.3,Ro-.2,n),.07,dash(n,.05,.024),cold); n=60; rep('fl2',rng.uniform(0,ST,n),rng.uniform(Ri+.3,Ro-.2,n),.07,dash(n,.05,.024),lamp)
for q,w in((.0,.13),(.33,.07),(.67,.07)): rep('rb',q*ST,Ro+.10,-DP*.5,np.array([w,.24,DP*.98]),dark); rep('rc',q*ST,Ri-.06,-DP*.5,np.array([w,.2,DP*.98]),dark)
for q,z,h in((.18,-DP*.30,.9),(.71,-DP*.78,.6)): rep('to',q*ST,Ro+h/2,z,np.array([.42,h,1.1]),dark); m=90; rep('tg',q*ST+rng.uniform(-.02,.02,m),Ro+rng.uniform(0,h*1.08,m),z+rng.uniform(-.6,.6,m),np.stack([g(.05,m),g(.04,m),g(.07,m)],-1),steel); rep('tl',q*ST,Ro+h+.05,z,np.array([.06,.06,.5]),hot)
# 镜头：环的开口朝向画面右前方，筒身往左后方延伸
al,be=math.radians(37),math.radians(-14); c=np.array([math.sin(al),0,math.cos(al)]); Zx=np.array([0,0,1.]); e=norm(Zx-(Zx@c)*c); f=np.cross(c,e); rt=math.cos(be)*e-math.sin(be)*f; up=np.cross(c,rt)
from mathutils import Matrix
o=cam(tuple(c*46+np.array([0,0,-1.6])),(0,0,-1.6),lens=1); mw=Matrix(np.stack([rt,up,c],1).tolist()).to_4x4(); mw.translation=c*46+np.array([0,0,-1.6])-rt*.9; o.matrix_world=mw; o.data.lens=36*46/36.5
S=lambda x,y,z:tuple(rt*x+up*y+c*z)  # 用画面坐标系摆灯
p=bpy.data.lights.new('core','POINT'); p.color=(1,.40,.10); p.energy=3900; p.shadow_soft_size=2; po=bpy.data.objects.new('core',p); po.location=np.array([0,0,-DP*.55])+rt*1.5-up*2.5; sc.collection.objects.link(po)
sun(S(.35,-.75,-.55),(1,.42,.14),1.6); sun(S(-.75,.35,-.5),(1,.45,.16),.9); sun(S(.85,-.1,-.35),(.08,.50,.62),1.3); sun(S(-.2,.9,-.3),(.07,.36,.46),.6)
def pose(t,rig): rig.rotation_euler=(0,0,-t)
