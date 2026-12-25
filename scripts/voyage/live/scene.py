# 把 scripts/voyage/<名>.py 的场景搭出来（背面补成整球），供展开贴面和渲染前景物体用
import sys; sys.dont_write_bytecode=True
import os,re,json,time,types; V=os.path.abspath(os.environ['VOYAGE_SRC']) # scripts/voyage 的位置，由 render.sh 给出
src=open(V+'/world.py',encoding='utf8').read()
OVER='''
_scatter=scatter
def globe(name,hgt,m,R=1,ny=1500,nx=3400,ext=.24,center=(0,0,0),smooth=False): # 补成整球
    q=FINE; ny=int(ny*q); st=(np.pi+2*ext)/(nx*q-1); n2=int(np.ceil(2*np.pi/st))+1; la=np.linspace(-np.pi/2+1e-4,np.pi/2-1e-4,ny); lo=-np.pi-ext+np.minimum(np.arange(n2)*st,2*np.pi)
    LA,LO=np.meshgrid(la,lo,indexing='ij'); U=frame(LA,LO)[2]; V=U*hgt(U)[...,None]+np.array(center); i=np.arange(n2*ny).reshape(ny,n2); return mesh(name,V.reshape(-1,3),np.stack([i[:-1,:-1],i[:-1,1:],i[1:,1:],i[1:,:-1]],-1).reshape(-1,4),m,smooth)
def scatter(hgt,n,keep,size,m,lift=0,snap=240,center=(0,0,0),box=None): # 正面照原样撒，背面另用一组随机数，正面的样子不变
    global rng
    a=_scatter(hgt,n,keep,size,m,lift,snap,center,box)
    if box is None: old=rng; rng=np.random.default_rng(n+17); _scatter(hgt,int(n*(np.pi-.48)/(np.pi+.48)),keep,size,m,lift,snap,center,(-np.pi/2,np.pi/2,.24,np.pi-.24)); rng=old
    return a
DISHES=[]; _dish=dish
if os.environ.get('NODISH'): # 星球表面的天线不进贴面，网页里单独画
    def dish(p,up,aim,r,h,m,md,lampm): t=np.asarray(p,float)+norm(up)*h; DISHES.append([round(float(v),3) for v in(*t,*norm(aim),r)])
FLAMES=[]; _flame=flame
def flame(o,d,L,r,col,st): FLAMES.append([[round(float(x),4) for x in o],[round(float(x),5) for x in d],round(float(L),3),round(float(r),4),list(col),st]) # 喷焰不进贴面，网页里实时画
'''
def build(which,fine=.75,edit=None):
    s=open(f'{V}/{which}.py',encoding='utf8').read()
    if which in('moon','pluto'): m=re.search(r'for r0,n in\(.*?\n(?=def hgt)',s,re.S).group(0); s=s.replace(m,m+m.replace('-abs(d[1])','abs(d[1])'),1) # 背面也撒一份环形山
    if which=='uranus': s=re.sub(r'^curtain\(at\(.*$','',s,flags=re.M) # 极光在网页里实时画
    if which=='neptune' and os.environ.get('NODISH'): s=re.sub(r'^n0=.*$','',s,flags=re.M) # 探测缆不进贴面，网页里跟着基地一起画
    if edit: s=edit(s)
    i=src.index("exec(open(os.path.join(HERE,which+'.py')"); t=src[:i]+OVER+"exec(SCENE)\n"
    sys.argv=['world.py',which,'800','12','[]','/tmp/x']; sys.path.insert(0,V)
    g={'__file__':V+'/world.py','__name__':'w','SCENE':s,'FINE':fine}; t0=time.time(); exec(compile(t,'world','exec'),g); print('SCENE',which,round(time.time()-t0,1),flush=True); return g
