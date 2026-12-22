# 渲染四颗星球的一组姿态：python world.py <moon|mars|jupiter|earth|ring> <边长> <采样> <姿态列表> <输出目录>
# 姿态是镜头绕星球自转轴转过的角度（度），光源跟镜头走，所以画面上看到的是星球在转、受光面不变。
import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE)
from kit import *; from PIL import Image
from mathutils import Vector
which,W,spp,poses,OUT=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),eval(sys.argv[4]),sys.argv[5]
TEX=os.environ.get('VOYAGE_TEX',os.path.join(HERE,'tex'))  # 星球底图目录（NASA 公有领域贴图，只取明暗当起伏用）
sc=reset(W,W,spp); D2R=math.pi/180
norm=lambda v:np.asarray(v,float)/np.linalg.norm(v)
def luma(p,size=None):
    im=Image.open(p).convert('L'); im=im.resize(size,Image.LANCZOS) if size else im; return np.asarray(im,float)/255
def samp(t,u):
    la=np.arcsin(np.clip(u[...,2],-1,1)); lo=np.arctan2(u[...,1],u[...,0]); h,w=t.shape; y=(.5-la/np.pi)*h-.5; x=((lo/(2*np.pi)+.5)*w-.5)
    y0=np.floor(y).astype(int); x0=np.floor(x).astype(int); fy,fx=y-y0,x-x0; g=lambda a,b:t[np.clip(a,0,h-1),b%w]
    return (g(y0,x0)*(1-fx)+g(y0,x0+1)*fx)*(1-fy)+(g(y0+1,x0)*(1-fx)+g(y0+1,x0+1)*fx)*fy
def globe(name,hgt,m,R=1,ny=1500,nx=3400,ext=.24,center=(0,0,0),smooth=False):
    la=np.linspace(-np.pi/2+1e-4,np.pi/2-1e-4,ny); lo=np.linspace(-np.pi-ext,ext,nx); LA,LO=np.meshgrid(la,lo,indexing='ij'); U=frame(LA,LO)[2]; V=U*hgt(U)[...,None]+np.array(center)
    i=np.arange(nx*ny).reshape(ny,nx); return mesh(name,V.reshape(-1,3),np.stack([i[:-1,:-1],i[:-1,1:],i[1:,1:],i[1:,:-1]],-1).reshape(-1,4),m,smooth)
def scatter(hgt,n,keep,size,m,lift=0,snap=240,center=(0,0,0),box=None):
    la0,la1,lo0,lo1=box or (-np.pi/2,np.pi/2,-np.pi-.24,.24)
    la=np.arcsin(rng.uniform(math.sin(la0),math.sin(la1),n)); lo=rng.uniform(lo0,lo1,n); la=np.round(la*snap/np.pi)*np.pi/snap; k=np.maximum(12,np.round(snap*2*np.cos(la))); lo=np.round(lo/(2*np.pi)*k)/k*2*np.pi
    E,N,U=frame(la,lo); q=keep(U,la,lo); E,N,U=E[q],N[q],U[q]; n=len(E)
    if not n: return 0
    s=size(n); sw=rng.random(n)<.22; s[sw]=s[sw][:,[1,0,2]]; boxes('b',U*(hgt(U)+lift+s[:,2]*.35)[:,None]+np.array(center),s,E,N,U,m); return n
def cell(u,k):
    la=np.arcsin(np.clip(u[...,2],-1,1)); lo=np.arctan2(u[...,1],u[...,0]); la=(np.floor(la*k/np.pi)+.5)*np.pi/k; q=np.maximum(8,np.round(2*k*np.cos(la))); lo=(np.floor(lo/(2*np.pi)*q)+.5)/q*2*np.pi
    return frame(la,lo)[2]
gs=lambda a,b,h:lambda n:np.stack([rng.gamma(2,a,n)+.03,rng.gamma(2,b,n)+.02,rng.gamma(2,h,n)+.02],-1)
wn=lambda l,w=.022:lambda n:np.stack([rng.gamma(1.6,l,n)+.02,np.full(n,w),np.full(n,w)],-1)
def beam(a,b,w,m): # 两点之间的梁
    a,b=np.atleast_2d(a).astype(float),np.atleast_2d(b).astype(float); T=b-a; L=np.linalg.norm(T,axis=1); T/=L[:,None]; r=np.where(np.abs(T[:,2:])<.9,[[0,0,1.]],[[1.,0,0]]); N=np.cross(T,r); N/=np.linalg.norm(N,axis=1)[:,None]
    boxes('beam',(a+b)/2,np.stack([L,np.full(len(L),w),np.full(len(L),w)],-1),T,N,np.cross(T,N),m)
def basis(d): d=norm(d); a=norm(np.cross(d,[0,0,1] if abs(d[2])<.95 else [1,0,0])); return d,a,np.cross(d,a)
def lathe(o,d,prof,m,n=48,smooth=True):
    d,a,b=basis(d); t=np.arange(n)/n*2*np.pi; r=np.array([p[0] for p in prof]); z=np.array([p[1] for p in prof])
    v=np.asarray(o,float)+d*z[:,None,None]+r[:,None,None]*(np.cos(t)[None,:,None]*a+np.sin(t)[None,:,None]*b); i=np.arange(len(prof)*n).reshape(len(prof),n); j=np.roll(i,-1,1)
    return mesh('l',v.reshape(-1,3),np.stack([i[:-1],j[:-1],j[1:],i[1:]],-1).reshape(-1,4),m,smooth)
def dish(p,up,aim,r,h,m,md,lampm): # 深空通信天线：塔架 + 抛物面 + 馈源
    p,up=np.asarray(p,float),norm(up); top=p+up*h; _,a,b=basis(up); c=[a*x+b*y for x,y in((1,1),(1,-1),(-1,-1),(-1,1))]
    lv=[(p+up*h*t,[p+up*h*t+q*r*(.34-.22*t) for q in c]) for t in np.linspace(0,1,6)]
    A,B=[],[]
    for (o0,q0),(o1,q1) in zip(lv,lv[1:]):
        for k in range(4): A+=[q0[k],q0[k],q1[k]]; B+=[q1[k],q1[(k+1)%4],q1[(k+1)%4]]
    beam(A,B,r*.055,md); aim=norm(aim); pr=[(r*x,r*(.10+.42*x*x)) for x in np.linspace(.02,1,14)]; lathe(top,aim,pr+[(r*x,r*(.06+.42*x*x)) for x in np.linspace(1,.02,14)],m)
    f=top+aim*r*.92; _,a,b=basis(aim); beam([top+aim*r*.5+q*r*.98 for q in(a,-a*.5+b*.87,-a*.5-b*.87)],[f]*3,r*.03,md); lathe(f-aim*r*.05,aim,[(.01,-.02*r),(r*.07,0),(r*.07,r*.12),(.01,r*.13)],lampm,12)
    boxes('dl',top+aim*r*.52+r*np.array([a,-a]),np.full((2,3),r*.05),np.tile(a,(2,1)),np.tile(b,(2,1)),np.tile(aim,(2,1)),lampm)
def flame(o,d,L,r,col,st): # 等离子焰：沿轴渐隐、边缘变淡的发光锥
    m=bpy.data.materials.new('fl'); m.use_nodes=True; n=m.node_tree; n.nodes.clear(); N=n.nodes.new; l=n.links.new
    at=N('ShaderNodeAttribute'); at.attribute_name='ax'; lw=N('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value=.35; e=N('ShaderNodeEmission'); e.inputs['Color'].default_value=(*col,1); tr=N('ShaderNodeBsdfTransparent'); ad=N('ShaderNodeAddShader'); o_=N('ShaderNodeOutputMaterial')
    inv=N('ShaderNodeMath'); inv.operation='SUBTRACT'; inv.inputs[0].default_value=1; l(lw.outputs['Facing'],inv.inputs[1]); p=N('ShaderNodeMath'); p.operation='POWER'; p.inputs[1].default_value=2.2; l(inv.outputs[0],p.inputs[0])
    q=N('ShaderNodeMath'); q.operation='MULTIPLY'; l(p.outputs[0],q.inputs[0]); l(at.outputs['Fac'],q.inputs[1]); s=N('ShaderNodeMath'); s.operation='MULTIPLY'; s.inputs[1].default_value=st; l(q.outputs[0],s.inputs[0]); l(s.outputs[0],e.inputs['Strength'])
    l(e.outputs[0],ad.inputs[0]); l(tr.outputs[0],ad.inputs[1]); l(ad.outputs[0],o_.inputs['Surface'])
    z=np.linspace(0,1,40); ob=lathe(o,d,[(r*(.55+1.5*x**.8*(1-x)**.25+.55*x),L*x) for x in z],m,40); a=ob.data.attributes.new('ax','FLOAT','POINT'); a.data.foreach_set('value',np.repeat((1-z)**1.9*(.25+.75*np.exp(-z*5)),40).astype('f'))
    for p_ in('visible_shadow','visible_diffuse','visible_glossy'): setattr(ob,p_,False)
def ringgeo(rad,wd,th,M,center,dark,steel,lamp,edge,lens,n=1500,grb=16000,duty=6): # 轨道环，M 把 xy 平面转到环面
    a=np.arange(n)/n*2*np.pi; T=np.stack([-np.sin(a),np.cos(a),0*a],-1); O=np.stack([np.cos(a),np.sin(a),0*a],-1); Z=np.tile([0,0,1.],(n,1)); r=lambda x:x@M.T; C=np.array(center); L=2*np.pi*rad/n; al=np.arange(n)
    def put(k,dr,dz,s,m): boxes('o',r(O[k]*(rad+dr)+Z[k]*dz)+C,s,r(T[k]),r(O[k]),r(Z[k]),m)
    z0=0*al[:,None]; put(al,z0,z0,np.tile([L*1.02,wd,th],(n,1)),dark)
    for e in(-1,1): put(al,np.full((n,1),e*wd*.5),z0,np.tile([L*1.02,.09,th*2.3],(n,1)),dark)
    k=rng.integers(0,n,grb); put(k,rng.uniform(-.5,.5,(grb,1))*wd,rng.choice([-1,1],(grb,1))*th*.55,np.stack([rng.gamma(2,.05,grb)+.02,rng.gamma(2,.03,grb)+.02,rng.gamma(2,.03,grb)+.02],-1),steel)
    k=rng.integers(0,n,lens); put(k,rng.uniform(-.48,.48,(lens,1))*wd,rng.choice([-1,1],(lens,1))*th*.85,np.stack([rng.gamma(1.5,.05,lens)+.02,np.full(lens,.025),np.full(lens,.025)],-1),lamp)
    q=al[(al//(n//38+1))%duty<duty-1]
    for e in(1,-1): put(q,np.full((len(q),1),e*(wd*.5+.05)),0*q[:,None],np.tile([L*1.02,.05,.06],(len(q),1)),edge)
    return lambda ang,dr,dz:r(np.array([math.cos(ang)*(rad+dr),math.sin(ang)*(rad+dr),dz]))+C
def rot(tilt,roll): cx,sx,cy,sy=math.cos(tilt),math.sin(tilt),math.cos(roll),math.sin(roll); return np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
exec(open(os.path.join(HERE,which+'.py'),encoding='utf8').read())
# 镜头和灯挂在同一个支架上，支架绕自转轴转
rig=bpy.data.objects.new('rig',None); sc.collection.objects.link(rig)
for o in bpy.data.objects:
    if o.type in('CAMERA','LIGHT') and not o.name.startswith('fix'): o.parent=rig
os.makedirs(OUT,exist_ok=True); import time
for i,(k,th) in enumerate(poses):
    if os.path.exists(f'{OUT}/{k:03d}.png' if k>=0 else f'{OUT}/a.png'): continue  # 渲过的跳过，可以断点续渲，也可以两个进程对着渲
    t=time.time(); pose(th*D2R,rig); sc.render.film_transparent=k<0  # k=-1：带透明通道的一张，用来做遮挡和静态图
    render(f'{OUT}/{k:03d}.png' if k>=0 else f'{OUT}/a.png'); print('POSE',which,k,round(time.time()-t,1),flush=True)
