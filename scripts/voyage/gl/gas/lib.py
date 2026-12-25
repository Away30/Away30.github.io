import numpy as np, subprocess, sys, os, time; from PIL import Image
rngs=np.random.default_rng
def grid(w,h): la=(.5-(np.arange(h)+.5)/h)*np.pi; lo=((np.arange(w)+.5)/w*2-1)*np.pi; LO,LA=np.meshgrid(lo,la); return LO,LA,np.stack([np.cos(LA)*np.cos(LO),np.cos(LA)*np.sin(LO),np.sin(LA)],-1)
def blur(a,sg): # 经纬图上的高斯模糊，经度方向按纬度放宽
    h,w=a.shape; la=(.5-(np.arange(h)+.5)/h)*np.pi; c=np.clip(np.cos(la),.03,1)[:,None]; fr=np.fft.rfftfreq(w)[None]; a=np.fft.irfft(np.fft.rfft(a,axis=1)*np.exp(-2*(np.pi*fr*sg/c)**2),w,axis=1); p=np.concatenate([np.roll(a[::-1],w//2,1)[-h//2:],a,np.roll(a[::-1],w//2,1)[:h//2]]); fv=np.fft.rfftfreq(2*h)[:,None]; return np.fft.irfft(np.fft.rfft(p,axis=0)*np.exp(-2*(np.pi*fv*sg)**2),2*h,axis=0)[h//2:h//2+h]
def curl(psi): # 流函数 → 贴着球面的流场（世界坐标）
    h,w=psi.shape; LO,LA,U=grid(w,h); c=np.maximum(np.cos(LA),.04); dlo=(np.roll(psi,-1,1)-np.roll(psi,1,1))/(4*np.pi/w); dla=np.gradient(psi,-np.pi/h,axis=0); ve=-dla; vn=dlo/c; E=np.stack([-np.sin(LO),np.cos(LO),0*LO],-1); N=np.cross(U,E); return ve[...,None]*E+vn[...,None]*N
def run(name,N,base,par,ext=None,threads=3):
    base.astype('f4').tofile(f'{name}.base'); a=['./gas2' if os.environ.get('GLCUBE') else './gas',str(N),f'{name}.par',f'{name}.base',f'{name}.out',f'{name}.flow']
    with open(f'{name}.par','w') as q:
        for k,v in par.items():
            if k=='vortex':
                for x in v: q.write('vortex '+' '.join(map(str,x))+'\n')
            else: q.write(k+' '+' '.join(map(str,np.atleast_1d(v)))+'\n')
        q.write(f'threads {threads}\n')
    if ext is not None: ext.astype('f4').tofile(f'{name}.ext'); a.append(f'{name}.ext')
    t=time.time(); subprocess.run(a,check=True); print(name,N,round(time.time()-t,1),'s'); return np.fromfile(f'{name}.out','f4').reshape(6,N,N,5), np.fromfile(f'{name}.flow','f4').reshape(6,640,640,3)
