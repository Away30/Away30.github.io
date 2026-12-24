# 飞船。模型是开源太空游戏 Pioneer 的 Malabar 货船（CC BY-SA 3.0，见 img/voyage/CREDITS.txt），这里重新上漆、打光、装发动机。
#   PIONEER=<pioneer 仓库> python ship.py atlas <输出目录> <第几份> <共几份>    60 个朝向
#   PIONEER=<pioneer 仓库> python ship.py still <输出.png> <机位方位角> <仰角> [宽 高 采样]
import sys,json,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import *; import dae; from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view as w2c
D=os.environ['PIONEER']+'/data/models/ships/malabar/'; TMP=os.environ.get('TMPDIR','/tmp')
NOZ=[(sx*12.9,-22.3,z,1.55) for sx in(-1,1) for z in(4.0,-1.15)]+[(0,-28.4,4.4,2.5)]     # 喷口中心与半径；船头朝 +Y
N=60; A0,A1=30,330                                                        # 机位方位角：0 = 正后方，90 = 侧面船头向右，180 = 正前方，270 = 侧面船头向左
def aftmask(): # 前后两段分色：沿贴图里带齿的那条接缝
    n=1024; x=(np.arange(n)+.5)/n*800; y=(np.arange(n)+.5)/n*600; m=(y[:,None]>(284+38*np.exp(-((x-400)/115)**2))[None]).astype('f4')[::-1]
    im=bpy.data.images.new('aft',n,n); im.colorspace_settings.name='Non-Color'; im.pixels.foreach_set(np.stack([m,m,m,m*0+1],-1).ravel()); im.pack(); return im
def hull():
    M=bpy.data.materials.new('hull'); M.use_nodes=True; T=M.node_tree; n=T.nodes; L=T.links; b=n['Principled BSDF']
    def put(s,v): L.new(v,s) if hasattr(v,'links') else setattr(s,'default_value',v)
    def tex(im,cs=None):
        t=n.new('ShaderNodeTexImage'); t.image=im if cs is None else bpy.data.images.load(D+im)
        if cs: t.image.colorspace_settings.name=cs
        return t.outputs[0]
    def mixc(f,a,c,mode='MIX'):
        m=n.new('ShaderNodeMix'); m.data_type='RGBA'; m.blend_type=mode
        for k,v in zip([i for i in m.inputs if i.enabled],(f,a,c)): put(k,v)
        return [o for o in m.outputs if o.enabled][0]
    def ramp(f,x,y,a,c): m=n.new('ShaderNodeMapRange'); [put(i,v) for i,v in zip(m.inputs,(f,x,y,a,c))]; return m.outputs[0]
    pos=n.new('ShaderNodeNewGeometry').outputs['Position']
    def noise(scale,sq=(1,1,1),detail=8): m=n.new('ShaderNodeMapping'); m.inputs['Scale'].default_value=sq; L.new(pos,m.inputs[0]); t=n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=detail; L.new(m.outputs[0],t.inputs['Vector']); return t.outputs['Fac']
    blot,run,patch=noise(.16),noise(.9,(1,.10,1),5),noise(.055,detail=2)
    diff,spec,glow=tex('malabar_diff.dds','sRGB'),tex('malabar_spec.dds','Non-Color'),tex('malabar_glow.dds','Non-Color'); sp=n.new('ShaderNodeSeparateColor'); L.new(tex('pattern01.dds','Non-Color'),sp.inputs[0]); aft=tex(aftmask())
    uv=n.new('ShaderNodeSeparateXYZ'); L.new(n.new('ShaderNodeTexCoord').outputs['UV'],uv.inputs[0])
    paint=mixc(aft,(.335,.360,.372,1),(.062,.075,.085,1))                                  # 船身灰白，动力段深灰
    paint=mixc(ramp(patch,.45,.55,0,.22),paint,(.15,.18,.20,1)); paint=mixc(ramp(blot,.50,.78,0,.42),paint,(.10,.085,.07,1)); paint=mixc(ramp(run,.55,.78,0,.30),paint,(.06,.055,.05,1))
    paint=mixc(sp.outputs[0],paint,mixc(ramp(blot,.42,.72,0,.65),(.50,.115,.018,1),(.17,.045,.015,1)))   # 橙色识别条，带磨损
    col=mixc(1.,paint,diff,'MULTIPLY'); wear=ramp(spec,.25,.9,0,.55); put(b.inputs['Base Color'],mixc(wear,col,(.34,.32,.29,1)))
    put(b.inputs['Metallic'],ramp(spec,.1,.9,.25,.8)); put(b.inputs['Roughness'],ramp(blot,.35,.65,.34,.62))
    bev=n.new('ShaderNodeBevel'); bev.samples=6; bev.inputs[0].default_value=.2; bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.5; bp.inputs['Distance'].default_value=.12; L.new(diff,bp.inputs['Height']); L.new(bev.outputs[0],bp.inputs['Normal']); L.new(bp.outputs[0],b.inputs['Normal'])
    cock=ramp(uv.outputs['Y'],.950,.952,0,1); put(b.inputs['Emission Color'],mixc(cock,(1,.50,.17,1),(.42,.80,.92,1))); e=n.new('ShaderNodeMath'); e.operation='MULTIPLY'; put(e.inputs[0],ramp(glow,.35,.6,0,1)); put(e.inputs[1],ramp(cock,0,1,2.3,.9)); put(b.inputs['Emission Strength'],e.outputs[0])
    return M
def disc(c,r0,r1,m,k=48):
    t=np.linspace(0,2*np.pi,k,endpoint=False); v=[(c[0]+r*math.cos(a),c[1],c[2]+r*math.sin(a)) for r in(r0,r1) for a in t]; mesh('d',v,[(i,(i+1)%k,k+(i+1)%k,k+i) for i in range(k)],m)
def build(w,h,spp):
    sc=reset(w,h,spp); sc.render.film_transparent=True; O=dae.load(D+'malabar_hi.dae',skip=('decal','gear','wheel','strut','coll')); m=hull()
    for o in O: o.data.materials.clear(); o.data.materials.append(m)
    hot=mat('hot',(0,0,0),emit=(.55,.85,1),es=5); warm=mat('warm',(0,0,0),emit=(.10,.42,1),es=2.2)
    for x,y,z,r in NOZ[:4]: disc((x,-19.7,z),0,.62,hot); disc((x,-19.6,z),.62,1.35,warm)
    disc((0,-26.95,4.4),2.62,2.95,hot); disc((0,-26.93,4.4),2.95,3.25,warm)
    for x,y,z,e in((-12.9,-26.5,1.4,900),(12.9,-26.5,1.4,900),(0,-29.5,4.4,260)):
        l=bpy.data.lights.new('p','POINT'); l.color=(.20,.55,1); l.energy=e; l.shadow_soft_size=1.2; o=bpy.data.objects.new('p',l); o.location=(x,y,z); sc.collection.objects.link(o)
    sun((-1,0,0),(1,.70,.46),12,3); sun((1,0,0),(.10,.55,.70),1.5,8); sun((0,0,-1),(.30,.50,.60),.35,10); return sc # 方向在 aim() 里定
C=Vector((0,-.3,1.3)); DIST=122
def aim(sc,az,el,lens=52): # 光跟着镜头走，不跟着船走：主光从画面右上、略偏后来，左边是青色补光，和 js/voyage.js 里 GLOBES 的太阳一致，船和星球的亮面在同一边
    for o in [o for o in bpy.data.objects if o.type=='CAMERA']: bpy.data.objects.remove(o)
    a,e=math.radians(az),math.radians(el); c=cam(C+Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*DIST,C,lens=lens); c.data.clip_end=5000
    from mathutils import Matrix
    for o,d in zip([o for o in bpy.data.objects if o.type=='LIGHT' and o.data.type=='SUN'],((-.89,-.44,.13),(.93,.05,-.30),(.2,-.2,-1))): # 镜头坐标：右、上、朝镜头
        q=c.rotation_euler.to_matrix(); o.rotation_euler=(q@Vector(d)).to_track_quat('-Z','Y').to_euler()
    bpy.context.view_layer.update(); return c
if __name__=='__main__':
    a=sys.argv[1:]
    if a[0]=='still': w,h,s=(list(map(int,a[4:7])) or [1200,760,48]); sc=build(w,h,s); aim(sc,float(a[2]),float(a[3])); render(a[1]); sys.exit()
    out,k,n=a[1],int(a[2]),int(a[3]); os.makedirs(out,exist_ok=True); sc=build(640,400,int(os.environ.get('SPP','40'))); J={}
    for i in range(k,N,n):
        c=aim(sc,A0+(A1-A0)*i/(N-1),9); q=lambda v:[round(t,4) for t in(lambda r:(r.x,1-r.y))(w2c(sc,c,Vector(v)))]
        J[i]=dict(noz=[q((x,y,z)) for x,y,z,r in NOZ],aft=[q((x,y-20,z)) for x,y,z,r in NOZ]); render(f'{out}/{i:02d}.png')
    json.dump(J,open(f'{out}/{k}.json','w'))
