# 关于 / 海王星：深蓝色的风暴，一座孤零零的探索基地悬在风暴眼上方，放下一根探测缆
R=10; norm_=lambda v:v/np.linalg.norm(v,axis=-1,keepdims=True); at=lambda la,lo:frame(np.array([la]),np.array([lo]))[2][0]
VX=[(at(.10,-1.22),.50,3.6),(at(-.46,-2.05),.20,2.6),(at(.52,-2.02),.15,-2.4),(at(-.40,-.72),.14,2.2)] # 风暴：中心、半径、旋转量
def swirl(u): # 把取样点绕风暴中心拧一圈，越靠里拧得越多
    for c,r,q in VX:
        d=np.arccos(np.clip(u@c,-1,1))/r; a=q*np.exp(-(d/.62)**2)*1.6; ca,sa=np.cos(a)[...,None],np.sin(a)[...,None]; u=u*ca+np.cross(c,u)*sa+c*(u@c)[...,None]*(1-ca)
    return u
D0=VX[0][0]; eye=lambda u:np.arccos(np.clip(u@D0,-1,1))/VX[0][1]
def field(u): w=swirl(u); w=norm_(w+.020*np.stack([noise3(w*[1,1,2.4],3,4,seed=s) for s in(4,5,6)],-1)); return w,noise3(w*[.55,.55,5.5],1.5,5,seed=21),noise3(w*[1,1,9],2.6,4,seed=22)
def cirrus(u,w): return np.clip(noise3(w*[.8,.8,13],1.7,4,seed=33)*1.5-.62,0,1)*np.clip(noise3(u,1.1,2,seed=34)*1.3+.45,0,1)
def hgt(u):
    s=u.shape; u=u.reshape(-1,3); w,a,b=field(u); k=eye(u); arm=np.clip(1.15-k,0,1); return (R+.035*a+.02*b+.05*cirrus(u,w)-1.9*np.clip(1-k/.62,0,1)**1.35+.16*np.exp(-((k-.72)/.16)**2)+.17*b*arm).reshape(s[:-1])
o=globe('body',hgt,attrmat('gas',.7,.12,1),ny=1100,nx=2400,smooth=True); u=norm_(verts(o)); w,a,b=field(u); k=eye(u)
l=np.clip(.44+.42*a+.22*b,0,1); C=ramp(l,[0,.3,.55,.8,1],[(.003,.009,.034),(.006,.026,.095),(.012,.058,.190),(.030,.120,.300),(.11,.26,.44)]); c=np.maximum(cirrus(u,w),.85*np.clip(b*1.6-.35,0,1)*np.exp(-((k-.80)/.22)**2))[:,None]; C=C*(1-c)+c*np.array([.46,.62,.74]); C*=(1-.80*np.exp(-(k/.46)**2))[:,None]
paint(o,'col',C); paint(o,'em',(np.exp(-(k/.20)**2)*np.clip(.5+.9*b,0,1))[:,None]*np.array([.10,.34,.75])*.9)
steel=mat('steel',(.13,.155,.165),.5,.3,var=1.2); dark=mat('dark',(.028,.036,.042),.5,.3); white=mat('white',(.42,.45,.46),.55,.1,var=1.5); org=mat('org',(.50,.15,.03),.5,.1,var=2); glass=mat('glass',(.10,.06,.03),.2,.1,emit=(1,.42,.12),es=.55)
lamp=mat('lamp',emit=(1,.40,.08),es=1.7); red=mat('red',emit=(1,.05,.03),es=2.4); core=mat('core',emit=(.65,.88,1),es=5)
# 基地：三层圆形平台 + 观景穹顶 + 停机坪，下面是推进器和探测缆
B0=np.array([.2,-15.5,1.7]); KEEP={o_.name for o_ in bpy.data.objects}; up=norm([-.10,-.22,1]); _,p_,q_=basis(up); cs=lambda t:np.cos(t)[:,None]*p_+np.sin(t)[:,None]*q_
for z0,z1,r_,m_ in((-.10,.10,1.30,dark),(.10,.16,1.36,steel),(.16,.55,.62,white),(.55,.63,.95,steel),(.63,.92,.46,white),(-.55,-.10,.70,steel),(-.95,-.55,.42,org),(-1.35,-.95,.26,steel)): cyl(B0,up,z0,z1,r_,m_,40)
lathe(B0+up*.92,up,[(.44*math.cos(t),.40*math.sin(t)) for t in np.linspace(0,1.5,9)],glass,28)
for r_,z_,n_ in((1.37,.0,44),(.64,.36,20),(.96,.59,26),(.71,-.32,18)): t=np.arange(n_)/n_*2*np.pi; d=cs(t); boxes('wl',B0+up*z_+d*r_,np.tile([.07,.03,.045],(n_,1)),np.cross(d,up),d,np.tile(up,(n_,1)),lamp)
for z0,z1,r_ in((-.55,-.10,.70),(.16,.55,.62),(-.95,-.55,.42)): skin(B0,up,z0,z1,r_,110,steel)
n_=130; t=rng.uniform(0,2*np.pi,n_); r_=rng.uniform(.66,1.25,n_); d=cs(t); h_=rng.gamma(2,.05,n_)+.03; boxes('dk',B0+up*(.16+h_/2)[:,None]+d*r_[:,None],np.stack([rng.uniform(.05,.2,n_),rng.uniform(.05,.16,n_),h_],-1),np.cross(d,up),d,np.tile(up,(n_,1)),steel)
P0=B0+norm(p_*.4+np.array([.8,-.35,.05]))*2.35+up*.05; truss(B0,P0,.20,7,.035,steel); cyl(P0,up,-.05,.05,.62,dark,32); t=np.arange(16)/16*2*np.pi; boxes('pl',P0+up*.07+cs(t)*.56,np.full((16,3),.045),cs(t),np.cross(up,cs(t)),np.tile(up,(16,1)),lamp)
beam([B0+up*1.25,B0+up*.6+p_*.7],[B0+up*2.75,B0+up*1.75+p_*.75],.045,steel); boxes('rd',np.stack([B0+up*2.78,B0+up*1.78+p_*.75]),np.full((2,3),.09),np.tile(p_,(2,1)),np.tile(q_,(2,1)),np.tile(up,(2,1)),red); dish(B0+up*.62-p_*.62,up,norm([-.5,-.6,.6]),.42,.28,white,steel,red)
for t in np.arange(4)/4*2*np.pi+.5: d=math.cos(t)*p_+math.sin(t)*q_; g=B0+d*1.05-up*.12; lathe(g,-up,[(.14,0),(.17,.22),(.12,.34),(.20,.52),(.17,.52)],steel,18); lathe(g-up*.44,-up,[(.001,0),(.14,0)],core,14); flame(g-up*.48,-up,1.5,.13,(.12,.40,1),3.2)
n0={o_.name for o_ in bpy.data.objects}; E0=D0*(hgt(D0[None])[0]+.2); s_=np.linspace(0,1,60)[:,None]; pt=(B0-up*1.75)*(1-s_)+E0*s_-np.array([0,0,1.5])*s_*(1-s_)*4*.55; beam(pt[:-1],pt[1:],.045,steel); boxes('cl',pt[2::3],np.full((len(pt[2::3]),3),.075),*[np.tile(v,(len(pt[2::3]),1)) for v in(p_,q_,up)],lamp); KEEP|={o_.name for o_ in bpy.data.objects}-n0
sun((-.95,.02,-.30),(.80,.90,1),5.2); sun((.93,.30,.12),(.10,.34,.62),.8); sun((.2,1,-.2),(.16,.34,.60),.26)
from mathutils import Matrix
for o_ in bpy.data.objects:
    if o_.name not in KEEP and o_.type=='MESH': o_.matrix_world=Matrix.Translation(B0.tolist())@Matrix.Scale(1.3,4)@Matrix.Translation((-B0).tolist())@o_.matrix_world # 基地放大，缆绳除外
cam((0,-120,0),(0,0,0),ortho=27.5)
def pose(t,rig): rig.rotation_euler=(0,0,t*.8)
