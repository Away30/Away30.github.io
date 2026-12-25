# 天线小图打包：python packdish.py <素材目录> <名>
import sys,os; import numpy as np; from PIL import Image; OUT,which=sys.argv[1:3]; src=open('packprop.py').read(); i=src.index('def blur'); j=src.index('fs=sorted'); exec(src[i:j])
d=np.load(f'prop/dish_{which}.npy'); o=np.concatenate([np.concatenate([small(dev(c),112) for c in r],1) for r in d]); Image.fromarray((o*255+.5).astype('uint8')).save(f'{OUT}/{which}-d.webp',quality=82,method=6); print(which,o.shape,os.path.getsize(f'{OUT}/{which}-d.webp')//1024,'KB')
