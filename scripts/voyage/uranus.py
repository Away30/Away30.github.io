# talking / 天王星：碎裂的青色冰原，冰缝里透出冷光；几近直立的细环；冰脊上架着科研观测站
R=10; norm_=lambda v:v/np.linalg.norm(v,axis=-1,keepdims=True); at=lambda la,lo:frame(np.array([la]),np.array([lo]))[2][0]; OB=at(.46,-.98) # 观测站所在
ir=np.random.default_rng(12); NET=[(norm_(ir.normal(size=(n,3))).astype('f'),ir.uniform(-1,1,n),wb) for n,wb in((110,.07),(1100,.018))]
def plates(u,lv=0): # 冰板：离最近两个中心的距离差 = 离裂缝多远；lv 0 大断裂带，1 细碎的冰面裂纹
    SD,SH,wb=NET[lv]
    s=u.shape[:-1]; u=u.reshape(-1,3); u=norm_(u+wb*np.stack([noise3(u,2.2 if lv==0 else 5,4 if lv==0 else 2,seed=k) for k in(41,42,43)],-1)).astype('f'); g=np.empty(len(u)); h=np.empty(len(u))
    for i in range(0,len(u),20000): d=u[i:i+20000]@SD.T; n=np.arange(len(d)); j=d.argmax(1); a=d[n,j].copy(); d[n,j]=-2; g[i:i+20000]=np.arccos(np.clip(d.max(1),-1,1))-np.arccos(np.clip(a,-1,1)); h[i:i+20000]=SH[j]
    return g.reshape(s),h.reshape(s)
ob_=lambda u:np.arccos(np.clip(u@OB,-1,1))
def hgt(u):
    g,h=plates(u); g2,h2=plates(u,1); w=wid(u); k=np.exp(-(g/w)**2); rdg=np.exp(-((g-w*2.2)/.016)**2)*np.clip(noise3(u,7,3,seed=45)+.2,0,1.2); f=1-np.exp(-(ob_(u)/.13)**4)
    return R+f*(.13*h+.038*h2+.13*rdg+.07*noise3(u,3,6,seed=46)-.045*np.exp(-(g2/.006)**2))-.40*k*f+.10*(1-f)
wid=lambda u:.005+.030*np.clip(noise3(u,1.5,2,seed=44)*1.2+.15,0,1)
def shade(o,center=0):
    u=norm_(verts(o)); g,h=plates(u); g2,h2=plates(u,1); n1=noise3(u,1.7,6,seed=47); n2=noise3(u,9,3,seed=48); w=wid(u); f=1-np.exp(-(ob_(u)/.13)**4)
    l=np.clip(.46+.12*h+.10*h2+.42*n1+.10*n2+.22*np.exp(-((g-w*2.2)/.02)**2),0,1); C=ramp(l,[0,.3,.6,.8,1],[(.012,.070,.095),(.034,.150,.185),(.100,.290,.325),(.30,.50,.52),(.60,.72,.73)]); k=np.exp(-(g/(w*.8))**2)*f; C*=(1-.8*k-.25*np.exp(-(g2/.006)**2)*(1-k))[:,None]
    paint(o,'col',C); paint(o,'em',(k*np.clip((w-.012)/.014,0,1)*np.clip(noise3(u,1.3,3,seed=49)+.25,0,.8))[:,None]*np.array([.02,.30,.38]))
shade(globe('body',hgt,attrmat('ice',.42,.35,.95),ny=1000,nx=2250))
steel=mat('steel',(.17,.20,.215),.5,.3,var=1.2); dark=mat('dark',(.028,.036,.042),.5,.3); white=mat('white',(.50,.53,.54),.5,.1,var=1.5); org=mat('org',(.50,.15,.03),.5,.1,var=2); cry=mat('cry',(.20,.46,.50),.25,.0,emit=(.05,.5,.55),es=.10,var=.9)
lamp=mat('lamp',emit=(1,.40,.08),es=1.6); warm=mat('warm',emit=(1,.42,.12),es=1.0); red=mat('red',emit=(1,.05,.03),es=2.2); cold=mat('cold',emit=(.35,.9,1),es=1.4)
k_=np.linspace(1.30,1.49,600); L=lambda c,w:np.exp(-((k_-c)/w)**4) # 天王星的细环：十来圈窄线
al=.92*L(1.475,.0065)+.42*L(1.425,.0028)+.5*L(1.395,.0028)+.32*L(1.35,.0025)+.36*L(1.32,.0028)
b0=norm([.93,-.27,.26]); b1=norm(np.cross([0,0,1],b0)); annulus(k_*R,np.tile([.34,.47,.50],(600,1)),np.clip(al,0,1),np.stack([b1,np.cross(b0,b1),b0],1),(0,0,0),glow=.02)
for _ in range(150): # 冰晶簇
    u=norm(ir.normal(size=3)); u[1]=-abs(u[1])
    if u[1]>-.45: continue # 贴着边缘的会像毛刺
    if ob_(u[None])[0]<.24 or abs(plates(u[None])[0][0]-.05)>.03 or noise3(u[None],2,2,seed=50)[0]<.15: continue
    _,p,q=basis(u); s=ir.uniform(.5,1.25)
    for _ in range(ir.integers(5,12)):
        x,y=ir.normal(0,.20,2)*s; d=norm(u+p*(x*1.5+ir.normal(0,.12))+q*(y*1.5+ir.normal(0,.12))); L_=ir.gamma(3,.16)*s*math.exp(-(x*x+y*y)*6/s); r_=.05+.075*L_; g=norm(u*R+p*x+q*y); g=g*(hgt(g[None])[0]-.08); lathe(g,d,[(r_,0),(r_*.92,L_*.68),(.004,L_)],cry,int(ir.integers(5,7)),False)
def dome(u,r,az,el=.75,slit=.115): # 望远镜圆顶：开着天窗，里面亮灯，镜筒探出来
    g=u*(hgt(u[None])[0]-.04); _,p,q=basis(u); f=np.array([az,-.10,1.]); f=norm(f-u*(f@u)); s=np.cross(u,f); cyl(g,u,0,r*.34,r*1.05,steel,48); cyl(g,u,r*.34,r*.40,r*1.12,dark,48); o=g+u*r*.40
    th=np.linspace(0,np.pi/2,40); ph=np.linspace(0,2*np.pi,121); T,P=np.meshgrid(th,ph,indexing='ij'); X=r*np.cos(T)*np.cos(P); Y=r*np.cos(T)*np.sin(P); Z=r*np.sin(T); V=o+X[...,None]*f+Y[...,None]*s+Z[...,None]*u; i=np.arange(T.size).reshape(T.shape); F=np.stack([i[:-1,:-1],i[:-1,1:],i[1:,1:],i[1:,:-1]],-1).reshape(-1,4)
    m=lambda A:(A[:-1,:-1]+A[1:,1:])/2; hole=(np.abs(m(Y))<slit*r)&(m(X)>-.22*r)&(m(Z)>.10*r); mesh('dm',V.reshape(-1,3),F[~hole.ravel()],white,True)
    for e in(-1,1): # 天窗两边的轨道
        t=np.linspace(.10,1.80,18); pt=o+np.cos(t)[:,None]*f*r*1.015+np.sin(t)[:,None]*u*r*1.015+e*s*slit*r*1.08; beam(pt[:-1],pt[1:],.075*r,steel)
    lathe(o+u*.05*r,u,[(.001,0),(.55*r,0)],warm,24); a=norm(f*math.cos(el)+u*math.sin(el)); c=o+u*.28*r; lathe(c,a,[(.001,0),(.15*r,0),(.15*r,.55*r),(.18*r,.58*r),(.18*r,1.12*r),(.15*r,1.12*r),(.13*r,.95*r),(.001,.95*r)],steel,24,False); cyl(c,a,.60*r,.68*r,.20*r,org)
    n=int(16+20*r); t=np.arange(n)/n*2*np.pi; d=np.cos(t)[:,None]*p+np.sin(t)[:,None]*q; boxes('w',g+u*r*.20+d*r*1.06,np.tile([.075,.03,.05],(n,1)),np.cross(d,u),d,np.tile(u,(n,1)),lamp); return g
off=lambda x,y:norm(OB*R+e0*x+n0*y); e0,n0,_=[x[0] for x in frame(np.array([math.asin(OB[2])]),np.array([math.atan2(OB[1],OB[0])]))]
D_=[dome(off(x,y),r,a,l) for x,y,r,a,l in((0,0,1.35,-.35,.95),(-2.05,.75,.72,-.9,.7),(-1.65,-1.10,.56,.1,.9),(.35,2.05,.64,-.6,.7),(1.6,-1.2,.46,.4,.7),(-.45,-2.05,.36,-.5,.8))]
for a,b in((0,1),(0,2),(0,3),(0,4),(2,5)): beam([D_[a]*1.012],[D_[b]*1.012],.13,steel); s_=np.linspace(.2,.8,7)[:,None]; boxes('cl',(D_[a]*(1-s_)+D_[b]*s_)*1.022,np.full((7,3),.05),np.tile(e0,(7,1)),np.tile(n0,(7,1)),np.tile(OB,(7,1)),lamp)
hut=lambda n,x,y,sp:[(lambda u:(u*(hgt(u)+.05)[:,None],*frame(np.arcsin(u[:,2]),np.arctan2(u[:,1],u[:,0]))))(norm_(OB*R+(x+ir.normal(0,sp,(n,1)))*e0+(y+ir.normal(0,sp,(n,1)))*n0))][0]
for x,y,sp,n in((0,0,1.25,220),(-2.2,-.4,.6,70)): c,E_,N_,U_=hut(n,x,y,sp); boxes('hut',c,np.stack([ir.uniform(.07,.30,n),ir.uniform(.06,.16,n),ir.uniform(.06,.22,n)],-1),E_,N_,U_,steel); c,E_,N_,U_=hut(n,x,y,sp*1.1); boxes('hl',c+U_*.08,np.full((n,3),.038),E_,N_,U_,lamp)
for la,lo,r,h in((.98,-1.62,.55,.5),(.86,-1.95,.72,.6),(.66,-2.22,.48,.45),(-.52,-.92,.42,.4)): u=at(la,lo); dish(u*(hgt(u[None])[0]-.05),u,norm(u*.9+np.array([-.35,-.65,.45])),r,h,white,steel,red); u=u[None]+ir.normal(0,.05,(16,3)); u=norm_(u); E_,N_,U_=frame(np.arcsin(u[:,2]),np.arctan2(u[:,1],u[:,0])); boxes('hl',U_*(hgt(U_)+.05)[:,None],np.full((16,3),.045),E_,N_,U_,lamp)
P0=off(-2.6,-2.3); g=P0*(hgt(P0[None])[0]+.05); _,p,q=basis(P0); cyl(g,P0,-.1,.07,.62,dark,40) # 冰上停机坪和一路指示灯
t=np.arange(20)/20*2*np.pi; boxes('pl',g+P0*.09+(np.cos(t)[:,None]*p+np.sin(t)[:,None]*q)*.55,np.full((20,3),.05),np.tile(p,(20,1)),np.tile(q,(20,1)),np.tile(P0,(20,1)),lamp); s_=np.linspace(.12,.9,16)[:,None]; w=norm_(P0*(1-s_)+OB*s_); boxes('rl',w*(hgt(w)+.05)[:,None],np.full((16,3),.05),np.tile(p,(16,1)),np.tile(q,(16,1)),w,lamp)
beam([D_[0]+OB*1.6,D_[3]+OB*.7],[D_[0]+OB*3.0,D_[3]+OB*2.2],.05,steel); boxes('rd',np.stack([D_[0]+OB*3.05,D_[3]+OB*2.25]),np.full((2,3),.10),np.tile(e0,(2,1)),np.tile(n0,(2,1)),np.tile(OB,(2,1)),red)
def curtain(c,ang,h,col,st,seed): # 极光：绕磁极一圈的光幕，往上渐隐
    m=bpy.data.materials.new('au'); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); N=nt.nodes.new; l=nt.links.new; a=N('ShaderNodeAttribute'); a.attribute_name='ax'; e=N('ShaderNodeEmission'); e.inputs['Color'].default_value=(*col,1); mu=N('ShaderNodeMath'); mu.operation='MULTIPLY'; mu.inputs[1].default_value=st; l(a.outputs['Fac'],mu.inputs[0]); l(mu.outputs[0],e.inputs['Strength']); tr=N('ShaderNodeBsdfTransparent'); ad=N('ShaderNodeAddShader'); o=N('ShaderNodeOutputMaterial'); l(e.outputs[0],ad.inputs[0]); l(tr.outputs[0],ad.inputs[1]); l(ad.outputs[0],o.inputs['Surface'])
    c,p,q=basis(c); n=900; t=np.arange(n)/n*2*np.pi; r=np.random.default_rng(seed); wv=sum(r.uniform(.3,1)/k*np.sin(k*t+r.uniform(0,6)) for k in range(2,9)); A=ang*(1+.13*wv); d=np.cos(A)[:,None]*c+np.sin(A)[:,None]*(np.cos(t)[:,None]*p+np.sin(t)[:,None]*q); z=np.linspace(0,1,16); hh=h*(.7+.3*np.sin(5*t+seed)); v=d[None]*(R+.35+z[:,None,None]*hh[None,:,None]); i=np.arange(16*n).reshape(16,n); j=np.roll(i,-1,1); ob=mesh('au',v.reshape(-1,3),np.stack([i[:-1],j[:-1],j[1:],i[1:]],-1).reshape(-1,4),m,True)
    ray=.55+.45*np.abs(np.sin(t*70+2*np.sin(t*9)))*np.clip(.6+.6*np.sin(3*t+seed),0,1); f=ob.data.attributes.new('ax','FLOAT','POINT'); f.data.foreach_set('value',((np.minimum(z*8,1)*(1-z)**1.8)[:,None]*ray).ravel().astype('f'))
    for k in('visible_shadow','visible_diffuse','visible_glossy'): setattr(ob,k,False)
curtain(at(1.02,-2.0),.34,2.1,(.10,1,.72),.20,3); curtain(at(1.02,-2.0),.38,1.5,(.20,.55,1),.15,5)
sun((-.92,.04,-.36),(1,.90,.78),3.6); sun((.93,.30,.12),(.06,.50,.62),.9); sun((.2,1,-.2),(.14,.44,.52),.22)
cam((0,-120,0),(0,0,0),ortho=31)
def pose(t,rig): rig.rotation_euler=(0,0,t)
