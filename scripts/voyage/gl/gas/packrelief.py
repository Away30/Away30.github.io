# 气体行星给后备路线用的起伏图：云的明暗当高低，格式和岩石行星的 -g.webp 一样。python packrelief.py <名> <q> <输出目录> <强度>
import sys; from lib import *; name,q,OUT,K=sys.argv[1],sys.argv[2],sys.argv[3],float(sys.argv[4])
from scipy.ndimage import gaussian_filter
c=np.load(q+'.rgb.npy').astype('f4'); L=c@np.array([.3,.59,.11],'f4')
half=lambda a:(a[:,::2,::2]+a[:,1::2,::2]+a[:,::2,1::2]+a[:,1::2,1::2])/4; u8=lambda a:(np.clip(a,0,1)*255+.5).astype('u1')
gut=lambda q:np.pad(q,q.shape[0]//64,mode='edge'); grid=lambda a:np.concatenate([np.concatenate([gut(q) for q in a[:3]],1),np.concatenate([gut(q) for q in a[3:]],1)]); line=lambda a:np.concatenate([gut(q) for q in a],1)
while L.shape[1]>1024: L=half(L)
for n,x in((1024,''),(512,'-s')):
    while L.shape[1]>n: L=half(L)
    S=np.stack([gaussian_filter(np.sqrt(np.clip(f,0,1)),1.1*n/1024) for f in L]); S=S-np.stack([gaussian_filter(f,24*n/1024) for f in S]); gb,ga=np.gradient(S,axis=(1,2)); s=K/np.sqrt((ga**2+gb**2).mean()); na,nb=[np.clip(-g*s,-.7,.7)*127/255+128/255 for g in(ga,gb)]
    z=np.zeros_like(na); im=np.concatenate([grid(u8(na)),grid(u8(z)),line(u8(half(nb))),line(u8(half(z)+.5)),line(u8(half(z)))]); f=f'{OUT}/{name}-g{x}.webp'; Image.fromarray(im).save(f,quality=70,method=4); print(f,im.shape,os.path.getsize(f)//1024,'KB')
