#!/bin/sh
# 重新生成一颗星球的全部素材：sh render.sh <moon|mars|jupiter|saturn|uranus|neptune|pluto|earth|ring> <工作目录>
# 需要：python 3.11+ 与 bpy（pip install bpy numpy pillow）、ffmpeg。4 核 CPU 上每颗约 20 分钟。
set -e
H=$(cd "$(dirname "$0")" && pwd); N=$1; T=$2; O=$H/../../img/voyage
if [ "$N" = ring ]; then P="[(-1,0)]+[(k,15*k/44) for k in range(44)]"; S=26; else P="[(-1,0)]+[(k,-6+12*k/39) for k in range(40)]"; S=32; fi
python "$H/world.py" "$N" 900 14 "$P" "$T/$N"
python "$H/post.py" "$N" "$T/$N" "$T/out" "$S"
cp "$T/out/$N.webp" "$T/out/$N-s.webp" "$O/"
sh "$H/encode.sh" "$T/out" "$O" "$N"
