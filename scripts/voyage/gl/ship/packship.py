# 飞船：npz → ship-m.bin（网格）、ship-t.webp / ship-t-s.webp（漆面 | 凹凸 / 灯 | 金属、粗糙、暗部）
import sys,numpy as np; from PIL import Image; from scipy.ndimage import gaussian_filter
d=np.load(sys.argv[1]); O=sys.argv[2]; P,U,I,K,dm=[d[k] for k in('P','U','I','disc','dm')]
n=len(P)+len(K); V=np.zeros(n,[('p','<i2',4),('u','<u2',2)]); q=np.concatenate([P,K])/40; assert abs(q).max()<1,abs(q).max(); assert n<65536
V['p'][:,:3]=np.round(q*32767); V['p'][len(P):,3]=np.where(dm>0,2,1); V['u'][:len(P)]=np.round(np.clip(U,0,1)*65535)
I=np.concatenate([I,np.arange(len(P),n)]).astype('<u2'); open(O+'/ship-m.bin','wb').write(np.array([n,len(I)],'<u4').tobytes()+V.tobytes()+I.tobytes())
g=lambda k:d[k].astype('f4'); srgb=lambda c:np.sqrt(np.clip(c,0,1)); N=g('col').shape[0]
ao=gaussian_filter(g('ao')[...,0],1.); em=np.sqrt(np.clip(g('emi')/2.4,0,1)); mr=np.stack([g('met')[...,0],g('rgh')[...,0],ao],-1); half=lambda a:a.reshape(N//2,2,N//2,2,3).mean((1,3))
A=np.zeros((N*3//2,N*2,3),'f4'); A[:N,:N]=srgb(g('col')); A[:N,N:]=g('nor'); A[N:,:N//2]=half(em); A[N:,N//2:N]=half(mr); im=Image.fromarray((np.clip(A,0,1)*255+.5).astype('u1'))
import os
for s,name,Q in((1,'ship-t',82),(2,'ship-t-s',80)):
    f=f'{O}/{name}.webp'; (im if s==1 else im.resize((im.width//2,im.height//2),Image.LANCZOS)).save(f,quality=Q,method=6); print(name,im.width//s,os.path.getsize(f)//1024,'KB')
print('网格',os.path.getsize(O+'/ship-m.bin')//1024,'KB',n,len(I)//3)
