# 星环俯视图（火星轨道环、土星环）：python ringtop.py <名> <像素>。星球拿掉，沿环的轴往下看；影子在网页里另算
from scene import *; which,PX=sys.argv[1],int(sys.argv[2])
g=build(which,.2,lambda s:s.replace('S0=np.array(','KP2={o_.name for o_ in bpy.data.objects}\nS0=np.array(',1) if which=='saturn' else s); import bpy,numpy as np; from mathutils import Matrix; sc=g['sc']; M=np.asarray(g['M'],float); W={'mars':31.8,'saturn':41.2}[which]
for o in list(bpy.data.objects):
    if o.type!='MESH': continue
    if o.name in('body',) or (which=='saturn' and o.name not in g['KP2']): bpy.data.objects.remove(o); continue
    if which=='mars':
        v=np.empty(len(o.data.vertices)*3,'f'); o.data.vertices.foreach_get('co',v); v=v.reshape(-1,3); r=np.linalg.norm(v,axis=1)
        if r.max()<12.0 and r.max()<11.2: bpy.data.objects.remove(o)
cd=bpy.data.cameras.new('tc'); C=bpy.data.objects.new('tc',cd); sc.collection.objects.link(C); sc.camera=C; cd.type='ORTHO'; cd.ortho_scale=W; cd.clip_end=500; m=Matrix(M.tolist()).to_4x4(); m.translation=(M[:,2]*100).tolist(); C.matrix_world=m
e=os.path.abspath(f'prop/r_{which}.exr'); sc.render.film_transparent=True; sc.render.image_settings.file_format='OPEN_EXR'; sc.render.image_settings.color_mode='RGBA'; sc.render.image_settings.color_depth='16'; sc.cycles.samples=24; sc.render.resolution_x=sc.render.resolution_y=PX; sc.render.filepath=e; t=time.time(); bpy.ops.render.render(write_still=True)
im=bpy.data.images.load(e); im.colorspace_settings.name='Non-Color'; p=np.empty(PX*PX*4,'f'); im.pixels.foreach_get(p); os.remove(e); np.save(f'prop/ring_{which}.npy',p.reshape(PX,PX,4)[::-1].astype('f2')); print('DONE ringtop',which,round(time.time()-t,1),'W',W)
