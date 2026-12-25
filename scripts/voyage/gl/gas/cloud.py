from lib import *; os.environ['GLCUBE']='1'; import lib; N=1024; q='cld'; OUT=sys.argv[1]
LO,LA,U=grid(4096,2048); R=rngs(12); D=np.pi/180; at=lambda la,lo:np.array([np.cos(la)*np.cos(lo),np.cos(la)*np.sin(lo),np.sin(la)])
def fb(sc,o,seed,g=.55):
    r=rngs(seed); t=0; a=1; tot=0
    for i in range(o):
        for _ in range(4): d=r.normal(size=3); d/=np.linalg.norm(d); d*=np.array(sc)*2**i; t=t+a*np.sin(U@d*3+r.uniform(0,6.28)+1.3*np.sin(U@np.roll(d,1)*2+r.uniform(0,6.28)))/4
        tot+=a; a*=g
    return t/tot*1.8
la=np.degrees(LA); band=.30*np.exp(-((la-6)/9)**2)+.34*np.exp(-((np.abs(la)-48)/14)**2)-.20*np.exp(-((np.abs(la)-24)/9)**2); c=np.clip(.02+band+.62*fb([1.5,1.5,2.6],6,3,.58),0,1)
# 东亚上空少一点云，让城市和发动机露出来
d=np.arccos(np.clip(U@at(.52,-1.15),-1,1)); c*=1-.72*np.exp(-(d/.50)**2)
vx=[]
for la0,lo0,r,s in((.36,-2.15,.13,1),(-.62,-1.75,.20,-1),(-.80,-.6,.22,-1),(.95,-2.4,.2,1),(.80,-.15,.17,1),(.30,2.2,.12,1),(-.35,1.2,.13,-1),(.85,1.1,.22,1),(-.85,2.4,.24,-1),(.95,2.7,.2,1),(-.3,-.35,.11,-1),(-.95,.5,.2,-1)): vx.append([*at(la0,lo0),r,s*4.2/110]); d=np.arccos(np.clip(U@at(la0,lo0),-1,1))/r; c=np.maximum(c,np.clip(.95*np.exp(-((d-.55)/.42)**2)*(.35+.9*np.clip(.5+fb([2,2,2],3,int(abs(la0*100))),0,1)),0,1))
y=np.linspace(-90,90,256); g=lambda c,w,a:a*np.exp(-((y-c)/w)**2); jet=(g(0,14,-.7)+g(45,12,1.)+g(-48,12,1.1))*.0006
out,fl=lib.run(q,N,np.repeat(c[...,None],3,-1),dict(steps=110,short=110,turb=.00030,turbf=5,aniso=1.3,of=9,ok=1.6,oo=7,jet=jet,vortex=vx),threads=2)
k=np.clip(out[...,0]*(1+1.1*out[...,3]+.5*out[...,4])+.10*out[...,3]*(out[...,0]>.05),0,1); k=np.clip((k-.05)/.80,0,1)**.8
Image.fromarray((k.reshape(-1,N)*255).astype('u1')).save(OUT+'/earth-k.webp',quality=62,method=5); m=np.linalg.norm(fl,axis=-1,keepdims=True); f=fl.reshape(6,128,5,128,5,3).mean((2,4)); m=np.linalg.norm(f,axis=-1,keepdims=True); s=np.percentile(m,60); f=f/np.maximum(m,1e-9)*np.tanh(m/s*.7); Image.fromarray(((f.reshape(-1,128,3)*.5+.5)*255).astype('u1')).save(OUT+'/earth-f.webp',quality=88); print(os.path.getsize(OUT+'/earth-k.webp')//1024,'KB'); Image.fromarray((np.concatenate([k[3],k[1],k[4]],1)*255).astype('u1')).resize((1500,500)).save(S+'/u5.png')
