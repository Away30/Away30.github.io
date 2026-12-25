# 地球给后备路线用的底色：把云层（earth-k.webp，按显卡的立方体方向存）合进地表。python packearth.py <img/voyage 目录>
import sys,os,numpy as np; from PIL import Image; from scipy.ndimage import map_coordinates,gaussian_filter; D=sys.argv[1]
K=np.asarray(Image.open(D+'/earth-k.webp').convert('L')).astype('f4')/255; n=K.shape[1]; K=np.stack([np.pad(f,1,mode='edge') for f in K.reshape(6,n,n)])
A,B=1.2732395,.2732395; un=lambda w:np.sign(w)*(A-np.sqrt(np.maximum(A*A-4*B*np.abs(w),0)))/(2*B); half=lambda a:(a[:,::2,::2]+a[:,1::2,::2]+a[:,::2,1::2]+a[:,1::2,1::2])/4
gut=lambda q:np.pad(q,[(q.shape[0]//64,)*2]*2+[(0,0)],mode='edge'); grid=lambda a:np.concatenate([np.concatenate([gut(q) for q in a[:3]],1),np.concatenate([gut(q) for q in a[3:]],1)])
def cloud(N,turn=0):
    w=un(((np.arange(N)+.5)/N*2-1)*N/(N-4)); a,b=np.meshgrid(w,w); o=np.ones_like(a); d=np.stack([np.stack(v,-1) for v in((o,a,b),(-o,a,b),(a,o,b),(a,-o,b),(a,b,o),(a,b,-o))]); d/=np.linalg.norm(d,axis=-1,keepdims=True)
    if turn: d=d+np.array([.86,-.34,.38])*turn; d/=np.linalg.norm(d,axis=-1,keepdims=True)
    q=d/np.abs(d).max(-1,keepdims=True); q=q*(A-B*np.abs(q)); m=np.abs(d).argmax(-1); s=np.take_along_axis(d,m[...,None],-1)[...,0]<0; x,y,z=q[...,0],q[...,1],q[...,2]; f=m*2+s
    u=np.select([f==0,f==1,f==5],[-z,z,-x],x); v=np.select([f==2,f==3],[z,-z],-y); r=np.empty(f.shape,'f4')
    for i in range(6):
        k=f==i; r[k]=map_coordinates(K[i],[(v[k]*.5+.5)*n+.5,(u[k]*.5+.5)*n+.5],order=1,mode='nearest')
    return r
N=1024; P=N+N//32; im=np.asarray(Image.open(D+'/earth-c.webp').convert('RGB')).astype('f4')/255; g=N//64; c=np.stack([im[r*P+g:r*P+g+N,k*P+g:k*P+g+N] for r in(0,1) for k in(0,1,2)])**2
k=np.clip(cloud(N),0,1)[...,None]; sh=np.clip(cloud(N,.012),0,1)[...,None]; sea=((c[...,2]-c[...,0])>.02)[...,None].astype('f4'); c=c*(1+.9*(1-sea))*(1-.45*sh); c=np.where(sea>0,c*np.array([.75,1.15,1.7],'f4'),c); t=np.clip(k*1.25,0,1)**1.1; c=c*(1-t)+t*(.62+.30*k)*np.array([.96,.98,1],'f4')
for x in('','-s'):
    f=D+f'/earth-b{x}.webp'; Image.fromarray((grid(np.sqrt(np.clip(c,0,1)))*255+.5).astype('u1')).save(f,quality=74,method=5); print(f,os.path.getsize(f)//1024,'KB'); c=half(c)
