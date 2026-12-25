# 前景物体（空间站这类）：python props.py <名>。按镜头绕行的角度各渲一张，画面中心对准它自己；转动的轮环单独渲一张正面
from scene import *; which=sys.argv[1]; import math
K="KEEP={o_.name for o_ in bpy.data.objects}\n"
edit={'earth':lambda s:s.replace('# 轨道空间站',K+'# 轨道空间站')}.get(which); g=build(which,.2,edit); import bpy,numpy as np; from mathutils import Matrix,Vector; sc=g['sc']; D=math.pi/180
KEEP=g['KEEP']; S0=np.array({'earth':g.get('S0'),'saturn':g.get('S0'),'pluto':g.get('S0'),'neptune':g.get('B0')}[which],float); HW={'earth':4.9,'saturn':8.2,'pluto':6.3,'neptune':5.0}[which]; NEAR0={'saturn':.5,'pluto':.4}.get(which,1); PX=int({'earth':520,'saturn':760,'pluto':640,'neptune':560}[which])
rel=lambda a:(1 if a>0 else -1)*(min(abs(a),6)*NEAR0+max(abs(a)-6,0)*.36); el=lambda a:-13*(1-math.cos(math.pi*min(abs(a),80)/80))/2
wheel={'earth':('wh','wl','wc'),'pluto':('wh','wd','wl','wl2')}.get(which,()); skip={'pluto':('nv',)}.get(which,())
P=[o for o in bpy.data.objects if o.type=='MESH' and o.name not in KEEP]; W=[o for o in P if o.name.split('.')[0] in wheel]
if which=='earth': W+=[o for o in P if o.name.split('.')[0]=='beam' and len(o.data.vertices)==48] # 轮辐
for o in list(bpy.data.objects):
    if o.type=='MESH' and (o.name in KEEP or o.name.split('.')[0] in skip): bpy.data.objects.remove(o)
P=[o for o in bpy.data.objects if o.type=='MESH']; wn={o.name for o in W}; FW=bpy.data.objects.new('fw',None); sc.collection.objects.link(FW)
for o in P: m=o.matrix_world.copy(); o.parent=FW; o.matrix_world=m
bpy.context.view_layer.update(); cd=bpy.data.cameras.new('pc'); C=bpy.data.objects.new('pc',cd); sc.collection.objects.link(C); sc.camera=C; cd.type='ORTHO'; cd.ortho_scale=2*HW; cd.clip_end=500
os.makedirs('prop',exist_ok=True); sc.render.film_transparent=True; sc.render.image_settings.file_format='OPEN_EXR'; sc.render.image_settings.color_mode='RGBA'; sc.render.image_settings.color_depth='16'; sc.cycles.samples=40; sc.render.resolution_x=sc.render.resolution_y=PX
def snap(f):
    if os.path.exists(f): return
    e=os.path.abspath(f'prop/t_{which}.exr'); sc.render.filepath=e; bpy.ops.render.render(write_still=True); im=bpy.data.images.load(e); im.colorspace_settings.name='Non-Color'; n=im.size[0]; p=np.empty(n*n*4,'f'); im.pixels.foreach_get(p); bpy.data.images.remove(im); os.remove(e); np.save(f,p.reshape(n,n,4)[::-1].astype('f2'))
for o in W: o.hide_render=True
AZ=[0]+[s*a for a in(8,20,35,55,80) for s in((1,) if which=='earth' else (-1,) if which=='pluto' else (1,-1))]; T0=time.time()
for a in AZ:
    FW.rotation_euler=(0,0,((a-rel(a)) if a else 0)*D); R=(Matrix.Rotation(a*D,4,'Z')@Matrix.Rotation(el(a)*D,4,'X')).to_3x3(); c=Matrix.Rotation(FW.rotation_euler[2],3,'Z')@Vector(S0.tolist()); m=(R@Matrix(((1,0,0),(0,0,-1),(0,1,0)))).to_4x4(); m.translation=c+R@Vector((0,-100,0)); C.matrix_world=m; snap(f'prop/{which}{a:+04d}.npy'); print('PROP',which,a,round(time.time()-T0,1),flush=True)
if W: # 轮环正面：沿自己的轴看
    FW.rotation_euler=(0,0,0); ax,a_,b_=[np.asarray(v,float) for v in(g['ax'],g.get('a_',g.get('p')),g.get('b_',g.get('q')))]; ax/=np.linalg.norm(ax); zs={'earth':(-.2,1.25),'pluto':(0,)}[which]
    for o in P: o.hide_render=o.name not in wn
    for i,z in enumerate(zs):
        for o in W: # 只留这一只轮子
            v=np.empty(len(o.data.vertices)*3,'f'); o.data.vertices.foreach_get('co',v); t=(v.reshape(-1,3)-S0)@ax; o.hide_render=bool(abs(t.mean()-z)>.5)
        m=Matrix(np.stack([a_,b_,np.cross(a_,b_)],1).tolist()).to_4x4(); s=1 if np.cross(a_,b_)@ax>0 else -1; c=S0+ax*z; m.translation=Vector((c+np.cross(a_,b_)*60).tolist()); C.matrix_world=m; cd.ortho_scale=4.6; sc.render.resolution_x=sc.render.resolution_y=320; snap(f'prop/{which}_w{i}.npy')
    json.dump(dict(S0=S0.tolist(),ax=ax.tolist(),a=a_.tolist(),b=b_.tolist(),z=zs),open(f'prop/{which}.json','w'))
print('DONE prop',which)
