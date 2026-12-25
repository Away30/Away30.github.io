#!/bin/sh
# 重新生成一颗实时星球的贴面和前景小图：sh render.sh <earth|moon|mars|jupiter|saturn|uranus|neptune|pluto|ring> <工作目录>
# 需要：pip install bpy numpy pillow openexr。4 核 CPU 上每颗 10–15 分钟，内存约 6 GB，不要两颗一起跑。解释器可用 PYTHON=… 指定
set -e
H=$(cd "$(dirname "$0")" && pwd); O=$H/../../../img/voyage; P=${PYTHON:-python3}; N=$1
mkdir -p "$2/bake" "$2/prop"; cp "$H"/*.py "$H"/*.osl "$2/"; cd "$2"; VOYAGE_SRC=$H/..; export VOYAGE_SRC
sheet() { QG=$2 "$P" pack.py "$1" "$O" $3; } # QG：灰度贴面的压缩质量，画面越细给得越低，免得文件太大
case $N in
  ring) for m in 0 1 2; do for k in seg full; do RM=$m RK=$k "$P" bakering.py; done; done; "$P" packring.py "$O" ;;
  earth) "$P" bake.py earth 1024 20; sheet earth 66 "1024 512"; "$P" props.py earth; "$P" packprop.py "$O" earth 420 ;;
  moon) NODISH=1 "$P" bake.py moon 1024 20; sheet moon 60 "1024 512"; "$P" dishsheet.py moon; "$P" packdish.py "$O" moon ;;
  mars) "$P" bake.py mars 1024 20; sheet mars 62 "1024 512"; "$P" ringtop.py mars 1536; "$P" packhoop.py "$O" mars 1400 ;;
  jupiter) "$P" bake.py jupiter 1024 20; sheet jupiter 72 "1024 512"; "$P" bake.py jupiter 1024 20 ice; sheet jupiter_ice 55 512 ;;
  saturn) "$P" bake.py saturn 1024 20; sheet saturn 72 "1024 512"; "$P" ringtop.py saturn 2048; "$P" packhoop.py "$O" saturn 1800; "$P" props.py saturn; "$P" packprop.py "$O" saturn 640 ;;
  uranus) NODISH=1 "$P" bake.py uranus 1024 20; sheet uranus 60 "1024 512"; "$P" dishsheet.py uranus; "$P" packdish.py "$O" uranus ;;
  neptune) NODISH=1 "$P" bake.py neptune 1024 20; sheet neptune 60 "1024 512"; "$P" props.py neptune; "$P" packprop.py "$O" neptune 460 ;;
  pluto) "$P" bake.py pluto 1024 20; sheet pluto 60 "1024 512"; "$P" props.py pluto; "$P" packprop.py "$O" pluto 540 ;;
  *) echo "不认识的名字：$N"; exit 1 ;;
esac
