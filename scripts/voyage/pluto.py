# 友链 / 冥王星：太阳只剩一颗亮星；心形的氮冰平原；前面是星际中转站，一排航标灯引着来往的船
R=10; norm_=lambda v:v/np.linalg.norm(v,axis=-1,keepdims=True); at=lambda la,lo:frame(np.array([la]),np.array([lo]))[2][0]; PS=.8
HC=at(.44,-1.24); _,hx,hy=basis(HC); hx=norm(np.cross([0,0,1],HC)); hy=np.cross(HC,hx); T=luma(TEX+'/pluto.webp'); cr=np.random.default_rng(31); CR=[]
def heart(u): # 心形距离场：<0 在心里（斯普特尼克平原）
    d=np.maximum(u@HC,.2); x=(u@hx)/d/.46; y=(u@hy)/d/.46-.06; w=.17*noise3(u,2.0,5,seed=61)+.10*np.clip(x,0,1); x=np.abs(x+.10*y); return np.where(y>0,np.hypot(x-.46,y*1.02)-.53,(x*.80+np.maximum(-y,0)*.74)-.79)+w
for r0,n in((.17,5),(.10,16),(.055,60),(.032,190)):
    for _ in range(n):
        d=norm(cr.normal(size=3)); d[1]=-abs(d[1])
        if heart(d[None])[0]>.30+r0*1.5 and all(np.arccos(np.clip(d@c,-1,1))>.8*(r0+q) for c,q in CR if q>.05): CR.append((d,r0*cr.uniform(.75,1.2)))
def hgt(u):
    s=u.shape; u=u.reshape(-1,3); h=heart(u); out=np.maximum(np.clip(h/.10,0,1),.55*np.clip((u@hx)/.46*2.2-.2,0,1)); r=R+out*(.34*(samp(T,u)-.5)+.12*noise3(u,3,5,seed=62)+.16*np.clip(noise3(u,6,4,seed=63),0,1))-.20*(1-out)+.22*np.exp(-((h-.07)/.06)**2)*np.clip(noise3(u,7,3,seed=64)+.5,0,1.3)+(1-out)*.012*noise3(u,9,3,seed=65)
    for d,q in CR:
        c=u@d; i=np.nonzero(c>math.cos(q*1.5))[0]; k=np.arccos(np.clip(c[i],-1,1))/q; dep=2.6*q*min(1,.10/q+.40); r[i]+=np.where(k<1,-dep*(1-np.clip(k,.42,1)**2.4)+dep*.34*np.exp(-((k-1)/.13)**2),dep*.34*np.exp(-((k-1)/.20)**2))
    return r.reshape(s[:-1])
o=globe('body',hgt,attrmat('rock',.8,.08),ny=1050,nx=2350); u=norm_(verts(o)); h=heart(u); l=np.clip(samp(T,u)*.75+.12+.25*noise3(u,2,5,seed=66),0,1); C=ramp(l,[0,.35,.7,1],[(.020,.015,.015),(.066,.046,.040),(.165,.125,.108),(.33,.285,.255)]); ex=(u@hx)/.46; q=np.clip(np.clip(-h/.05+.4,0,1)*(1-.62*np.clip(ex*2.2-.2,0,1)*np.clip(.55-.9*noise3(u,4,5,seed=68),0,1)),0,1)[:,None] # 左瓣是平整的氮冰，右瓣渐渐散进山地
g_=np.random.default_rng(9); SD=norm_(HC+g_.normal(0,.26,(520,3))).astype('f'); d_=np.concatenate([np.partition(np.arccos(np.clip(u[i:i+40000].astype('f')@SD.T,-1,1)),1,1)[:,:2] for i in range(0,len(u),40000)]); cel=np.exp(-((d_[:,1]-d_[:,0])/.0045)**2)[:,None] # 氮冰的多边形对流纹
C=C*(1-q)+q*(np.array([.66,.60,.52])*(1-.24*cel)*(1+.10*noise3(u,5,3,seed=67))[:,None]); paint(o,'col',C)
steel=mat('steel',(.13,.155,.165),.5,.3,var=1.2); dark=mat('dark',(.028,.036,.042),.5,.3); white=mat('white',(.46,.48,.48),.55,.1,var=1.5); org=mat('org',(.55,.16,.03),.5,.1,var=2); sol=mat('sol',(.02,.035,.07),.2,.5)
lamp=mat('lamp',emit=(1,.38,.07),es=1.6); red=mat('red',emit=(1,.05,.03),es=2.2); cold=mat('cold',emit=(.35,.85,1),es=1.5); core=mat('core',emit=(.65,.88,1),es=5)
lit_=lambda u,a,o_:(noise3(cell(u,60),2.0,3,seed=71)>.72)&(heart(u)>.12); scatter(hgt,60000,lit_,gs(.08,.012,.02),steel); scatter(hgt,14000,lambda u,a,o_:lit_(u,a,o_)&((np.abs(np.sin(a*52))<.2)|(np.abs(np.sin(o_*41.6))<.16)),wn(.03),lamp,lift=.10)
# 中转站：中间一根大轴，六条对接臂伸出去，臂端停着货船；外圈一只轮环
S0=np.array([-7.6,-24,3.35]); ax=norm([.50,-.62,.60]); _,p,q=basis(ax); KEEP={o_.name for o_ in bpy.data.objects}
for z0,z1,r_,m_ in((-1.5,-1.1,.34,dark),(-1.1,-.35,.46,white),(-.35,.35,.72,steel),(.35,1.0,.50,white),(1.0,1.25,.62,org),(1.25,1.75,.30,dark)): cyl(S0,ax,z0,z1,r_,m_,32); skin(S0,ax,z0,z1,r_,90,steel,1,lamp,18)
t=np.arange(96)/96*2*np.pi; d=np.cos(t)[:,None]*p+np.sin(t)[:,None]*q; tt=np.cross(ax,d); A=np.tile(ax,(96,1)); rw=2.05
boxes('wh',S0+d*rw,np.tile([2*np.pi*rw/96*1.05,.20,.42],(96,1)),tt,d,A,white); boxes('wd',(S0+d*(rw+.06))[::4],np.tile([.05,.20,.50],(24,1)),tt[::4],d[::4],A[::4],dark)
for e in(-1,1): boxes('wl',S0+d*rw+A*.215*e,np.tile([2*np.pi*rw/96*.5,.06,.02],(96,1)),tt,d,A,lamp)
boxes('wl2',S0+d*(rw+.105),np.tile([2*np.pi*rw/96*.45,.02,.09],(96,1)),tt,d,A,lamp)
for k in range(6):
    a=k*np.pi/3+.25; e=math.cos(a)*p+math.sin(a)*q; f=np.cross(ax,e); truss(S0+e*.6,S0+e*3.35,.20,9,.032,steel); cyl(S0+e*3.35,e,0,.28,.24,dark,20); boxes('al',S0+e*np.linspace(2.35,3.2,5)[:,None]+ax*.14,np.full((5,3),.05),np.tile(e,(5,1)),np.tile(f,(5,1)),np.tile(ax,(5,1)),lamp)
    if k in(1,4): panel(S0+e*4.15,e,f,1.3,1.0,sol,steel); continue
    c=S0+e*3.92; L=1.5 if k%2 else 1.15; cyl(c,f,-L*.5,L*.5,.17,steel,16) # 停靠的货船：龙骨 + 成排货柜 + 尾部推进器
    for i,z in enumerate(np.linspace(-L*.32,L*.36,4)): boxes('cg',np.stack([c+f*z+ax*.26,c+f*z-ax*.26]),np.tile([L*.155,.34,.30],(2,1)),np.tile(f,(2,1)),np.tile(e,(2,1)),np.tile(ax,(2,1)),[org,steel,white,org,steel][(i+k)%5])
    lathe(c-f*L*.5,-f,[(.12,0),(.22,.14),(.24,.30),(.18,.30)],dark,18); lathe(c-f*(L*.5+.22),-f,[(.001,0),(.15,0)],core,14); boxes('br',(c+f*(L*.5+.12))[None],[[.26,.30,.26]],f[None],e[None],ax[None],white); boxes('bw',(c+f*(L*.5+.26)+ax*.05)[None],[[.02,.22,.06]],f[None],e[None],ax[None],cold)
beam([S0+ax*1.7,S0-ax*1.5],[S0+ax*3.0,S0-ax*2.4],.05,steel); boxes('rd',np.stack([S0+ax*3.05,S0-ax*2.45]),np.full((2,3),.11),np.tile(p,(2,1)),np.tile(q,(2,1)),np.tile(ax,(2,1)),red); dish(S0+ax*1.2+p*.3,ax,norm([-.5,-.65,.5]),.62,.55,white,steel,red)
n_=11; s_=(np.arange(n_)+1)/n_; w=np.stack([-1.2-4.6*s_**1.15,-3-9*s_,-.5-1.5*s_**1.4],-1); side=norm([.25,0,-1]) # 航标灯：两排，从站口排出去，越近越大
for e in(-1,1): c=S0+w+np.outer(e*(.22+.30*s_),side); boxes('nv',c,np.tile((.055+.075*s_)[:,None],(1,3)),*[np.tile(v,(n_,1)) for v in([1.,0,0],[0,1.,0],[0,0,1.])],lamp if e>0 else cold)
sun((-.20,-.34,-.90),(1,.84,.66),6.4,.6); sun((-.86,.30,-.40),(1,.72,.54),.85); sun((.93,.30,.12),(.08,.42,.60),.75); sun((.1,1,-.25),(.24,.40,.54),.36)
cam((-.6,-120,3),(-.6,0,3),ortho=30.5)
FW=follow(KEEP)
def pose(t,rig): rig.rotation_euler=(0,0,t*PS); FW.rotation_euler=(0,0,t*PS*.6)
