# 归档 / 月球：坑坑洼洼的月面上挖出一口巨井当档案库，边上是深空天线阵和基地
R=10; T=luma(TEX+'/moon.webp'); T=np.roll(T,T.shape[1]//3,1); lon0,lat0,ba=-1.02,.16,.46; D=frame(np.array([lat0]),np.array([lon0]))[2][0]; ang=lambda u:np.arccos(np.clip(u@D,-1,1))/ba
cr=np.random.default_rng(21); CR=[]
for r0,n in((.26,3),(.15,9),(.085,34),(.05,90),(.028,260)):
    for _ in range(n):
        d=norm(cr.normal(size=3)); d[1]=-abs(d[1])
        if ang(d[None])[0]>1.25+r0/ba and all(np.arccos(np.clip(d@c,-1,1))>.72*(r0+q) for c,q in CR if q>.06): CR.append((d,r0*cr.uniform(.75,1.2)))
def hgt(u):
    s=u.shape; u=u.reshape(-1,3); r=R+.42*(samp(T,u)-.5)+.07*noise3(u,3)
    for d,q in CR:
        c=u@d; i=np.nonzero(c>math.cos(q*1.5))[0]; k=np.arccos(np.clip(c[i],-1,1))/q; dep=3.4*q*min(1,.10/q+.40)
        r[i]+=np.where(k<1,-dep*(1-np.clip(k,.42,1)**2.4)+dep*.34*np.exp(-((k-1)/.13)**2)+(dep*.45*np.exp(-(k/.13)**2) if q>.1 else 0),dep*.34*np.exp(-((k-1)/.20)**2))
    k=ang(u); st=np.floor(np.clip(1-k,0,1)*7)/7; r=np.where(k<1,R-.25-2.6*st,r); r=np.where((k>=1)&(k<1.09),R+.38,r); return r.reshape(s[:-1])
rock=mat('rock',(.115,.135,.145),.8,.05,var=.55); steel=mat('steel',(.13,.155,.165),.5,.3,var=1.2); dark=mat('dark',(.028,.036,.042),.5,.3); white=mat('white',(.42,.45,.46),.55,.1,var=1.5)
lamp=mat('lamp',emit=(1,.34,.06),es=1.25); hot=mat('hot',emit=(1,.30,.05),es=1.5); cold=mat('cold',emit=(.25,.8,1),es=.9); red=mat('red',emit=(1,.05,.03),es=2)
globe('body',hgt,rock)
city=lambda u:np.maximum(noise3(cell(u,40),1.3,3,seed=3),noise3(cell(u,90),1.3,3,seed=3)-.12)>.55-.12*np.exp(-((ang(u)-1.2)/.6)**2)*4
big=lambda n:np.stack([rng.uniform(.4,1.5,n),rng.uniform(.03,.16,n),rng.uniform(.04,.15,n)],-1); out=lambda u,a,o:city(u)&(ang(u)>1.1)
scatter(hgt,150000,out,gs(.13,.012,.018),steel); scatter(hgt,9000,out,big,steel,snap=96); scatter(hgt,60000,out,gs(.10,.014,.025),dark)
scatter(hgt,60000,lambda u,a,o:ang(u)<1.12,gs(.10,.010,.02),steel,snap=420); scatter(hgt,50000,lambda u,a,o:ang(u)<1.12,gs(.08,.012,.03),dark,snap=420)
street=lambda u,a,o:(np.abs(np.sin(a*52))<.16)|(np.abs(np.sin(o*41.6))<.13)
scatter(hgt,60000,lambda u,a,o:out(u,a,o)&street(u,a,o)&(noise3(u,4,2,seed=9)>.25),wn(.035),lamp,lift=.10); scatter(hgt,6000,lambda u,a,o:city(u)&(noise3(u,5,2,seed=5)>.30),wn(.015),cold,lift=.12); scatter(hgt,9000,lambda u,a,o:(ang(u)<1.0)&(noise3(u,6,2,seed=6)>.2),wn(.03),lamp,lift=.07,snap=420)
_,t1,t2=basis(D)
def circle(a,r,m,w,n=900,duty=1.0,seg=30):
    th=np.arange(n)/n*2*np.pi; th=th[((np.arange(n)//seg)%5<5*duty)]; d=math.cos(a)*D+math.sin(a)*(np.cos(th)[:,None]*t1+np.sin(th)[:,None]*t2); T_=-np.sin(th)[:,None]*t1+np.cos(th)[:,None]*t2; boxes('c',d*r,np.tile([2*np.pi*r*math.sin(a)/n*1.05,w,w],(len(d),1)),T_,np.cross(d,T_),d,m)
circle(ba*1.045,R+.42,hot,.09); circle(ba*1.09,R+.40,dark,.22)
for j in range(1,7): circle(ba*(1-j/7),R-.25-2.6*(j-1)/7+.03,hot if j%2 else lamp,.045,duty=.8)
circle(ba*.10,R-2.7,hot,.5,n=200)
for a in np.linspace(0,2*np.pi,24,endpoint=False):
    d=np.array([math.cos(ba*x)*D+math.sin(ba*x)*(math.cos(a)*t1+math.sin(a)*t2) for x in np.linspace(.95,1.32,16)]); T_=np.cross(d,np.cross(D,d)); T_/=np.linalg.norm(T_,axis=1)[:,None]; boxes('rib',d*(R+.42),np.tile([.17,.26,.5],(16,1)),T_,np.cross(d,T_),d,dark)
at=lambda la,lo:frame(np.array([la]),np.array([lo]))[2][0]
for la,lo,r,h in((.60,-2.62,.95,.9),(.36,-2.80,.70,.8),(.83,-2.35,.62,.7),(.14,-2.92,.52,.6),(1.06,-1.75,.80,.8),(-.62,-2.42,.60,.6)): # 天线阵
    u=at(la,lo); g=u*(hgt(u[None])[0]-.05); dish(g,u,norm(u*.9+np.array([-.55,-.75,.45])),r,h,white,steel,red); e,n_,_=frame(np.array([la]),np.array([lo]))
    k=26; q=rng.uniform(-1,1,(k,2))*r*1.3; boxes('hut',g+q[:,:1]*e+q[:,1:]*n_,np.stack([rng.uniform(.1,.34,k),rng.uniform(.08,.2,k),rng.uniform(.06,.2,k)],-1),np.tile(e,(k,1)),np.tile(n_,(k,1)),np.tile(u,(k,1)),steel); q=rng.uniform(-1,1,(30,2))*r*1.4; boxes('hl',g+q[:,:1]*e+q[:,1:]*n_+u*.1,np.full((30,3),.035),np.tile(e,(30,1)),np.tile(n_,(30,1)),np.tile(u,(30,1)),lamp)
bs=np.random.default_rng(5); c0=at(-.30,-2.02); e0,n0,_=[x[0] for x in frame(np.array([-.30]),np.array([-2.02]))] # 月面基地：穹顶和连廊
P_=[]
for k in range(17):
    x,y=bs.normal(0,1.15,2)*[1.25,.8]; u=norm(c0*R+e0*x+n0*y); q=bs.uniform(.16,.42); g=u*(hgt(u[None])[0]-.03); P_.append(g); lathe(g,u,[(q*1.12,0),(q*1.12,q*.16),(q*.98,q*.18)]+[(q*.98*math.cos(t),q*.18+q*.72*math.sin(t)) for t in np.linspace(.05,1.5,9)],white if k%3 else steel,28); th=np.linspace(0,2*np.pi,5,endpoint=False)+k; _,a_,b_=basis(u); boxes('w',g+u*q*.10+q*1.13*(np.cos(th)[:,None]*a_+np.sin(th)[:,None]*b_),np.full((5,3),.035),np.tile(a_,(5,1)),np.tile(b_,(5,1)),np.tile(u,(5,1)),lamp)
A=[];B=[]
for i,p in enumerate(P_):
    for j in sorted(range(len(P_)),key=lambda j:np.linalg.norm(P_[j]-p))[1:3]: A.append(p*1.006); B.append(P_[j]*1.006)
beam(A,B,.07,steel)
sun((-.95,-.02,-.30),(1,.42,.15),6.4); sun((.93,.30,.12),(.08,.55,.68),.95); sun((.2,1,-.2),(.20,.42,.5),.15)
cam((0,-120,0),(0,0,0),ortho=25.5)
def pose(t,rig): rig.rotation_euler=(0,0,t)
