# 帧 → 首尾相接的循环录像：python loop.py <帧目录> <输出.webm> <总帧数> <叠化帧数> [crf] [帧率]。帧率低于 24 时自动补间；补间会丢掉末尾几帧，所以结尾再接上开头 4 帧、按整圈的帧数截断，否则每圈会跳一下
import sys,subprocess; from PIL import Image
D,O,N,X=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); crf=sys.argv[5] if len(sys.argv)>5 else '36'; L=N-X; FR=int(sys.argv[6]) if len(sys.argv)>6 else 24; im=lambda i:Image.open(f'{D}/{i:04d}.jpg').convert('RGB'); w,h=im(0).size
p=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{w}x{h}','-r',str(FR),'-i','-',*([] if FR>=24 else ['-vf','minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1']),'-c:v','libvpx-vp9','-crf',crf,'-b:v','0','-row-mt','1','-threads','2','-cpu-used','3','-g','96','-pix_fmt','yuv420p','-frames:v',str(L*24//FR if FR<24 else L),O],stdin=subprocess.PIPE)
for i in [*range(L),*(range(4) if FR<24 else [])]: # 开头 X 帧由结尾的 X 帧叠化过来，所以最后一帧接第一帧是连着的
    a=im(i)
    if i<X: t=(i+.5)/X; t=t*t*(3-2*t); a=Image.blend(im(L+i),a,t)
    try: p.stdin.write(a.tobytes())
    except BrokenPipeError: break # 帧数够了，ffmpeg 先收工

try: p.stdin.close()
except BrokenPipeError: pass
p.wait(); import os; print(O,L,'帧',os.path.getsize(O)//1024,'KB')
