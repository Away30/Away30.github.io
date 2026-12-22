# 飞船：长条重型货船，尾部发动机组。渲染一组从侧面转到正后方的姿态
import sys,json,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import *; from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view as w2c
KIND,N,OUT=sys.argv[1],int(sys.argv[2]),sys.argv[4]; os.makedirs(OUT,exist_ok=True); sc=reset(720,480,int(sys.argv[3])); sc.render.film_transparent=True
hull=mat('hull',(.20,.225,.235),.5,.35,var=1.5); dark=mat('dark',(.045,.055,.06),.55,.4); org=mat('org',(.55,.17,.035),.5,.1,var=2); lamp=mat('lamp',emit=(1,.42,.09),es=1.6); head=mat('head',emit=(.75,.92,1),es=3.5); cold=mat('cold',emit=(.55,.9,1),es=1.6); core=mat('core',emit=(.62,.88,1),es=3)
I=np.eye(3); 
def add(L,m): # L: (中心, 尺寸)
    c=np.array([l[0] for l in L],float); s=np.array([l[1] for l in L],float); n=len(L); boxes('b',c,s,np.tile(I[0],(n,1)),np.tile(I[1],(n,1)),np.tile(I[2],(n,1)),m)
A,B,O,W,C=[],[],[],[],[]           # 船头朝 +Y，右 +X，上 +Z
for y0,y1,w,h in((-5.2,-3.4,2.3,1.5),(-3.4,-.6,1.5,1.05),(-.6,2.6,1.9,1.25),(2.6,4.6,1.35,.95),(4.6,5.8,.8,.6)):
    A.append(((0,(y0+y1)/2,0),(w,y1-y0,h))); B.append(((0,y1-.06,0),(w*1.06,.14,h*1.08))); B.append(((0,(y0+y1)/2,-h*.55),(w*.55,(y1-y0)*.9,.22)))
for s in(-1,1): # 侧挂货舱、散热翼
    for y in(-2.6,-1.5): A.append(((s*1.28,y,0),(.85,.95,.8))); O.append(((s*1.30,y,.42),(.6,.7,.06)))
    A.append(((s*2.15,-4.1,0),(2.2,1.25,.12))); B.append(((s*3.3,-4.2,0),(.16,2.3,.55))); O.append(((s*3.3,-3.2,0),(.2,.5,.6)))
    W.append(((s*3.41,-4.2,.1),(.03,1.5,.05))); A.append(((s*.72,1.2,.78),(.22,2.4,.36))); W.append(((s*.96,1.1,.12),(.03,2.6,.05))); W.append(((s*1.16,-4.3,.3),(.03,1.4,.05)))
A.append(((0,3.1,.68),(.62,.95,.5))); C.append(((0,3.6,.74),(.46,.04,.12))); A.append(((0,-4.2,1.0),(.5,1.3,.55))); B.append(((0,-4.5,1.7),(.07,.5,1.2))); O.append(((0,1.0,.66),(.8,1.5,.05)))
def onhull(n,lo,hi,hh,wmin):
    out=[]
    for _ in range(n):
        y=rng.uniform(-5.1,4.5); w,h=((2.3,1.5) if y<-3.4 else (1.5,1.05) if y<-.6 else (1.9,1.25) if y<2.6 else (1.35,.95)); s=rng.uniform(lo,hi,2)*[1,1.8]; z=rng.uniform(.02,hh)
        f=rng.integers(0,4); 
        if f<2: out.append(((rng.uniform(-.46,.46)*w,y,(1,-1)[f]*h/2),(s[0],s[1],z)))
        else: out.append((((1,-1)[f-2]*w/2,y,rng.uniform(-.46,.46)*h),(z,s[1],s[0])))
    return out
A+=onhull(900,.04,.22,.10,0); B+=onhull(650,.03,.2,.12,0); W+=[(c,(s[0]*.6,s[1]*.6,.02) if abs(c[2])>.4 else (.02,.05,.025)) for c,s in onhull(90,.03,.06,.03,0)]
noz=[(-.62,-5.2,.30),(.62,-5.2,.30),(-.62,-5.2,-.34),(.62,-5.2,-.34),(-3.3,-5.3,0),(3.3,-5.3,0)]
for (x,y,z),r in zip(noz,(.42,.42,.42,.42,.24,.24)):
    th=np.linspace(0,2*np.pi,40,endpoint=False); prof=[(r*.62,.35),(r*.8,0),(r*1.02,-.55),(r*.9,-.55),(r*.55,.05)]
    v=[(x+q*math.cos(t),y+d,z+q*math.sin(t)) for q,d in prof for t in th]; f=[(i*40+k,i*40+(k+1)%40,(i+1)*40+(k+1)%40,(i+1)*40+k) for i in range(4) for k in range(40)]; mesh('n',v,f,dark,True)
    v=[(x,y-.1,z)]+[(x+r*.7*math.cos(t),y-.1,z+r*.7*math.sin(t)) for t in th]; mesh('nc',v,[(0,1+(k+1)%40,1+k) for k in range(40)],core)
add([((s*.24,5.83,z),(.15,.06,.13)) for s in(-1,1) for z in(-.12,.14)]+[((s*.54,4.64,.28),(.14,.05,.10)) for s in(-1,1)],head)
for L,m in((A,hull),(B,dark),(O,org),(W,lamp),(C,cold)): add(L,m)
sun((-.75,.25,-.5),(1,.52,.22),4.2); sun((.9,.35,-.1),(.10,.55,.66),1.3); sun((.05,.5,-1),(.35,.6,.7),.55)
# 两组姿态都从同一个侧后方停泊角度开始：rear 转到正后方（出航），front 转到船头朝镜头（返航）
e=lambda t:t*t*(3-2*t); J=[]
for i in range(N):
    t=e(i/(N-1)); az=math.radians(58*(1-t) if KIND=='rear' else 58+104*t); el=math.radians(9+5*t); d=26; bank=(.42 if KIND=='rear' else -.36)*math.sin(math.pi*t)
    p=(-d*math.sin(az)*math.cos(el),-d*math.cos(az)*math.cos(el),d*math.sin(el))
    for o in [o for o in bpy.data.objects if o.type=='CAMERA']: bpy.data.objects.remove(o)
    c=cam(p,(0,-.2,.1),lens=62); c.rotation_euler=(c.rotation_euler.to_quaternion()@__import__('mathutils').Quaternion((0,0,1),-bank)).to_euler(); bpy.context.view_layer.update()
    q=lambda v:[round(x,4) for x in (lambda r:(r.x,1-r.y))(w2c(sc,c,Vector(v)))]
    J.append(dict(noz=[q((x,y-.5,z)) for x,y,z in noz],aft=[q((x,y-3.5,z)) for x,y,z in noz])); render(f'{OUT}/{KIND}{i:02d}.png')
json.dump(J,open(f'{OUT}/{KIND}.json','w'))
