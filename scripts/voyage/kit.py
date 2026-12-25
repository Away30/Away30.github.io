import bpy, math, numpy as np
import os; THREADS=int(os.environ.get('THREADS','2'))
rng=np.random.default_rng(7)
def reset(w,h,spp):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
    sc.render.engine='CYCLES'; sc.cycles.samples=spp; sc.cycles.use_denoising=True; sc.cycles.max_bounces=4; sc.cycles.use_adaptive_sampling=True; sc.cycles.adaptive_threshold=.03
    sc.render.film_transparent=False; sc.cycles.transparent_max_bounces=24; sc.render.resolution_x=w; sc.render.resolution_y=h; sc.render.threads_mode='FIXED'; sc.render.threads=THREADS; sc.render.use_persistent_data=True; sc.cycles.seed=3
    sc.view_settings.view_transform='Standard'; sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'
    wd=bpy.data.worlds.new('w'); sc.world=wd; wd.use_nodes=True; wd.node_tree.nodes['Background'].inputs[0].default_value=(.05,.12,.15,1); wd.node_tree.nodes['Background'].inputs[1].default_value=.35
    n=wd.node_tree; lp=n.nodes.new('ShaderNodeLightPath'); bk=n.nodes.new('ShaderNodeBackground'); bk.inputs[0].default_value=(0,0,0,1); mx=n.nodes.new('ShaderNodeMixShader') # 镜头直接看到的背景是纯黑
    n.links.new(lp.outputs['Is Camera Ray'],mx.inputs[0]); n.links.new(n.nodes['Background'].outputs[0],mx.inputs[1]); n.links.new(bk.outputs[0],mx.inputs[2]); n.links.new(mx.outputs[0],n.nodes['World Output'].inputs[0])
    return sc
def mat(name,base=(.1,.1,.1),rough=.6,metal=0,emit=None,es=0,var=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree; b=n.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*base,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=(*emit,1); b.inputs['Emission Strength'].default_value=es
    if var:
        t=n.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=var; t.inputs['Detail'].default_value=8; tc=n.nodes.new('ShaderNodeTexCoord')
        r=n.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.35; r.color_ramp.elements[1].position=.66
        r.color_ramp.elements[0].color=(*[c*.35 for c in base],1); r.color_ramp.elements[1].color=(*[min(1,c*1.7) for c in base],1)
        n.links.new(tc.outputs['Object'],t.inputs['Vector']); n.links.new(t.outputs['Fac'],r.inputs['Fac']); n.links.new(r.outputs['Color'],b.inputs['Base Color'])
    return m
def mesh(name,v,f,m,smooth=False):
    v=np.asarray(v,float); f=np.asarray(f,int); me=bpy.data.meshes.new(name); me.vertices.add(len(v)); me.vertices.foreach_set('co',v.ravel())
    k=f.shape[1]; me.loops.add(f.size); me.loops.foreach_set('vertex_index',f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start',np.arange(0,f.size,k)); me.polygons.foreach_set('loop_total',np.full(len(f),k))
    if smooth: me.polygons.foreach_set('use_smooth',np.ones(len(f),bool))
    me.materials.append(m); me.update(calc_edges=True); me.validate(); o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); return o
CV=np.array([(x,y,z) for x in(-.5,.5) for y in(-.5,.5) for z in(-.5,.5)]); CF=np.array([(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)])
def boxes(name,c,size,E,N,U,m): # 一批小方块，各自朝向 E/N/U
    c,size=np.asarray(c),np.asarray(size); q=CV[None]*size[:,None]; v=c[:,None]+q[...,:1]*E[:,None]+q[...,1:2]*N[:,None]+q[...,2:]*U[:,None]
    f=(CF[None]+np.arange(len(c))[:,None,None]*8).reshape(-1,4); return mesh(name,v.reshape(-1,3),f,m)
def frame(lat,lon):
    U=np.stack([np.cos(lat)*np.cos(lon),np.cos(lat)*np.sin(lon),np.sin(lat)],-1); E=np.stack([-np.sin(lon),np.cos(lon),0*lon],-1); return E,np.cross(U,E),U
def noise3(p,f0,o=5,seed=1):
    r=np.random.default_rng(seed); z=0; a=1; s=0
    for i in range(o):
        for _ in range(6):
            d=r.normal(size=3); d/=np.linalg.norm(d); z=z+a*np.sin(f0*2**i*(p@d)*3+r.uniform(0,6.28)+1.4*np.sin(f0*2**i*2*(p@np.roll(d,1))+r.uniform(0,6.28)))/6
        s+=a; a*=.5
    return z/s*2.2
def sun(dirv,color,e,ang=2):
    from mathutils import Vector
    l=bpy.data.lights.new('s','SUN'); l.color=color; l.energy=e; l.angle=math.radians(ang); o=bpy.data.objects.new('s',l); o.rotation_euler=Vector(dirv).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.collection.objects.link(o)
def cam(loc,look,lens=None,ortho=None):
    from mathutils import Vector
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); o.location=loc; o.rotation_euler=(Vector(look)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    if ortho: c.type='ORTHO'; c.ortho_scale=ortho
    else: c.lens=lens
    c.clip_end=1000; bpy.context.scene.collection.objects.link(o); bpy.context.scene.camera=o; return o
def render(p): bpy.context.scene.render.filepath=p; bpy.ops.render.render(write_still=True)
