# 读 COLLADA（.dae）模型：Blender 5 去掉了自带的导入器，这里只取网格、UV 和位置
import bpy, numpy as np, xml.etree.ElementTree as ET
from mathutils import Matrix, Vector
NS='{http://www.collada.org/2005/11/COLLADASchema}'
def load(path,skip=('gear','coll','shield')):
    r=ET.parse(path).getroot(); T=lambda t:NS+t; up=(r.find(f'.//{T("up_axis")}').text if r.find(f'.//{T("up_axis")}') is not None else 'Y_UP'); G={}
    for g in r.iter(T('geometry')):
        m=g.find(T('mesh')); 
        if m is None: continue
        src={}
        for s in m.findall(T('source')):
            fa=s.find(T('float_array')); 
            if fa is None or not fa.text: continue
            st=int(s.find(f'.//{T("accessor")}').get('stride','1')); src['#'+s.get('id')]=np.array(fa.text.split(),float).reshape(-1,st)
        vv=m.find(T('vertices')); pos=[i.get('source') for i in vv.findall(T('input')) if i.get('semantic')=='POSITION'][0]; P=src[pos]; F=[];U=[]
        for tag in('triangles','polylist','polygons'):
            for t in m.findall(T(tag)):
                I={ (i.get('semantic'),i.get('set','0')):(int(i.get('offset')),i.get('source')) for i in t.findall(T('input'))}; n=max(o for o,_ in I.values())+1
                ps=[np.array(p.text.split(),int).reshape(-1,n) for p in t.findall(T('p')) if p.text]
                if not ps: continue
                if tag=='polygons': vc=[len(p) for p in ps]; idx=np.concatenate(ps)
                else: idx=ps[0]; vc=[3]*(len(idx)//3) if tag=='triangles' else list(map(int,t.find(T('vcount')).text.split()))
                vo=I[('VERTEX','0')][0]; uvk=sorted(k for k in I if k[0]=='TEXCOORD'); uv=src[I[uvk[0]][1]][idx[:,I[uvk[0]][0]],:2] if uvk else np.zeros((len(idx),2)); a=0
                for c in vc: F.append(tuple(idx[a:a+c,vo])); U.append(uv[a:a+c]); a+=c
        G['#'+g.get('id')]=(P,F,np.concatenate(U) if U else None)
    out=[]
    def walk(nd,M):
        for ch in nd:
            t=ch.tag.replace(NS,'')
            if t=='matrix': M=M@Matrix(np.array(ch.text.split(),float).reshape(4,4).tolist())
            elif t=='translate': M=M@Matrix.Translation(Vector(map(float,ch.text.split())))
            elif t=='scale': M=M@Matrix.Diagonal((*map(float,ch.text.split()),1))
            elif t=='rotate': x=list(map(float,ch.text.split())); M=M@Matrix.Rotation(np.radians(x[3]),4,Vector(x[:3]))
        nm=(nd.get('name') or nd.get('id') or '')
        for ig in nd.findall(T('instance_geometry')):
            k=ig.get('url')
            if k in G and G[k][1] and not any(s in nm.lower() for s in skip):
                P,F,U=G[k]; me=bpy.data.meshes.new(nm); me.from_pydata(P.tolist(),[],[list(map(int,f)) for f in F]); 
                l=me.uv_layers.new(); 
                if len(l.data)==len(U): l.data.foreach_set('uv',U.ravel())
                me.validate(); me.shade_smooth(); o=bpy.data.objects.new(nm,me); o.matrix_world=(Matrix.Rotation(np.pi/2,4,'X') if up=='Y_UP' else Matrix())@M; bpy.context.scene.collection.objects.link(o)
                if hasattr(me,'set_sharp_from_angle'): me.set_sharp_from_angle(angle=np.radians(35))
                out.append(o)
        for ch in nd.findall(T('node')): walk(ch,M)
    vs=r.find(f'.//{T("visual_scene")}')
    for nd in vs.findall(T('node')): walk(nd,Matrix())
    return out
