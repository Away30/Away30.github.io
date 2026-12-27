# 静态图打包：<星>-l.png → -l.webp（低空，带透明）；<星>.png → .webp（停靠，保留原尺寸）和 -s.webp（240 缩略图）
import sys,os; from PIL import Image
SRC,OUT=sys.argv[1],sys.argv[2]
for n in sys.argv[3:]:
    if n != "ring":  # 巨环只有停靠图
        a=Image.open(f'{SRC}/{n}-l.png'); f=f'{OUT}/{n}-l.webp'; a.save(f,quality=80,alpha_quality=80,method=6); print(n,a.size,os.path.getsize(f)//1024,'KB',end=' ')
    if os.path.exists(f'{SRC}/{n}.png'):
        d=Image.open(f'{SRC}/{n}.png'); f=f'{OUT}/{n}.webp'; d.save(f,quality=84,alpha_quality=84,method=6); g=f'{OUT}/{n}-s.webp'; d.resize((240,240),Image.LANCZOS).save(g,quality=80,method=6); print(d.size,os.path.getsize(f)//1024,os.path.getsize(g)//1024,'KB')
