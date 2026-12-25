# 巨环一段（15 度）里所有的方块：角度、半径、轴向、尺寸、材质
import os,sys,numpy as np; sys.dont_write_bytecode=True; V=os.environ['VOYAGE_SRC']; s=open(V+'/world.py').read(); i=s.index("exec(open(os.path.join(HERE,which+'.py')"); sys.argv=['world.py','ring','100','1','[]','/tmp/x']; sys.path.insert(0,V)
r=open(V+'/ring.py').read(); j=r.index('def rep('); k=r.index('\n',r.index('\n',j)+1); OUT=[]
r=r[:j]+"""def rep(name,a,r,z,s,m):
    a,r,z=np.broadcast_arrays(*[np.atleast_1d(np.asarray(x,float)) for x in(a,r,z)]); s=np.broadcast_to(np.asarray(s,float),(len(a),3)); OUT.append((name,m.name,np.concatenate([np.stack([a,r,z],1),s],1)))
"""+r[k+1:]; r=r[:r.index('# 镜头')]
g={'__file__':V+'/world.py','__name__':'w','OUT':OUT}; exec(compile(s[:i],'world','exec'),g); g['OUT']=OUT; exec(r,g); import pickle; pickle.dump(OUT,open('bake/ringbox.pkl','wb')); print([(n,m,len(b)) for n,m,b in OUT])
