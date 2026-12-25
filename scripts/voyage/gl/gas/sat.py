from lib import *; N=int(sys.argv[1]); q=sys.argv[2] if len(sys.argv)>2 else 'sat'
def one(x,seed,o=7,f0=1.):
    r=rngs(seed); z=0; a=1; s=0
    for i in range(o):
        for _ in range(3): z=z+a*np.sin(x*f0*2**i*r.uniform(.8,1.25)*6.28+r.uniform(0,6.28))/3
        s+=a; a*=.62
    return z/s*1.9
LO,LA,U=grid(4096,2048); z=U[...,2]; R=rngs(3)
def fb(sc,o,seed): # 随机相位的平滑噪声（经纬图上够用）
    r=rngs(seed); t=0; a=1; tot=0
    for i in range(o):
        for _ in range(4): d=r.normal(size=3); d/=np.linalg.norm(d); d*=np.array(sc)*2**i; t=t+a*np.sin(U@d*3+r.uniform(0,6.28))/4
        tot+=a; a*=.55
    return t/tot*1.8
zw=z+.006*fb([2,2,4],4,4); l=.52+.30*one(zw,3,6,1.1)+.13*one(zw,23,5,5.)+.05*fb([1.2,1.2,16],4,12)-.20*np.abs(z)**3
storm=np.exp(-((np.degrees(LA)-35-1.5*np.sin(3*LO))/3.2)**2)*np.clip(.5+.5*fb([5,5,3],5,55),0,1)*np.exp(-((LO+1.7)/1.0)**2); l=np.clip(l+.55*storm,0,1)
ramp=lambda l,xs,c:np.stack([np.interp(l,xs,v) for v in zip(*c)],-1)
A=ramp(l,[0,.3,.55,.8,1],[(.085,.058,.045),(.23,.155,.090),(.42,.305,.185),(.62,.49,.33),(.80,.70,.54)]).astype('f4')
pol=np.clip((np.degrees(LA)-60)/16,0,1)[...,None]; A=A*(1-pol)+pol*A*np.array([.72,.90,1.05],'f4') # 北极偏青灰
y=np.linspace(-90,90,256); g=lambda c,w,a:a*np.exp(-((y-c)/w)**2); jet=(g(0,14,1.6)+g(24,4,-.35)+g(33,3,.5)+g(41,3,-.5)+g(47,2.6,.7)+g(55,3,-.35)+g(61,2.6,.55)+g(78,2.4,.9)+g(-26,4,-.3)+g(-37,3,.5)+g(-46,3,-.35)+g(-58,3,.55)+g(-70,3,.3))*.0005
D=np.pi/180; vx=[[0,0,1,.10,.02],[0,0,-1,.10,-.02]]
for i in range(26): la=R.choice([-1,1])*R.uniform(28,66); a=R.uniform(-180,180); vx.append([np.cos(la*D)*np.cos(a*D),np.cos(la*D)*np.sin(a*D),np.sin(la*D),R.uniform(.012,.035),(1 if la>0 else -1)*R.uniform(.012,.03)])
out,fl=run(q,N,A,dict(steps=130,short=60,turb=.00011,turbf=8,aniso=2.6,of=7,ok=5,oo=7,jet=jet,vortex=vx),threads=2); np.save(q+'.flow.npy',fl.astype('f2')); print(np.abs(fl).max())
c=np.clip(out[...,:3],0,1)*(1+.42*out[...,3:4]+.10*out[...,4:5]); np.save(q+'.rgb.npy',np.clip(c,0,1).astype('f2'))
print('ok')
