# 巨环展开：一段 15° 的底色、灯、高度（24 段相同），加一整圈低清的光照分布（灯不跟着环转）
from scene import *; g=build('ring'); import bpy,numpy as np,OpenEXR,math; sc=g['sc']; Ri,Ro,DP,ST=g['Ri'],g['Ro'],g['DP'],g['ST']; OUTD={}
for o in bpy.data.objects:
    if o.type=='CAMERA': o.hide_render=True
cd=bpy.data.cameras.new('bk'); co=bpy.data.objects.new('bk',cd); sc.collection.objects.link(co); sc.camera=co; cd.type='CUSTOM'; cd.custom_mode='EXTERNAL'; cd.custom_filepath=os.path.abspath('strip.osl'); cd.clip_start=.001; cd.clip_end=60
sc.cycles.shading_system=True; vl=sc.view_layers[0]; vl.use_pass_diffuse_color=vl.use_pass_emit=vl.use_pass_ambient_occlusion=vl.use_pass_position=vl.use_pass_diffuse_direct=vl.use_pass_diffuse_indirect=vl.use_pass_normal=True
sc.world.light_settings.distance=.7; sc.cycles.use_denoising=False; sc.cycles.use_adaptive_sampling=False; sc.render.film_transparent=True; sc.render.image_settings.media_type='MULTI_LAYER_IMAGE'; sc.render.image_settings.file_format='OPEN_EXR_MULTILAYER'; sc.render.image_settings.color_depth='16'
VR={0:(Ri-1.0,Ro+1.4,0),1:(.6,-DP-.6,Ri-.75),2:(.6,-DP-.6,Ro+1.6)}
def shot(mode,a0,a1,w,h,spp):
    for k,v in dict(MODE=mode,A0=a0,A1=a1,V0=VR[mode][0],V1=VR[mode][1],RS=float(VR[mode][2])).items(): cd.cycles_custom[k]=v if k=='MODE' else float(v)
    sc.cycles.samples=spp; sc.render.resolution_x=w; sc.render.resolution_y=h; f=os.path.abspath('bake/ring%s%s.exr'%(os.environ['RM'],os.environ['RK'])); sc.render.filepath=f; t=time.time(); bpy.ops.render.render(write_still=True); ch={}
    for q in OpenEXR.File(f).parts: ch[(q.name() if callable(q.name) else q.name).split('.')[-1]]=q.channels
    os.remove(f); print('STRIP',mode,w,h,round(time.time()-t,1),flush=True)
    def get(n): c=ch[n]; k=sorted(c,key=lambda k:'XYZ'.find(k[-1])); return np.asarray(c[k[0]].pixels,'f') if len(k)==1 else np.stack([np.asarray(c[x].pixels,'f') for x in k],-1)
    return get
m,full=int(os.environ['RM']),os.environ['RK']=='full'; h={0:240,1:472,2:472}[m] # 相机参数在同一个进程里不会更新，所以每面每种各跑一个进程
if not full: get=shot(m,0,ST,384,h*2,28); p=get('Position')[...,:3]; OUTD.update({f'alb{m}':get('Diffuse Color')[...,:3],f'emi{m}':get('Emission')[...,:3],f'ao{m}':get('Ambient Occlusion')[...,0],f'pos{m}':p,f'hit{m}':get('Combined')[...,3],f'nor{m}':get('Normal')[...,:3]})
else: get=shot(m,0,2*math.pi,384,48,48); OUTD.update({f'irr{m}':get('Diffuse Direct')[...,:3]+get('Diffuse Indirect')[...,:3],f'iem{m}':get('Emission')[...,:3].max(-1),f'ihit{m}':get('Combined')[...,3]})
np.savez(f'bake/ring{m}{"f" if full else ""}.npz',**{k:np.nan_to_num(np.asarray(v,'f')) for k,v in OUTD.items()},rt=g['rt'],up=g['up'],c=g['c']); print('DONE ring',m,full)
