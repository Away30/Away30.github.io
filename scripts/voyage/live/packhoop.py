# 星环俯视图打包：python packhoop.py <素材目录> <名> <像素>
import sys,os; import numpy as np; from PIL import Image; sys.argv=[sys.argv[0]]+sys.argv[1:]; OUT,which,N=sys.argv[1],sys.argv[2],int(sys.argv[3]); src=open('packprop.py').read(); i=src.index('def blur'); j=src.index('fs=sorted'); exec(src[i:j])
a=small(dev(np.load(f'prop/ring_{which}.npy'),.6),N); Image.fromarray((a*255+.5).astype('uint8')).save(f'{OUT}/{which}-h.webp',quality=76,method=6,alpha_quality=80); print(which,N,os.path.getsize(f'{OUT}/{which}-h.webp')//1024,'KB')
im=Image.open(f'{OUT}/{which}-h.webp'); s={'mars':760,'saturn':900}[which]; im.convert('RGBa').resize((s,s),Image.LANCZOS).convert('RGBA').save(f'{OUT}/{which}-h-s.webp',quality=70,method=6,alpha_quality=75) # 手机和省流量用的小份

import json; W={'mars':31.8,'saturn':41.2}[which]; al=np.asarray(im)[...,3]/255.; yy,xx=np.mgrid[0:N,0:N]; r=np.hypot(xx+.5-N/2,yy+.5-N/2)*W/N; k=(r*20).astype(int); m=np.bincount(k.ravel(),al.ravel())/np.maximum(np.bincount(k.ravel()),1); on=np.nonzero(m[:int(W/2*20)]>.03)[0]; a0,a1=on[0]/20,(on[-1]+1)/20; T=np.interp(np.linspace(a0,a1,65),np.arange(len(m))/20+.025,m)
J=json.load(open(f'{OUT}/globe.json')); J.setdefault(which,{})['ra']=[round(a0/10,4),round(a1/10,4)]+[round(float(v),2) for v in T]; json.dump(J,open(f'{OUT}/globe.json','w'),separators=(',',':')); print('环',a0,a1)
