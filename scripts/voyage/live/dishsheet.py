# 天线小图：python dishsheet.py <moon|uranus>。天线朝向和视线的夹角 0–180 度，每 15 度一格；上排晒得到太阳，下排在暗面
from scene import *; which=sys.argv[1]; import math
g=build(which,.12); import bpy,numpy as np; from mathutils import Matrix,Vector; sc=g['sc']
for o in list(bpy.data.objects):
    if o.type in('MESH','LIGHT','CAMERA'): bpy.data.objects.remove(o)
FW=bpy.data.objects.new('fw',None); sc.collection.objects.link(FW); a0=np.array([0,0,1.]); g['dish'](np.array([0,0,-.9]),a0,a0,1,.9,g['white'],g['steel'],g['red']); bpy.context.view_layer.update()
for o in bpy.data.objects:
    if o.type=='MESH': o.parent=FW
cd=bpy.data.cameras.new('c'); C=bpy.data.objects.new('c',cd); sc.collection.objects.link(C); sc.camera=C; cd.type='ORTHO'; cd.ortho_scale=2.5; C.location=(0,0,20)
K={'moon':((1,.42,.15),6.4,(.08,.55,.68),.95),'uranus':((1,.90,.78),3.6,(.06,.50,.62),.9)}[which]
def sun(d,col,e):
    l=bpy.data.lights.new('s','SUN'); l.color=col; l.energy=e; o=bpy.data.objects.new('s',l); sc.collection.objects.link(o); o.rotation_euler=Vector(d).to_track_quat('Z','Y').to_euler(); return o
key=sun((.55,.55,.65),K[0],K[1]); fill=sun((.62,.40,.66),K[2],K[3]*1.15); PX=192
sc.render.film_transparent=True; sc.render.image_settings.file_format='OPEN_EXR'; sc.render.image_settings.color_mode='RGBA'; sc.render.image_settings.color_depth='16'; sc.cycles.samples=32; sc.render.resolution_x=sc.render.resolution_y=PX; out=np.empty((2,13,PX,PX,4),'f2')
for r in(0,1):
    key.hide_render=r==1
    for k in range(13):
        FW.rotation_euler=(0,k*15*math.pi/180,0); e=os.path.abspath(f'prop/t_d{which}.exr'); sc.render.filepath=e; bpy.ops.render.render(write_still=True); im=bpy.data.images.load(e); im.colorspace_settings.name='Non-Color'; p=np.empty(PX*PX*4,'f'); im.pixels.foreach_get(p); bpy.data.images.remove(im); os.remove(e); out[r,k]=p.reshape(PX,PX,4)[::-1]
np.save(f'prop/dish_{which}.npy',out); print('DONE dish')
