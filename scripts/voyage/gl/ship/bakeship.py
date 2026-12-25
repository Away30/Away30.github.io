# 飞船：合成一个网格，重新展开，把漆面、凹凸、缝隙的暗部烘成贴图，导出成显卡能直接用的小文件
import sys,os,time; sys.dont_write_bytecode=True; V=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'); sys.path.insert(0,V); os.environ['PIONEER'] # Pioneer 仓库的位置
src=open(V+'/ship.py').read(); g={'__file__':V+'/ship.py','__name__':'ship'}; exec(compile(src,'ship','exec'),g); import bpy,numpy as np
N=int(sys.argv[1]); SPP=int(sys.argv[2]); t0=time.time(); sc=g['build'](64,64,SPP); sc.render.threads_mode='FIXED'; sc.render.threads=2; vl=bpy.context.view_layer
hull=[o for o in bpy.data.objects if o.type=='MESH' and o.data.materials and o.data.materials[0].name=='hull']; disc=[o for o in bpy.data.objects if o.type=='MESH' and o not in hull]
for o in bpy.data.objects: o.select_set(False)
for o in hull:
    if o.data.users>1: o.data=o.data.copy()
    o.select_set(True)
vl.objects.active=hull[0]; bpy.ops.object.convert(target='MESH'); bpy.ops.object.join(); H=vl.objects.active; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); print('面',len(H.data.polygons),H.dimensions,flush=True)
H.data.uv_layers.new(name='bk'); H.data.uv_layers.active=H.data.uv_layers['bk']; print([u.name for u in H.data.uv_layers])
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15,island_margin=.0016,area_weight=.3); bpy.ops.object.mode_set(mode='OBJECT'); H.data.uv_layers['UVMap'].active_render=True; print('展开',time.time()-t0,flush=True)
M=bpy.data.materials['hull']; T=M.node_tree; b=T.nodes['Principled BSDF']; L=T.links; out=[n for n in T.nodes if n.type=='OUTPUT_MATERIAL'][0]; im=bpy.data.images.new('bk',N,N,float_buffer=True); im.colorspace_settings.name='Non-Color'; tn=T.nodes.new('ShaderNodeTexImage'); tn.image=im; T.nodes.active=tn
# 原来的贴图节点没接坐标时用“渲染用”的那层展开，正好是旧的
sc.render.bake.margin=6; sc.render.bake.use_clear=True; R={}
def grab(k): a=np.empty(N*N*4,'f'); im.pixels.foreach_get(a); R[k]=a.reshape(N,N,4)[::-1,:,:3].astype('f2'); print(k,round(time.time()-t0),R[k].mean(),flush=True)
def bake(k,**kw): bpy.ops.object.bake(**kw); grab(k)
sc.cycles.samples=SPP; bake('nor',type='NORMAL',normal_space='OBJECT'); bake('ao',type='AO'); sc.cycles.samples=max(2,SPP//4); bake('emi',type='EMIT')
E=T.nodes.new('ShaderNodeEmission'); L.new(E.outputs[0],out.inputs[0])
for k,s in(('col','Base Color'),('met','Metallic'),('rgh','Roughness')):
    i=b.inputs[s]; [L.remove(l) for l in list(E.inputs[0].links)]; 
    if i.links: L.new(i.links[0].from_socket,E.inputs[0])
    bake(k,type='EMIT')
m=H.data; m.calc_loop_triangles(); n=len(m.loop_triangles); li=np.empty(n*3,'i4'); m.loop_triangles.foreach_get('loops',li); vi=np.empty(n*3,'i4'); m.loop_triangles.foreach_get('vertices',vi); co=np.empty(len(m.vertices)*3,'f'); m.vertices.foreach_get('co',co); co=co.reshape(-1,3); uv=np.empty(len(m.loops)*2,'f'); m.uv_layers['bk'].data.foreach_get('uv',uv); uv=uv.reshape(-1,2)
P=co[vi]; U=uv[li]; key=np.round(np.concatenate([P*200,U*16384],1)).astype('i8'); _,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); print('顶点',len(first),'三角',n)
D=[]
for o in disc:
    o.data.calc_loop_triangles(); D.append((o.data.materials[0].name.split('.')[0],np.array([[*(o.matrix_world@o.data.vertices[v].co)] for t in o.data.loop_triangles for v in t.vertices],'f')))
np.savez(f'ship.npz',P=P[first],U=U[first],I=inv.reshape(-1).astype('i4'),disc=np.concatenate([d for _,d in D]),dm=np.concatenate([[int(k=='hot')]*len(d) for k,d in D]),**R); print('DONE',time.time()-t0)
