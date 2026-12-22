# 飞船姿态拼成 4×3 的图集：python shippack.py <姿态目录> <输出目录>
import sys, json, glob; from PIL import Image
S,O=sys.argv[1:3]; out=dict(n=12,cols=4,r=[.42,.42,.42,.42,.24,.24])
for k in('rear','front'):
    f=sorted(glob.glob(f'{S}/{k}[0-9]*.png')); a=[Image.open(p).convert('RGBA') for p in f]; w,h=a[0].size; m=Image.new('RGBA',(w*4,h*3))
    for i,x in enumerate(a): m.paste(x,(i%4*w,i//4*h))
    m.save(f'{O}/ship-{k}.webp',quality=80,method=6,alpha_quality=85); out[k]=json.load(open(f'{S}/{k}.json'))
json.dump(out,open(f'{O}/ship.json','w'),separators=(',',':'))
