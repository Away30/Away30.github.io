# 把一组姿态合成循环视频和静态图：python post.py <名字> <姿态目录> <输出目录> [秒数]
# 手绘化（Kuwahara）、光晕、大气边光、灯光闪烁都在这里加；闪烁跟着星球表面走。
import sys, os, subprocess, numpy as np; from PIL import Image, ImageFilter
name,SRC,OUT=sys.argv[1:4]; T=float(sys.argv[4]) if len(sys.argv)>4 else 32; FPS=24; os.makedirs(OUT,exist_ok=True)
SC={'moon':(25.5,0,10),'mars':(33.5,0,10),'earth':(33,0,10),'jupiter':(29,-1.6,10),'ring':(0,0,0),'saturn':(39.5,0,10,-2.6),'uranus':(31,0,10),'neptune':(27.5,0,10),'pluto':(30.5,-.6,10,3)}[name]  # 画幅对应的世界宽度、镜头水平偏移、星球半径[、镜头垂直偏移]
SPIN={'jupiter':.8,'neptune':.8,'saturn':.6,'pluto':.8}.get(name,1)  # 和场景脚本里 pose() 的转角比例一致
LIT={'pluto':(.24,.95)}.get(name,(.80,.18))  # 主光来自画面的哪个方向（右，上）
STAR={'pluto':(.62,.20)}.get(name)  # 画面里的太阳
rim={'moon':(.10,.22,.26),'mars':(.62,.20,.10),'earth':(.16,.46,.80),'jupiter':(.60,.26,.10),'ring':(0,0,0),'saturn':(.42,.27,.12),'uranus':(.16,.56,.62),'neptune':(.10,.34,.86),'pluto':(.26,.40,.56)}[name]
poses=sorted(f for f in os.listdir(SRC) if f[0].isdigit()); load=lambda p:np.asarray(Image.open(f'{SRC}/{p}').convert('RGB'),'f')/255
def box(x,dy,dx,r):
    p=np.pad(x,((r,r),(r,r),(0,0)),'edge').cumsum(0,dtype='d').cumsum(1); p=np.pad(p,((1,0),(1,0),(0,0))); h,w=x.shape[:2]; y0=0 if dy<0 else r; x0=0 if dx<0 else r; n=r+1
    return ((p[y0+n:y0+n+h,x0+n:x0+n+w]-p[y0:y0+h,x0+n:x0+n+w]-p[y0+n:y0+n+h,x0:x0+w]+p[y0:y0+h,x0:x0+w])/n/n).astype('f')
def kuwahara(c,k):
    L=(c@np.array([.3,.59,.11],'f'))[...,None]; best=None
    for dy in(-1,1):
        for dx in(-1,1):
            m=box(c,dy,dx,k); v=box(L*L,dy,dx,k)-box(L,dy,dx,k)**2
            if best is None: out,best=m,v
            else: q=v<best; out=np.where(q,m,out); best=np.where(q,v,best)
    return out
def blur(x,r): # 大半径先缩小再模糊，省时间
    f=max(1,int(r/4)); h,w=x.shape[:2]; m=Image.fromarray((np.clip(x/2,0,1)*255).astype('uint8')); m=m.resize((w//f,h//f),Image.BOX).filter(ImageFilter.GaussianBlur(r/f)).resize((w,h),Image.BICUBIC); return np.asarray(m,'f')/255*2
def split(c): # 分成“底”和“灯”
    mx=c.max(-1,keepdims=True); sat=mx-c.min(-1,keepdims=True); hue=c[...,:1]-c[...,2:3]; warm=np.clip((mx-.62)/.22,0,1)*np.clip((sat-.30)*4,0,1)*(hue>.2); cool=np.clip((c[...,2:3]-.55)/.25,0,1)*np.clip((c[...,2:3]-c[...,:1]-.12)*5,0,1); return warm,cool
W=load(poses[0]).shape[0]; s=W/1400; yy,xx=np.mgrid[0:W,0:W].astype('f'); wx=(xx-W/2)/W*SC[0]+SC[1] if SC[0] else xx*0; wz=(W/2-yy)/W*SC[0]+(SC[3] if len(SC)>3 else 0) if SC[0] else yy*0
rr=np.hypot(wx,wz)/max(SC[2],1); on=(rr<1)&(SC[2]>0)
lit=np.clip(.5+.62*(wx*LIT[0]+wz*LIT[1])/max(SC[2],1),0,1)**1.5+.22*np.clip(-wx/max(SC[2],1),0,1)
atm=np.where(rr<1,np.exp(-np.clip(1-rr,0,1)/.045)*.55,np.exp(-np.clip(rr-1,0,9)/.032)*.62)*lit*(SC[2]>0); atm=atm[...,None]*np.array(rim,'f')
sunlit=0
if STAR: # 远处的太阳：小而亮的一点、一圈光晕、细长的衍射芒
    dx,dy=(xx/W-STAR[0]),(yy/W-STAR[1]); d=np.hypot(dx,dy); sp=lambda a,b:np.exp(-np.abs(a)/.055)*np.exp(-(b/.0016)**2)
    sunlit=(1.6*np.exp(-(d/.0085)**2))[...,None]*np.array([1,.97,.90],'f')+(.42*np.exp(-d/.022)+.13*np.exp(-d/.085))[...,None]*np.array([1,.74,.46],'f')+(.55*(sp(dx,dy)+sp(dy,dx))+.22*(sp((dx+dy)*.707,(dx-dy)*.707)+sp((dx-dy)*.707,(dx+dy)*.707)))[...,None]*np.array([1,.86,.66],'f'); sunlit=(sunlit*np.clip(np.minimum(np.minimum(xx,W-xx),np.minimum(yy,W-yy))/W/.15,0,1)[...,None]).astype('f') # 画幅边缘收到 0，看不出方框
def style(c):
    o=kuwahara(c,max(1,round(3*s)))*.5+c*.5; mx=o.max(-1,keepdims=True); o=o*np.clip(mx/.30,.35,1)**.38*1.16; g=o@np.array([.3,.59,.11],'f'); o=g[...,None]+(o-g[...,None])*1.10; warm,cool=split(c); return o,warm,cool
def lampglow(c,w,k): l=c*np.clip(w+k,0,1); return blur(l,5*s)*.55+blur(l,17*s)*.75+blur(l,55*s)*.85
print('style',len(poses),flush=True); P=[]
from concurrent.futures import ThreadPoolExecutor
def prep(p): c=load(p); o,w,k=style(c); return o.astype('f2'),(c*w).astype('f2'),(c*k).astype('f2'),lampglow(c,w,k).astype('f2')
with ThreadPoolExecutor(3) as ex: P=list(ex.map(prep,poses))
rng=np.random.default_rng(5); F=4096; amp=rng.choice([.10,.22,.75],F,p=[.60,.30,.10]).astype('f'); cyc=rng.integers(3,22,F).astype('f'); ph=rng.uniform(0,2*np.pi,F).astype('f')
def cells(th): # 每个像素属于哪一格灯（跟着表面转）
    q=np.sqrt(np.clip(1-rr**2,0,1)); lo=np.arctan2(-q,wx/max(SC[2],1))-0; lo=lo+th; la=np.arcsin(np.clip(wz/max(SC[2],1),-1,1)); a=np.floor(lo*70).astype(int); b=np.floor(la*70).astype(int); c=np.where(on,a*7919+b*104729,(xx//9).astype(int)*3571+(yy//9).astype(int)*15485863); return np.abs(c)%F
N=int(T*FPS); n=len(poses); D2R=np.pi/180
def tone(o): # 高光压缩：按最亮通道整体缩，色相不变，暖灯不会溢成柠檬黄
    m=np.maximum(o.max(-1,keepdims=True),1e-4); return .7*np.clip(o*np.where(m>.8,.8+.2*np.tanh((m-.8)/.45),m)/m,0,1)+.3*np.clip(o,0,1)
def frame(i,poster=False):
    t=i/N
    if name=='ring': f=t*n; a,b=int(f)%n,(int(f)+1)%n; k=f-int(f); th=0
    else: th=6*np.sin(2*np.pi*t); f=(th+6)/12*(n-1); a=min(int(f),n-2); b=a+1; k=f-a
    mix=lambda j:P[a][j].astype('f')*(1-k)+P[b][j].astype('f')*k
    id=cells(th*D2R*SPIN); tw=1+amp*np.sin(2*np.pi*cyc*t+ph); m=tw[id][...,None]; fl=(1+.10*np.sin(2*np.pi*37*t+ph)+.07*np.sin(2*np.pi*61*t+ph*3))[id//64*64%F][...,None]
    o=mix(0); w=mix(1); c=mix(2); o=o+w*(m-1)*.9+c*(fl-1)+mix(3)*(.97+.03*np.sin(2*np.pi*9*t))
    return tone(np.clip(o+atm+sunlit*(1+.05*np.sin(2*np.pi*7*t)+.03*np.sin(2*np.pi*19*t)),0,None))
def dither(o,i): r=np.random.default_rng(i); return (np.clip(o+(r.random(o.shape[:2]).astype('f')[...,None]-.5)*1.3/255,0,1)*255+.5).astype('uint8')
o=frame(0); al=np.asarray(Image.open(f'{SRC}/a.png').convert('RGBA'),'f')[...,3:]/255; Image.fromarray(dither(o,0)).save(f'{OUT}/{name}_still.png'); 
A=np.clip(al+(1-al)*np.clip(o.max(-1,keepdims=True)*1.02,0,1),0,1); rgb=np.where(A>1e-3,o/np.maximum(A,1e-3),0); im=Image.fromarray((np.clip(np.concatenate([rgb,A],-1),0,1)*255+.5).astype('uint8')); im.save(f'{OUT}/{name}.webp',quality=84,method=6,alpha_quality=80); im.resize((240,240),Image.LANCZOS).save(f'{OUT}/{name}-s.webp',quality=70,method=6)
Image.fromarray((np.clip(al[...,0],0,1)*255).astype('uint8')).save(f'{OUT}/{name}_a.png')
if os.environ.get('STILL'): sys.exit()
args=lambda *x:subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{W}','-r',str(FPS),'-i','-','-an','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-vf','scale=out_color_matrix=bt709',*x],stdin=subprocess.PIPE)
q=args('-c:v','libx264','-preset','medium','-crf','12',f'{OUT}/{name}_m.mp4')
with ThreadPoolExecutor(3) as ex:
    for s0 in range(0,N,12):
        for i,x in zip(range(s0,min(N,s0+12)),ex.map(lambda i:dither(frame(i),i).tobytes(),range(s0,min(N,s0+12)))): q.stdin.write(x)
q.stdin.close(); q.wait(); print('MASTER',N,flush=True)
