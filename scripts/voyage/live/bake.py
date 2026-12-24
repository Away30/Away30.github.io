# 展开贴面：python bake.py <名字> <每块边长> <采样> [ice]。输出 bake/<名>.npz：底色、法线、自发光、环境遮蔽、高度、固定灯的照明
from scene import *; which,N,SPP=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); ICE='ice' in sys.argv; g=build(which,.75 if N>=700 else .4); import bpy,numpy as np,OpenEXR; sc=g['sc']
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
sc.render.resolution_x=3*N; sc.render.resolution_y=2*N; sc.render.image_settings.media_type='MULTI_LAYER_IMAGE'; sc.render.image_settings.file_format='OPEN_EXR_MULTILAYER'; sc.render.image_settings.color_depth='16'; f=os.path.abspath(f'bake/{tag}.exr'); sc.render.filepath=f; t=time.time(); bpy.ops.render.render(write_still=True); print('RENDER',round(time.time()-t,1),flush=True)
ch={}
for q in OpenEXR.File(f).parts: ch[(q.name() if callable(q.name) else q.name).split('.')[-1]]=q.channels
def get(n): c=ch[n]; k=sorted(c,key=lambda k:'XYZ'.find(k[-1])); return np.asarray(c[k[0]].pixels,'f') if len(k)==1 else np.stack([np.asarray(c[x].pixels,'f') for x in k],-1)
p=get('Position'); nm=get('Normal'); print(p.shape,nm.shape)
np.savez(f'bake/{tag}.npz',alb=get('Diffuse Color')[...,:3].astype('f2'),nor=nm[...,:3].astype('f2'),emi=get('Emission')[...,:3].astype('f2'),ao=get('Ambient Occlusion')[...,0].astype('f2'),fix=get('Diffuse Direct')[...,:3].astype('f2'),pos=(p[...,:3]-C).astype('f'),R=R)
os.remove(f); print('DONE',tag,round(time.time()-t,1))

# 核对：每个像素的方向和贴面坐标的约定一致
y,x=np.mgrid[0:2*N,0:3*N]; un=lambda w:np.sign(w)*(1.2732395-np.sqrt(np.maximum(1.2732395**2-4*.2732395*np.abs(w),0)))/(2*.2732395); s=N/(N-4); a=un(((x%N+.5)/N*2-1)*s); b=un(((y%N+.5)/N*2-1)*s); fc=x//N+3*(y//N); o=np.ones_like(a)
D=np.select([fc[...,None]==i for i in range(6)],[np.stack(v,-1) for v in((o,a,b),(-o,a,b),(a,o,b),(a,-o,b),(a,b,o),(a,b,-o))]); D/=np.linalg.norm(D,axis=-1,keepdims=True); q=p[...,:3]-C; q/=np.linalg.norm(q,axis=-1,keepdims=True)+1e-9; print('方向最大偏差（度）',np.degrees(np.arccos(np.clip((D*q).sum(-1),-1,1))).max().round(3),'应小于一个像素',round(90/N*1.3,3))
h=np.linalg.norm(p[...,:3]-C,axis=-1)-R; print('高度',h.min().round(2),h.max().round(2),'灯',get('Emission').max().round(2),'固定灯',get('Diffuse Direct').max().round(2),'AO',get('Ambient Occlusion').min().round(2))
