# 展开贴面：python bake.py <名字> <每块边长> <采样> [ice]。输出 bake/<名>.npz：底色、法线、自发光、环境遮蔽、高度、固定灯的照明
from scene import *; which,N,SPP=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); ICE='ice' in sys.argv; g=build(which,float(os.environ.get("FINE","1"))); import bpy,numpy as np,OpenEXR; sc=g['sc']
C,R=(g['C0'],g['rr']) if ICE else (np.zeros(3),10.); START=R*(1.24 if not ICE else 1.32); tag=which+('_ice' if ICE else '')
lights=[[*[round(float(x),5) for x in -(np.array(o.matrix_world.to_3x3())@np.array([0,0,-1.]))],*[round(float(x),4) for x in o.data.color],round(o.data.energy,3)] for o in bpy.data.objects if o.type=='LIGHT' and o.data.type=='SUN'] if not bpy.context.view_layer.update() else 0
json.dump({'flames':g['FLAMES'],'dishes':g['DISHES'],'lights':lights},open(f'bake/{tag}.json','w'))
for o in list(bpy.data.objects): # 太阳在网页里实时算；只留跟着星球走的固定灯
    if o.type=='LIGHT' and not o.name.startswith('fix'): bpy.data.objects.remove(o)
cd=bpy.data.cameras.new('bk'); co=bpy.data.objects.new('bk',cd); sc.collection.objects.link(co); sc.camera=co; cd.type='CUSTOM'; cd.custom_mode='EXTERNAL'; cd.custom_filepath=os.path.abspath('bake.osl'); cd.clip_start=.001; cd.clip_end=START-R*.55
sc.cycles.shading_system=True; sc.cycles.device='CPU'; sc.render.engine='CYCLES'


P=cd.cycles_custom
for k,v in dict(NN=float(N),CX=float(C[0]),CY=float(C[1]),CZ=float(C[2]),START=float(START)).items(): P[k]=v
print({k:P[k] for k in P.keys()})
vl=sc.view_layers[0]; vl.use_pass_normal=vl.use_pass_diffuse_color=vl.use_pass_emit=vl.use_pass_ambient_occlusion=vl.use_pass_position=vl.use_pass_diffuse_direct=True
sc.world.node_tree.nodes['Background'].inputs[1].default_value=0; sc.world.light_settings.distance=.9*R/10*1.4; sc.cycles.max_bounces=1; sc.cycles.use_denoising=False; sc.cycles.use_adaptive_sampling=False; sc.cycles.samples=SPP; sc.render.film_transparent=True
sc.render.resolution_x=3*N; sc.render.resolution_y=2*N; sc.render.image_settings.media_type='MULTI_LAYER_IMAGE'; sc.render.image_settings.file_format='OPEN_EXR_MULTILAYER'; sc.render.image_settings.color_depth='16'; f=os.path.abspath(f'bake/{tag}.exr'); sc.render.filepath=f; t=time.time(); STR=int(os.environ.get('STRIPS','4')); H=2*N//STR; K={}
sc.render.use_border=True; sc.render.use_crop_to_border=True; sc.render.border_min_x=0; sc.render.border_max_x=1; sc.render.use_persistent_data=True
WANT=[('alb','Diffuse Color',3,'f2'),('nor','Normal',3,'f2'),('emi','Emission',3,'f2'),('ao','Ambient Occlusion',1,'f2'),('fix','Diffuse Direct',3,'f2'),('pos','Position',3,'f')]
for z in range(STR): # 一条一条渲染，内存只要整张的几分之一
    sc.render.border_max_y=1-z/STR; sc.render.border_min_y=1-(z+1)/STR; bpy.ops.render.render(write_still=True); ch={}
    for q in OpenEXR.File(f).parts: ch[(q.name() if callable(q.name) else q.name).split('.')[-1]]=q.channels
    for k,n,c,ty in WANT:
        C0=ch[n]; ks=sorted(C0,key=lambda k:'XYZ'.find(k[-1])); a=np.asarray(C0[ks[0]].pixels) if len(ks)==1 else np.stack([np.asarray(C0[x].pixels) for x in ks],-1); a=a if a.ndim==3 else a[...,None]; a=a[...,:c].astype('f')
        if k=='pos': a=a-C
        if k not in K: K[k]=np.empty((2*N,3*N,c),ty)
        assert a.shape[0]==H,a.shape; K[k][z*H:(z+1)*H]=a
    del ch; print('STRIP',z,round(time.time()-t,1),flush=True)
np.savez(f'bake/{tag}.npz',alb=K['alb'],nor=K['nor'],emi=K['emi'],ao=K['ao'][...,0],fix=K['fix'],pos=K['pos'],R=R)
os.remove(f); print('DONE',tag,round(time.time()-t,1)); sys.exit()
