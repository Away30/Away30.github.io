# 土星环的俯视贴图：内圈（低空时离镜头最近）去掉碎石，换成每一圈的中位颜色，放大时才不糊、不出锯齿；镂空处填上邻近颜色，边上不发白
import sys,numpy as np
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGBA'); a=np.asarray(im).astype(np.float32); n=a.shape[0]; y,x=np.mgrid[0:n,0:n]; r=np.hypot(x+.5-n/2,y+.5-n/2); R=n//2+2
pro=np.zeros((R,4),np.float32); t=np.arange(4096)*2*np.pi/4096
for q in range(R): # 沿圆周取样，取中位数
    px=np.clip((n/2+(q+.5)*np.cos(t)).astype(int),0,n-1); py=np.clip((n/2+(q+.5)*np.sin(t)).astype(int),0,n-1); v=a[py,px]; m=v[:,3]>200 if (v[:,3]>200).mean()>.15 else v[:,3]>20
    pro[q]=(*(np.median(v[m][:,:3],0) if m.sum()>40 else (0,0,0)),v[:,3].mean())
first=np.argmax(pro[:,:3].sum(1)>0); last=len(pro)-1-np.argmax(pro[::-1,:3].sum(1)>0); pro[:first,:3]=pro[first+6,:3]; pro[last:,:3]=pro[last-6,:3]
i=np.clip(r-.5,0,R-1.001); j=i.astype(int); f=(i-j)[...,None]; p=pro[j]*(1-f)+pro[np.minimum(j+1,R-1)]*f
k=np.clip((735-r*1800/n)/24,0,1)[...,None]; o=a.copy(); o[...,:3]=np.where(a[...,3:]<16,p[...,:3],a[...,:3]); o=o*(1-k)+p*k
Image.fromarray(np.clip(o+.5,0,255).astype(np.uint8),'RGBA').save(sys.argv[2],quality=88,method=6,exact=True)
