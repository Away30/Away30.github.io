from lib import *; N=int(sys.argv[1]); q=sys.argv[2] if len(sys.argv)>2 else 'nep'
LO,LA,U=grid(4096,2048); at=lambda la,lo:np.array([np.cos(la)*np.cos(lo),np.cos(la)*np.sin(lo),np.sin(la)])
def fb(sc,o,seed,g=.55):
    r=rngs(seed); t=0; a=1; tot=0
    for i in range(o):
        for _ in range(4): d=r.normal(size=3); d/=np.linalg.norm(d); d*=np.array(sc)*2**i; t=t+a*np.sin(U@d*3+r.uniform(0,6.28)+1.2*np.sin(U@np.roll(d,1)*2+r.uniform(0,6.28)))/4
        tot+=a; a*=g
    return t/tot*1.8
D0=at(.10,-1.22); VX=[(D0,.40,3.6),(at(-.46,-2.05),.17,2.6),(at(.52,-2.02),.13,-2.4),(at(-.40,-.72),.12,2.2),(at(.62,.6),.2,2.6),(at(-.3,1.7),.26,3.0),(at(.2,2.6),.15,-2.4),(at(-.75,.5),.16,2.2)]
R=rngs(8); st=170; vx=[[*c,r,a*2.0/st] for c,r,a in VX]
for i in range(26): la,a=R.uniform(-1.2,1.2),R.uniform(-3.14,3.14); c=at(la,a); vx.append([*c,R.uniform(.02,.06),R.choice([-1,1])*R.uniform(.012,.03)]) if min(np.arccos(np.clip(c@v[0],-1,1))-v[1] for v in VX)>.12 else 0
a=fb([.55,.55,5.5],5,21)*.5+fb([1.2,1.2,9],4,22)*.35; l=np.clip(.46+.50*a,0,1); ramp=lambda l,xs,c:np.stack([np.interp(l,xs,v) for v in zip(*c)],-1)
A=ramp(l,[0,.3,.55,.8,1],[(.004,.012,.050),(.008,.036,.130),(.016,.080,.260),(.050,.190,.430),(.17,.40,.62)])
c=np.clip(fb([.9,.9,15],6,33,.62)*1.5-.72,0,1)*np.clip(fb([1.1,1.1,1.6],3,34)*1.3+.45,0,1); d=np.arccos(np.clip(U@D0,-1,1)); c=np.maximum(c,.8*np.exp(-((d-.42)/.05)**2)*np.clip(.35+1.1*fb([3,3,3],4,61),0,1))
A=(A*(1-c[...,None])+c[...,None]*np.array([.62,.80,.95])).astype('f4')
y=np.linspace(-90,90,256); g=lambda c,w,a:a*np.exp(-((y-c)/w)**2); jet=(g(0,18,-.9)+g(55,14,.8)+g(-60,14,1.0)+g(28,5,.3)+g(-26,5,-.35)+g(40,4,-.3))*.00055
out,fl=run(q,N,A,dict(steps=st,short=st,turb=.00017,turbf=6,aniso=1.8,of=6,ok=3.2,oo=7,jet=jet,vortex=vx),threads=2); np.save(q+'.flow.npy',fl.astype('f2')); print(np.abs(fl).max())
c=np.clip(out[...,:3],0,1)*(1+.75*out[...,3:4]+.25*out[...,4:5]); np.save(q+'.rgb.npy',np.clip(c,0,1).astype('f2'))
print('ok')
