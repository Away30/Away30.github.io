# 巨环打包：一张图，从上到下是正面、内壁、外壁（每行：底色 | 灯 | 透明度或高度），最下面三张整圈的光照图
import numpy as np,json,os,sys; from PIL import Image; OUT=sys.argv[1]; z={}; [z.update(np.load(f'bake/ring{m}{x}.npz')) for m in(0,1,2) for x in('','f')]; Ri,Ro,DP=10.,12.4,8.2; rows=[]
def blur(a,sx,sy): # 横向循环
    n=a.shape[1]; f=np.fft.rfftfreq(n)[None,:,None]; a=np.fft.irfft(np.fft.rfft(a,axis=1)*np.exp(-2*(np.pi*f*sx)**2),n,axis=1); k=np.arange(-int(3*sy)-1,int(3*sy)+2); g=np.exp(-k*k/(2*sy*sy)); g/=g.sum(); p=np.pad(a,((len(k)//2,)*2,(0,0),(0,0)),'edge'); return sum(w*p[i:i+a.shape[0]] for i,w in enumerate(g))
for m in(0,1,2):
    a,e,ao,hit,p,nr=[z[f'{k}{m}'] for k in('alb','emi','ao','hit','pos','nor')]; h=a.shape[0]; r=np.hypot(p[...,0],p[...,1]); ok=hit>.5
    if m==0: al=hit*(p[...,2]>-.75); 
    else: al=hit
    ed=e+.30*blur(e*al[...,None],2,2)+.22*blur(e*al[...,None],7,7) # 灯在表面上晕开
    a=a*(.35+.65*ao[...,None])*al[...,None]; irr,ih=z[f'irr{m}'],z[f'ihit{m}'][...,None]; w=ih*(z[f'iem{m}'][...,None]<.3)*(irr.max(-1,keepdims=True)>1e-4)+1e-4; L=blur(irr*w,7,1.6)/blur(w,7,1.6)*(1.9 if m==2 else 1.15); print('光照',m,L.max((0,1)).round(2),'底色',a.max().round(2),'灯',e.max().round(2)); z[f'L{m}']=L
    g=al if m!=2 else np.where(ok,np.clip((r-Ro)/1.1,0,1),0); rows.append(np.concatenate([np.sqrt(np.clip(a,0,1)),np.clip(np.sqrt(np.maximum(ed,0))/1.5,0,1),np.repeat(g[...,None],3,-1)],1))
L=[]
for m in(0,1,2): l=z[f'L{m}']; l=(l[:,0::3]+l[:,1::3]+l[:,2::3])/3; L.append(np.clip(np.sqrt(np.maximum(l,0))/2,0,1))
rows.append(np.pad(np.concatenate(L,1),((0,0),(0,576-384),(0,0)))); im=(np.concatenate(rows,0)*255+.5).clip(0,255).astype('uint8'); Image.fromarray(im).save(f'{OUT}/ring-c.webp',quality=90,method=6); print(im.shape,os.path.getsize(f'{OUT}/ring-c.webp')//1024,'KB')
json.dump({k:z[k].round(6).tolist() for k in('rt','up','c')},open('bake/ringcam.json','w'))
