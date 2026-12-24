# 前景物体打包：各角度拼成一张 <名>-p.webp，加上转动的轮环；位置记进 globe.json
import sys,json,os,glob,re,math; import numpy as np; from PIL import Image; OUT,which,CELL=sys.argv[1],sys.argv[2],int(sys.argv[3])
S={'earth':([0,0,0],4.9,1),'saturn':([-6.9,-27,-1.95],8.2,.5),'pluto':([-7.6,-24,3.35],6.3,.4),'neptune':([.2,-15.5,1.7],5.0,1)}[which]; G={'saturn':1.4}.get(which,1)
def blur(a,s):
    k=np.arange(-int(3*s)-1,int(3*s)+2); g=np.exp(-k*k/(2*s*s)); g/=g.sum(); n=len(k)//2
    for ax in(0,1): p=np.pad(a,[(n,n) if i==ax else (0,0) for i in range(3)]); a=sum(w*np.take(p,range(i,i+a.shape[ax]),ax) for i,w in enumerate(g))
    return a
def dev(p,glow=1.): # 和 post.py 一样的画风，加一圈光晕
    p=p.astype('f'); a=np.clip(p[...,3:],0,1); c=np.maximum(p[...,:3],0); w=c.shape[0]/520; hot=np.maximum(c-.75,0).clip(0,2.5); c=c+glow*(.42*blur(hot,1.6*w)+.22*blur(hot,5*w)); q=np.clip(c/np.maximum(a,1e-3)*(a>1e-3)+c*(a<=1e-3),0,1); q=np.where(q<.0031308,q*12.92,1.055*np.maximum(q,1e-6)**(1/2.4)-.055); m=q.max(-1,keepdims=True); q=q*np.clip(m/.30,.35,1)**.38*1.16; l=(q*[.3,.59,.11]).sum(-1,keepdims=True); q=l+(q-l)*1.10; m=q.max(-1,keepdims=True); q=q*np.where(m>.8,((.8+.2*np.tanh((m-.8)/.45))*.7+.3*np.minimum(m,1))/np.maximum(m,1e-3),1); lum=np.clip(c.max(-1,keepdims=True)*1.3,0,1)**.45; al=np.maximum(a,np.where(a<.99,lum,0)); return np.concatenate([np.clip(q,0,1),np.clip(al,0,1)],-1)
def small(a,n):
    b=a.copy(); b[...,:3]*=b[...,3:]; im=[Image.fromarray(b[...,i].astype('f')).resize((n,n),Image.LANCZOS) for i in range(4)]; b=np.stack([np.asarray(i) for i in im],-1); b[...,:3]/=np.maximum(b[...,3:],1e-3); return np.clip(b,0,1)
fs=sorted(glob.glob(f'prop/{which}[+-]*.npy'),key=lambda f:int(re.search(r'([+-]\d+)\.npy',f)[1])); A=[int(re.search(r'([+-]\d+)\.npy',f)[1]) for f in fs]; cells=[small(dev(np.load(f)),CELL) for f in fs]
box=np.max([c[...,3] for c in cells],0)>.02; ys,xs=np.nonzero(box); y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1; h,w=y1-y0,x1-x0; cols=max(1,int(math.ceil(math.sqrt(len(cells)*h/w)))); rows=math.ceil(len(cells)/cols); im=np.zeros((rows*h,cols*w,4),'f')
for i,c in enumerate(cells): im[(i//cols)*h:(i//cols+1)*h,(i%cols)*w:(i%cols+1)*w]=c[y0:y1,x0:x1]
Image.fromarray((im*255+.5).astype('uint8')).save(f'{OUT}/{which}-p.webp',quality=82,method=6,alpha_quality=80); print(which,'前景',im.shape,os.path.getsize(f'{OUT}/{which}-p.webp')//1024,'KB')
f=f'{OUT}/globe.json'; J=json.load(open(f)); d=dict(a=A,c=cols,w=int(w),h=int(h),x=round((x0+w/2)/CELL-.5,4),y=round((y0+h/2)/CELL-.5,4),k=CELL,u=round(2*S[1]/CELL,5),s=S[0],n=S[2])
if os.path.exists(f'prop/{which}.json'):
    q=json.load(open(f'prop/{which}.json')); d['s']=[round(v,3) for v in q['S0']]; r=lambda k:[round(v,5) for v in q[k]]; W=[small(dev(np.load(f'prop/{which}_w{i}.npy')),240) for i in range(len(q['z']))]; Image.fromarray((np.concatenate(W,1)*255+.5).astype('uint8')).save(f'{OUT}/{which}-w.webp',quality=84,method=6,alpha_quality=85); d['wheel']=dict(ax=r('ax'),a=r('a'),b=r('b'),z=q['z'],r=2.3); print('轮环',os.path.getsize(f'{OUT}/{which}-w.webp')//1024,'KB')
J.setdefault(which,{})['p']=d; json.dump(J,open(f,'w'),separators=(',',':'))
