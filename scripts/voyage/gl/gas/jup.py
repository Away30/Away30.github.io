from lib import *; N=int(sys.argv[1]); q=sys.argv[2] if len(sys.argv)>2 else 'jup'
im=Image.open(os.environ.get('PIA07782','PIA07782-orig.jpg')).convert('RGB').resize((4096,2048),Image.LANCZOS); A=np.asarray(im,'f4')/255; A=np.roll(A,int(-.10*4096),1)
A=A[:,:,:]**2.2; LO,LA,U=grid(4096,2048); lat=np.degrees(LA[:,0])
L=A@np.array([.3,.59,.11]); s=np.asarray(Image.fromarray((np.clip(L**.45,0,1)*255).astype('u1')).resize((1024,512),Image.BOX),'f')/255
d=blur(s,3.)-blur(s,16.); fade=np.clip((68-np.abs(np.degrees(grid(1024,512)[1])))/10,0,1); ext=curl(d*fade)*-.0016
y=np.linspace(-90,90,256); g=lambda c,w,a:a*np.exp(-((y-c)/w)**2); jet=(g(7,4,1)+g(-7,4,1)+g(0,6,.45)+g(23.5,2.2,1.25)+g(17,3,-.45)+g(-18.5,3.2,-.6)+g(31,2.5,-.35)+g(36,2.5,.5)+g(-27,3,.5)+g(-33,3,-.3)+g(-37,2.5,.45)+g(48,3,.35)+g(-45,3,.35)+g(-52,3,.35)+g(56,3,.3))*.00045
D=np.pi/180; lonG=(505/1400-.10)*360-180; vx=[]; R=rngs(5)
for hemi in(1,-1): # 两极的旋涡群
    for k in range(9): a=k*40+R.uniform(-9,9); la=hemi*R.uniform(70,83); vx.append([np.cos(la*D)*np.cos(a*D),np.cos(la*D)*np.sin(a*D),np.sin(la*D),R.uniform(.05,.10),hemi*R.uniform(.010,.018)])
    vx.append([.02,.02,hemi,.13,hemi*.016])
out,fl=run(q,N,A,dict(steps=150,short=15,turb=.00042,turbf=7,aniso=1.5,of=9,ok=2.2,oo=7,jet=jet,vortex=vx),ext,threads=2); np.save(q+'.flow.npy',fl.astype('f2')); print(np.abs(fl).max())
pol=np.clip((np.abs(U[::8,::8,2])-.86)/.08,0,1); c=np.clip(out[...,:3],0,1)*(1+.80*out[...,3:4]+.28*out[...,4:5]); np.save(q+'.rgb.npy',np.clip(c,0,1).astype('f2'))

print('ok')
