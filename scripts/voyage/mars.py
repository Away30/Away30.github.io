# 分类 / 火星：红色大峡谷、谷沿的殖民穹顶、连着地面的运输轨道
R=10; T=luma(TEX+'/mars.webp'); T=np.roll(T,T.shape[1]//3,1)
lo_=lambda u:np.arctan2(u[...,1],u[...,0]); la_=lambda u:np.arcsin(np.clip(u[...,2],-1,1))
def canyon(u): # 返回离谷底中线的归一化距离（<1 在谷里）
    lo,la=lo_(u),la_(u); c=.13+.10*np.sin(lo*3.1+.6)+.045*np.sin(lo*7.7)+.018*np.sin(lo*19); w=.105*np.clip(1-((lo+1.42)/1.02)**2,0,1)**.6*(1+.35*np.sin(lo*13)+.22*np.sin(lo*31+1)); d=np.abs(la-c)/np.maximum(w,1e-4)
    c2=c+.16+.05*np.sin(lo*5+2); w2=.042*np.clip(1-((lo+1.75)/.55)**2,0,1)**.6*(1+.3*np.sin(lo*17)); return np.minimum(d,np.abs(la-c2)/np.maximum(w2,1e-4))
def hgt(u):
    k=canyon(u); st=np.floor(np.clip(1-k,0,1)*5+.0)/5; k2=np.clip(1-k,0,1); return R+.42*.7*(samp(T,u)-.5)+.09*noise3(u,3)-1.15*(.55*k2**.6+.45*st)*(k<1)+.07*np.exp(-((k-1.12)/.12)**2)
rock=mat('rock',(.22,.062,.030),.8,.05,var=.55); steel=mat('steel',(.075,.085,.092),.5,.3,var=1.2); dark=mat('dark',(.028,.036,.042),.5,.3); glass=mat('glass',(.10,.05,.03),.12,.2,emit=(1,.30,.08),es=.05)
lamp=mat('lamp',emit=(1,.10,.05),es=1.35); hot=mat('hot',emit=(1,.09,.05),es=1.5); warm=mat('warm',emit=(1,.40,.10),es=1.5); cold=mat('cold',emit=(.25,.8,1),es=.9)
globe('body',hgt,rock)
city=lambda u:(np.maximum(noise3(cell(u,40),1.3,3,seed=3),noise3(cell(u,90),1.3,3,seed=3)-.12)>.36)&(canyon(u)>1.25)
near=lambda u:(canyon(u)>1.1)&(canyon(u)<1.9)&(noise3(cell(u,150),3,2,seed=8)>.05)
big=lambda n:np.stack([rng.uniform(.4,1.7,n),rng.uniform(.03,.16,n),rng.uniform(.04,.15,n)],-1); f=lambda q:lambda u,a,o:q(u)
scatter(hgt,150000,f(city),gs(.13,.012,.018),steel); scatter(hgt,9000,f(city),big,steel,snap=96); scatter(hgt,60000,f(city),gs(.10,.014,.025),dark); scatter(hgt,90000,f(near),gs(.055,.014,.03),steel,snap=420,box=(-.35,.65,-2.7,-.2))
street=lambda u,a,o:(np.abs(np.sin(a*52))<.16)|(np.abs(np.sin(o*41.6))<.13)
scatter(hgt,60000,lambda u,a,o:city(u)&street(u,a,o)&(noise3(u,4,2,seed=9)>.25),wn(.035),lamp,lift=.10); scatter(hgt,5000,lambda u,a,o:city(u)&(noise3(u,5,2,seed=5)>.35),wn(.015),cold,lift=.12)
scatter(hgt,26000,lambda u,a,o:(canyon(u)<.55)&(np.abs(np.sin(o*60))<.35),wn(.045,.026),warm,lift=.05,snap=420,box=(-.35,.65,-2.7,-.2)); scatter(hgt,30000,lambda u,a,o:(np.abs(canyon(u)-1.03)<.05),wn(.03,.024),warm,lift=.07,snap=420,box=(-.35,.65,-2.7,-.2)); scatter(hgt,60000,lambda u,a,o:canyon(u)<.6,gs(.05,.012,.03),steel,snap=420,box=(-.35,.65,-2.7,-.2))
bs=np.random.default_rng(11); n=0
while n<34: # 殖民穹顶沿峡谷排开
    lo,la=bs.uniform(-2.35,-.75),bs.uniform(-.28,.55); u=frame(np.array([la]),np.array([lo]))[2][0]; k=canyon(u[None])[0]
    if not 1.35<k<2.6: continue
    n+=1; q=bs.uniform(.10,.30); g=u*(hgt(u[None])[0]-.02); lathe(g,u,[(q*1.15,0),(q*1.15,q*.14),(q,q*.16)]+[(q*math.cos(t),q*.16+q*.62*math.sin(t)) for t in np.linspace(.05,1.5,9)],glass,28); _,a_,b_=basis(u)
    for j in range(5): t=np.linspace(.05,1.5,8); d_=math.cos(j*np.pi/5)*a_+math.sin(j*np.pi/5)*b_; pt=np.concatenate([g+u*q*.17+q*1.01*np.cos(t)[:,None]*d_+u*(q*.63*np.sin(t))[:,None],(g+u*q*.17-q*1.01*np.cos(t)[:,None]*d_+u*(q*.63*np.sin(t))[:,None])[::-1]]); beam(pt[:-1],pt[1:],.014,dark)
M=rot(.30,.34); RP=ringgeo(14.6,1.7,.20,M,(0,0,0),dark,steel,lamp,hot,520)
for a in(-2.05,-.95): # 天梯：环内沿垂到地面
    t=RP(a,-.85,0); u=norm(t); g=u*(hgt(u[None])[0]); beam([g],[t],.055,steel); s=np.linspace(.06,.97,34); boxes('tl',g+(t-g)*s[:,None],np.full((34,3),.05),np.tile([1,0,0],(34,1)),np.tile([0,1,0],(34,1)),np.tile([0,0,1],(34,1)),warm); lathe(g-u*.1,u,[(.42,0),(.40,.18),(.22,.24),(.12,.75),(.09,.8)],steel,20); boxes('st',t[None]+u*.1,np.array([[1.0,.5,.45]]),np.array([[-math.sin(a),math.cos(a),0]])@M.T,u[None],np.array([[0,0,1.]])@M.T,steel)
sun((-.92,.04,-.36),(1,.40,.20),5); sun((.93,.30,.12),(.26,.40,.62),1.0); sun((.2,1,-.2),(.20,.42,.5),.15)
cam((0,-120,0),(0,0,0),ortho=33.5)
def pose(t,rig): rig.rotation_euler=(0,0,t)
