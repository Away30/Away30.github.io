import sys; from lib import *; name,q=sys.argv[1:3]; OUT=sys.argv[3]
c=np.load(q+'.rgb.npy').astype('f4'); N=c.shape[1]; L=c@np.array([.3,.59,.11],'f4')
if q=='jup': # 调色：奶白的亮带、铁锈红的暗带，蓝灰只留一点；对比拉开
    s=c/np.maximum(L,1e-3)[...,None]; cool=np.clip((s[...,2]-s[...,0])*1.6+.15,0,1)[...,None]; l=np.clip((L-.10)/.62,0,1); l=l*l*(3-2*l)*.55+l*.45
    r=lambda xs,cs:np.stack([np.interp(l,xs,v) for v in zip(*cs)],-1).astype('f4'); warm=r([0,.25,.5,.75,1],[(.055,.020,.012),(.26,.095,.040),(.52,.255,.115),(.78,.53,.32),(.98,.86,.68)]); cold=r([0,.3,.6,1],[(.045,.050,.065),(.20,.20,.215),(.52,.48,.44),(.97,.90,.78)]); c=warm*(1-cool*.75)+cold*cool*.75
elif q=='sat': c=np.clip(c*1.02,0,1)
elif q=='nep': c=np.clip(c,0,1)
c=np.sqrt(np.clip(c,0,1)); u8=lambda a:(np.clip(a,0,1)*255+.5).astype('u1')
half=lambda a:(a[:,::2,::2]+a[:,1::2,::2]+a[:,::2,1::2]+a[:,1::2,1::2])/4; gut=lambda q:np.pad(q,[(q.shape[0]//64,)*2]*2+[(0,0)],mode='edge'); grid6=lambda a:np.concatenate([np.concatenate([gut(q) for q in a[:3]],1),np.concatenate([gut(q) for q in a[3:]],1)])
while True:
    n=c.shape[1]; x={2048:'-2',1024:'-1',512:'-1-s'}.get(n)
    if x:
        im=Image.fromarray(grid6(u8(c))); f=f'{OUT}/{name}{x}.'+('avif' if n==2048 else 'webp')
        if n==2048: im.save(f,quality=62,speed=7,subsampling='4:2:0')
        else: im.save(f,quality=74,method=5)
        print(f,im.size,os.path.getsize(f)//1024,'KB')
    if n<=512: break
    c=half(c)
fl=np.load(q+'.flow.npy').astype('f4'); fl=fl.reshape(6,128,5,128,5,3).mean((2,4)); m=np.linalg.norm(fl,axis=-1,keepdims=True); s=np.percentile(m,60); fl=fl/np.maximum(m,1e-9)*np.tanh(m/s*.7)
Image.fromarray(u8(fl.reshape(-1,128,3)*.5+.5)).save(f'{OUT}/{name}-f.webp',quality=88,method=5); print('flow',os.path.getsize(f'{OUT}/{name}-f.webp')//1024,'KB')
