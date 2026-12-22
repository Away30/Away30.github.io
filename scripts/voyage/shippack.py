# 飞船 60 个朝向拼成 10×6 的图集：python shippack.py <朝向目录> <输出目录>
import sys, json, glob; from PIL import Image
S,O=sys.argv[1:3]; f=sorted(glob.glob(f'{S}/[0-9][0-9].png')); J={}; [J.update(json.load(open(p))) for p in glob.glob(f'{S}/*.json')]
for name,w,h,q in(('ship',640,400,74),('ship-s',400,250,72)):
    m=Image.new('RGBA',(w*10,h*6))
    for i,p in enumerate(f): m.paste(Image.open(p).convert('RGBA').resize((w,h),Image.LANCZOS),(i%10*w,i//10*h))
    m.save(f'{O}/{name}.webp',quality=q,method=6,alpha_quality=80)
json.dump(dict(cols=10,**{'from':30,'to':330},r=[.0175]*4+[.026],at=[[J[str(i)]['noz'][k]+J[str(i)]['aft'][k] for k in range(5)] for i in range(len(f))]),open(f'{O}/ship.json','w'),separators=(',',':'))
