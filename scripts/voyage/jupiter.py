# 标签 / 木星：木星前面一颗冰封的卫星，冰原上铺着工业城市，行星发动机正在点火
R=10; I_=np.asarray(Image.open(TEX+'/jupiter.webp').convert('RGB'),float)/255; T=I_@[.3,.59,.11]; T=np.roll(T,int(-.10*T.shape[1]),1)
def warp(u): return norm_(u+.012*np.stack([noise3(u*[1,1,3],5,3,seed=s) for s in(4,5,6)],-1))
norm_=lambda v:v/np.linalg.norm(v,axis=-1,keepdims=True)
cm=bpy.data.materials.new('gas'); cm.use_nodes=True; nt=cm.node_tree; b=nt.nodes['Principled BSDF']; at=nt.nodes.new('ShaderNodeAttribute'); at.attribute_name='col'; nt.links.new(at.outputs['Color'],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.9; b.inputs['Specular IOR Level'].default_value=.05
o=globe('body',lambda u:np.full(u.shape[:-1],float(R)),cm,ny=1100,nx=2400,smooth=True); co=np.empty(len(o.data.vertices)*3,'f'); o.data.vertices.foreach_get('co',co); u=co.reshape(-1,3)/R; w=warp(u)
l=samp(T,w); lo,hi=np.percentile(l,[3,97]); l=np.clip((l-lo)/(hi-lo),0,1); l=np.clip(l+.10*noise3(u*[1,1,14],2.2,4,seed=12),0,1)
C=np.stack([np.interp(l,[0,.25,.5,.75,1],c) for c in([.014,.075,.23,.36,.50],[.014,.022,.070,.150,.29],[.018,.014,.024,.060,.165])],-1); a=o.data.attributes.new('col','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.concatenate([C,np.ones((len(C),1))],-1).astype('f').ravel())
# 冰卫星
rr=3.9; C0=np.array([-6.6,-15,-4.3]); E_=luma(TEX+'/europa.webp',(2048,1024)); d0=norm([-.80,-.52,-.12])
def hgt(u): e=samp(E_,u); return rr+.16*(e-.5)-.05*np.clip(np.abs(noise3(u,3,3,seed=31))*-9+1,0,1)-.04*np.clip(np.abs(noise3(u,5,3,seed=32))*-9+1,0,1)+.03*noise3(u,9,3)
ice=mat('ice',(.24,.33,.38),.45,.0,var=1.1); steel=mat('steel',(.13,.155,.165),.5,.3,var=1.2); dark=mat('dark',(.028,.036,.042),.5,.3); org=mat('org',(.50,.15,.03),.5,.1,var=2)
lamp=mat('lamp',emit=(1,.36,.07),es=1.5); red=mat('red',emit=(1,.06,.04),es=1.6); core=mat('core',emit=(.65,.88,1),es=6)
globe('ice',hgt,ice,ny=900,nx=2000,center=C0)
EN=[norm(v) for v in([-.86,-.50,.05],[-.62,-.74,.26],[-.70,-.58,-.40],[-.93,-.12,.36],[-.28,-.90,-.02],[-.96,-.22,-.18],[-.36,-.84,-.42],[-.56,-.55,.62])]
nr=lambda u:np.min([np.arccos(np.clip(u@e,-1,1)) for e in EN],0)
city=lambda u,a,o_:(noise3(cell(u,30),1.6,3,seed=13)>.10)|(nr(u)<.34); k=dict(center=C0)
scatter(hgt,130000,lambda u,a,o_:city(u,a,o_)&(nr(u)>.09),gs(.075,.010,.008),steel,snap=130,**k); scatter(hgt,60000,lambda u,a,o_:city(u,a,o_)&(nr(u)>.09),gs(.05,.012,.012),dark,snap=130,**k); scatter(hgt,2600,lambda u,a,o_:city(u,a,o_)&(nr(u)>.16),lambda n:np.stack([rng.uniform(.03,.09,n),rng.uniform(.03,.09,n),rng.gamma(2,.04,n)+.04],-1),steel,snap=110,**k)
scatter(hgt,42000,lambda u,a,o_:city(u,a,o_)&(nr(u)>.09)&(noise3(u,6,2,seed=14)>0)&((np.abs(np.sin(a*36))<.2)|(np.abs(np.sin(o_*30))<.12)),wn(.018,.017),lamp,lift=.035,snap=170,**k); scatter(hgt,260,lambda u,a,o_:city(u,a,o_),wn(.01,.02),red,lift=.10,snap=170,**k)
for i,e in enumerate(EN):
    q=1.0+.16*math.sin(i*2.3); g=C0+e*(hgt(e[None])[0]-.04); lathe(g,e,[(.40*q,0),(.40*q,.05*q),(.35*q,.07*q),(.33*q,.20*q),(.29*q,.21*q),(.25*q,.46*q),(.27*q,.47*q),(.27*q,.51*q),(.20*q,.55*q),(.18*q,.76*q),(.22*q,.80*q),(.23*q,.90*q),(.17*q,.90*q),(.13*q,.80*q)],steel,40,False)
    _,a_,b_=basis(e)
    for z,r_,m,n,w in((.09,.38,lamp,26,.024),(.49,.285,lamp,20,.022),(.30,.30,dark,16,.05),(.65,.20,org,12,.05),(.86,.24,lamp,16,.02)): t=np.linspace(0,2*np.pi,n,endpoint=False); dr=np.cos(t)[:,None]*a_+np.sin(t)[:,None]*b_; boxes('e',g+e*z*q+dr*r_*q,np.tile([w,w*(1 if m is lamp else .7),w*(1 if m is lamp else 4)],(n,1)),np.cross(dr,e),dr,np.tile(e,(n,1)),m)
    lathe(g+e*.80*q,e,[(.001,0),(.14*q,0)],core,24); flame(g+e*.84*q,e,3.7*q,.20*q,(.10,.36,1),5.5); flame(g+e*.84*q,e,2.4*q,.10*q,(.55,.82,1),8)
    p=bpy.data.lights.new('fix','POINT'); p.color=(.22,.52,1); p.energy=46; p.shadow_soft_size=.25; po=bpy.data.objects.new('fixp',p); po.location=g+e*1.35; sc.collection.objects.link(po)
sun((-.95,.06,-.30),(1,.50,.24),4.4); sun((.93,.30,.12),(.24,.40,.62),.62); sun((.2,1,-.2),(.24,.40,.56),.16)
cam((-1.6,-120,0),(-1.6,0,0),ortho=29)
def pose(t,rig): rig.rotation_euler=(0,0,t*.8)
