# 贴面打包：python pack.py <名> <网页素材目录> [边长…]。<名>-c.webp：底色 6 块；<名>-g.webp（灰度）：法线 a、自发光（各 6 块），法线 b、高度、色调（半尺寸各 6 块）
import sys,json,os; sys.dont_write_bytecode=True; import numpy as np; from PIL import Image; from concurrent.futures import ThreadPoolExecutor
name,OUT=sys.argv[1:3]; src=name; name={'jupiter_ice':'ice'}.get(name,name); SZ=[int(a) for a in sys.argv[3:]] or [1024,512]; z=np.load(f'bake/{src}.npz'); alb,nor,emi,ao,fix,pos,R=[z[k].astype('f') if k!='R' else float(z[k]) for k in('alb','nor','emi','ao','fix','pos','R')]
N=alb.shape[0]//2; faces=lambda a:a.reshape(2,N,3,N,*a.shape[2:]).swapaxes(1,2).reshape(6,N,N,*a.shape[2:]); alb,nor,emi,ao,fix,pos=map(faces,(alb,nor,emi,ao,fix,pos))
r=np.linalg.norm(pos,axis=-1); d=pos/r[...,None]; miss=r<R*.4; h=np.where(miss,0,r/R-1)
un=lambda w:np.sign(w)*(1.2732395-np.sqrt(np.maximum(1.2732395**2-4*.2732395*np.abs(w),0)))/(2*.2732395); s=N/(N-4); w_=un(((np.arange(N)+.5)/N*2-1)*s); A,B=np.meshgrid(w_,w_); o=np.ones_like(A); DD=np.stack([np.stack(v,-1) for v in((o,A,B),(-o,A,B),(A,o,B),(A,-o,B),(A,B,o),(A,B,-o))]); DD/=np.linalg.norm(DD,axis=-1,keepdims=True)
nor/=np.linalg.norm(nor,axis=-1,keepdims=True)+1e-6; flip=(nor*DD).sum(-1)<0; nor[flip]*=-1
AX=[(1,2),(1,2),(0,2),(0,2),(0,1),(0,1)]; na=np.stack([(nor[f]-DD[f])[...,AX[f][0]] for f in range(6)]); nb=np.stack([(nor[f]-DD[f])[...,AX[f][1]] for f in range(6)]); na[miss]=nb[miss]=0
# ---- 灯光在表面上晕开一圈：在经纬图上做模糊，再贴回来
H=1024; la=(.5-(np.arange(H)+.5)/H)*np.pi; lo=((np.arange(2*H)+.5)/(2*H)*2-1)*np.pi; LO,LA=np.meshgrid(lo,la); U=np.stack([np.cos(LA)*np.cos(LO),np.cos(LA)*np.sin(LO),np.sin(LA)],-1)
def cube(u):
    a=np.abs(u); m=a.argmax(-1); f=m*2+(np.take_along_axis(u,m[...,None],-1)[...,0]<0); i=1/np.take_along_axis(a,m[...,None],-1)[...,0]; p=np.where(m==0,u[...,1],u[...,0])*i; q=np.where(m==2,u[...,1],u[...,2])*i; g=lambda v:v*(1.2732395-.2732395*np.abs(v)); return f,(g(p)/s*.5+.5)*N-.5,(g(q)/s*.5+.5)*N-.5
def toEq(t):
    from numpy import clip; f,x,y=cube(U); k=max(1,int(N*4/(2*H)/2)); q=t
    for _ in range(int(np.log2(k)) if k>1 else 0): q=(q[:,::2,::2]+q[:,1::2,::2]+q[:,::2,1::2]+q[:,1::2,1::2])/4
    n=q.shape[1]; return q[f,np.clip((y*n/N).astype(int),0,n-1),np.clip((x*n/N).astype(int),0,n-1)]
def bl(e,deg): # deg：高斯半径（度）
    sg=deg/180*H; fr=np.fft.rfftfreq(2*H)[None,:,None]; c=np.clip(np.cos(la),.03,1)[:,None,None]; e=np.fft.irfft(np.fft.rfft(e,axis=1)*np.exp(-2*(np.pi*fr*sg/c)**2),2*H,axis=1); p=np.concatenate([np.roll(e[::-1],H,1)[-H//2:],e,np.roll(e[::-1],H,1)[:H//2]]); fv=np.fft.rfftfreq(2*H)[:,None,None]; return np.fft.irfft(np.fft.rfft(p,axis=0)*np.exp(-2*(np.pi*fv*sg)**2),2*H,axis=0)[H//2:H//2+H]
def fromEq(e):
    q=np.empty((6,N,N,3),'f')
    for f in range(6): x=(np.arctan2(DD[f][...,1],DD[f][...,0])/np.pi+1)*H-.5; y=(.5-np.arcsin(DD[f][...,2])/np.pi)*H-.5; x0=np.floor(x).astype(int); y0=np.floor(y).astype(int); fx=(x-x0)[...,None]; fy=(y-y0)[...,None]; g=lambda b,a:e[np.clip(b,0,H-1),a%(2*H)]; q[f]=(g(y0,x0)*(1-fx)+g(y0,x0+1)*fx)*(1-fy)+(g(y0+1,x0)*(1-fx)+g(y0+1,x0+1)*fx)*fy
    return np.maximum(q,0)
E=emi+np.nan_to_num(fix)*alb; GL=float(os.environ.get('GLOW','1'))
if emi.max()>.05: e=toEq(np.minimum(emi,1.6)); E=E+GL*fromEq(.30*bl(e,.5)+.17*bl(e,1.6)+.05*bl(e,5))
EM=3.; m=E.max(-1); e=np.sqrt(np.clip(m/EM,0,1))
at=[0,.22,.42,.55,.70,.85,1]; CY=name in('uranus',)+tuple(os.environ.get('CYAN','').split()); C=np.array(([[.03,.68,1],[.06,.80,1],[.45,.92,1]] if CY else [[.08,.34,1],[.28,.68,1],[.62,.88,1]])+[[1,.92,.80],[1,.46,.12],[1,.30,.05],[1,.05,.03]]); t=np.linspace(0,1,256); L=np.stack([np.interp(t,at,C[:,k]) for k in range(3)],-1); L/=L.max(-1,keepdims=True)
q=(E/np.maximum(m,1e-5)[...,None]).reshape(-1,3); hue=np.empty(len(q),'f')
for i in range(0,len(q),400000): hue[i:i+400000]=((q[i:i+400000,None]-L[None])**2).sum(-1).argmin(-1) if 0 else (q[i:i+400000]**2).sum(-1).argmax()*0+np.argmin((L**2).sum(-1)[None]-2*q[i:i+400000]@L.T,-1)
hue=hue.reshape(6,N,N); half=lambda a:(a[:,::2,::2]+a[:,1::2,::2]+a[:,::2,1::2]+a[:,1::2,1::2])/4; w=m+1e-5; hh=half(hue*w)/half(w)
from scipy.ndimage import median_filter,gaussian_filter
ao=np.stack([gaussian_filter(median_filter(np.clip(q,0,1),3),float(os.environ.get('AOS','1.2'))) for q in ao])
base=np.sqrt(np.clip(alb*(.25+.75*np.clip(ao,0,1))[...,None]*(1.15),0,1)); hmin,hmax=float(np.percentile(h,.02)),float(h.max()); hmin=min(hmin,-1e-3); hmax=max(hmax,1e-3); FIX={'earth':(-0.001,0.0575),'moon':(-0.2445,0.0671),'mars':(-0.1085,0.2398),'uranus':(-0.0563,0.2367),'pluto':(-0.0464,0.0554)}; print('实测高度',hmin,hmax); hmin,hmax=FIX.get(name,(hmin,hmax)) # 几档贴面共用同一个高度范围
def down(a,n):
    while a.shape[1]>n: a=half(a)
    return a
u8=lambda a:(np.clip(a,0,1)*255+.5).astype('uint8'); gut=lambda q:np.pad(q,[(q.shape[0]//64,)*2]*2+[(0,0)]*(q.ndim-2),mode='edge') # 每块四周留边，压缩时不会串色
grid=lambda a:np.concatenate([np.concatenate([gut(q) for q in a[:3]],1),np.concatenate([gut(q) for q in a[3:]],1)]); line=lambda a:np.concatenate([gut(q) for q in a],1); meta={}
n=N; G=lambda a:grid(u8(a)); from subprocess import run
# ---- 高度是一次采样就准的；环境暗部采样少，先抹掉颗粒（只在暗部图里抹，底色不动）
Image.fromarray(G(base)).save(f'{OUT}/{name}-2.avif',quality=int(os.environ.get('QC2','60')),speed=6,subsampling='4:2:0')
Image.fromarray(np.stack([G(na*127/255+128/255),G(nb*127/255+128/255),G(e)],-1)).save(f'{OUT}/{name}-2n.avif',quality=int(os.environ.get('QN2','52')),speed=6,subsampling='4:4:4')
half16=lambda a:down(a,N//2); Image.fromarray(np.concatenate([grid(u8((half16(h)-hmin)/(hmax-hmin))),grid(hh.clip(0,255).astype('uint8') if hh.shape[1]==N//2 else half16(hh).clip(0,255).astype('uint8'))])).save(f'{OUT}/{name}-2h.webp',quality=int(os.environ.get('QH2','84')),method=4)
print(name,n,*(f"{k} {os.path.getsize(f'{OUT}/{name}-2{k}')//1024}KB" for k in('.avif','n.avif','h.webp')))
import fcntl; f=f'{OUT}/globe.json'; lock=open(f+'.lock','w'); fcntl.flock(lock,fcntl.LOCK_EX); J=json.load(open(f)) if os.path.exists(f) else {}; q=json.load(open(f'bake/{src}.json')); F=q['flames'] if isinstance(q,dict) else q; c0=np.array([-6.6,-15,-4.3]) if name=='ice' else np.zeros(3)
d=J.setdefault(name,{}); d.pop('N',None); d['h']=[round(hmin,4),round(hmax,4)]; d.pop('cy',None)
if CY: d['cy']=1
if name=='neptune': # 基地的喷焰和探测缆跟着基地走，不跟星球转
    d.pop('f',None); B=np.array([.2,-15.5,1.7]); up=np.array([-.10,-.22,1]); up/=np.linalg.norm(up); D0=np.array([np.cos(.10)*np.cos(-1.22),np.cos(.10)*np.sin(-1.22),np.sin(.10)]); r3=lambda v:[round(float(x),3) for x in v]
    d['pf']=[r3([*(B+1.3*(np.array(a[0])-B)),*a[1],a[2]*1.3,a[3]*1.3]) for a in F]; d['pc']=[r3(B-up*1.75),r3(D0*8.35)]
elif F and name!='jupiter': d['f']=[[round(v,2) for v in (np.array(a[0])-c0)]+[round(v,3) for v in a[1]]+[round(a[2],2),round(a[3],3)] for a in F[::2]]
if isinstance(q,dict) and q.get('dishes') and name!='neptune': d['d']=q['dishes']
json.dump(J,open(f,'w'),separators=(',',':')); print(name,'高度',hmin,hmax,'漏空',int(miss.sum()),'喷焰',len(d.get('f',[])))
