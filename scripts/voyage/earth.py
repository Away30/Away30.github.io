# 首页 / 地球：亚洲大陆被改造成机械表面，行星发动机整排点火，旁边是轨道空间站
R=10; L_=1-luma(TEX+'/water.webp'); h_,w_=L_.shape; L_=np.roll(L_,int(-(105/360)*w_-w_/4),1) # 正面朝向东经 105°
land=lambda u:samp(L_,u); lq=lambda u,k:land(cell(u,k))
mt=lambda u:np.clip(noise3(u,2.2,5,seed=17),-1,1)
def hgt(u): l=np.clip((land(u)-.35)/.3,0,1); return R+l*(.13+.20*np.clip(mt(u),0,1)**1.5)
cm=mat('rock',(.085,.105,.115),.7,.1,var=.7); sea=mat('sea',(.020,.050,.064),.75,.0,var=.5); sea.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.12
steel=mat('steel',(.13,.155,.165),.5,.3,var=1.2); dark=mat('dark',(.028,.036,.042),.5,.3); org=mat('org',(.55,.17,.035),.5,.1,var=2); white=mat('white',(.45,.48,.49),.5,.2,var=1.5); sol=mat('sol',(.02,.035,.07),.2,.5)
lamp=mat('lamp',emit=(1,.40,.08),es=1.5); cold=mat('cold',emit=(.5,.85,1),es=1.4); core=mat('core',emit=(.65,.88,1),es=6)
globe('sea',lambda u:np.full(u.shape[:-1],R+.05),sea,ny=500,nx=1100,smooth=True); globe('land',hgt,cm)
on=lambda u:land(u)>.6; city=lambda u:on(u)&(np.maximum(noise3(cell(u,60),1.6,3,seed=3),noise3(cell(u,120),2.2,3,seed=4)-.1)>-.02); f=lambda q:lambda u,a,o:q(u)
scatter(hgt,170000,f(city),gs(.09,.014,.022),steel); scatter(hgt,80000,f(city),gs(.07,.016,.035),dark)
scatter(hgt,90000,lambda u,a,o:city(u)&((np.abs(np.sin(a*52))<.13)|(np.abs(np.sin(o*41.6))<.14))&(noise3(u,7,3,seed=9)>.02),wn(.035,.034),lamp,lift=.12); scatter(hgt,5000,lambda u,a,o:on(u)&(noise3(u,5,2,seed=5)>.2),wn(.02,.04),cold,lift=.12)
fr=np.random.default_rng(3); n=0; k=0 # 行星发动机阵列：沿欧亚大陆一带
while n<72 and k<20000:
    k+=1; la,lo=fr.uniform(.12,1.12),fr.uniform(-1.62,-.42); u=frame(np.array([la]),np.array([lo]))[2][0]
    if land(u[None])[0]<.7: continue
    n+=1; g=u*(hgt(u[None])[0]); q=fr.uniform(.8,1.2); lathe(g,u,[(.17*q,0),(.13*q,.10),(.10*q,.26),(.12*q,.30),(.12*q,.36),(.07*q,.36)],steel,20,False); lathe(g+u*.33,u,[(.001,0),(.075*q,0)],core,12); L=fr.uniform(3.6,6.2); flame(g+u*.34,u,L,.10*q,(.10,.36,1),2.6); flame(g+u*.34,u,L*.45,.05*q,(.55,.82,1),4)
for la,lo in((.75,-1.2),(.45,-.9),(.6,-.6)): u=frame(np.array([la]),np.array([lo]))[2][0]; p=bpy.data.lights.new('fix','POINT'); p.color=(.22,.52,1); p.energy=520; p.shadow_soft_size=.8; po=bpy.data.objects.new('fixp',p); po.location=u*11.6; sc.collection.objects.link(po)
# 轨道空间站
S0=np.array([-8.6,-14,-7.4]); ax,a_,b_=basis([.80,-.22,.34]); q=1.0
def tube(z0,z1,r,m): lathe(S0,ax,[(.001,z0),(r,z0),(r,z1),(.001,z1)],m,24,False)
for z0,z1,r,m in((-3.4,3.2,.14,steel),(-2.9,-2.2,.34,white),(-1.4,-.6,.30,white),(.2,1.0,.40,white),(1.5,2.2,.27,org),(2.5,3.1,.36,white),(3.2,3.9,.10,dark)): tube(z0,z1,r,m)
for z,r in((-.2,1.75),(1.25,1.35)): # 居住轮环
    t=np.arange(72)/72*2*np.pi; d=np.cos(t)[:,None]*a_+np.sin(t)[:,None]*b_; tt=-np.sin(t)[:,None]*a_+np.cos(t)[:,None]*b_; sx=np.tile(ax,(72,1)); boxes('wh',S0+ax*z+d*r,np.tile([2*np.pi*r/72*1.05,.24,.34],(72,1)),tt,d,sx,white); boxes('wl',S0+ax*z+d*(r+.13),np.tile([2*np.pi*r/72*.5,.03,.07],(72,1)),tt,d,sx,lamp); boxes('wc',S0+ax*(z+.19)+d*r,np.tile([2*np.pi*r/72*.4,.05,.03],(72,1)),tt,d,sx,cold)
    beam([S0+ax*z]*6,[S0+ax*z+(math.cos(x)*a_+math.sin(x)*b_)*r for x in np.arange(6)*np.pi/3],.10,steel)
for z in(-2.6,-1.9,2.75): # 太阳能翼
    for s in(-1,1): boxes('sp',S0+ax*z+a_*s*np.array([[.85],[1.45],[2.05]]),np.tile([.54,.56,.03],(3,1)),np.tile(a_,(3,1)),np.tile(ax,(3,1)),np.tile(b_,(3,1)),sol); beam([S0+ax*z],[S0+ax*z+a_*s*2.35],.05,steel)
k=500; t=rng.uniform(0,2*np.pi,k); d=np.cos(t)[:,None]*a_+np.sin(t)[:,None]*b_; z=rng.uniform(-3,3,k); boxes('sg',S0+ax*z[:,None]+d*.30,np.stack([rng.uniform(.04,.16,k),rng.uniform(.04,.2,k),rng.uniform(.04,.25,k)],-1),np.cross(d,ax),d,np.tile(ax,(k,1)),steel)
sun((-.92,.06,-.34),(1,.44,.16),4.8); sun((.93,.30,.12),(.08,.55,.68),1.1); sun((.2,1,-.2),(.20,.42,.5),.22)
cam((0,-120,0),(0,0,0),ortho=33)
def pose(t,rig): rig.rotation_euler=(0,0,t)
