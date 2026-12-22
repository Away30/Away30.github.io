#!/bin/sh
# 把 post.py 产出的母带压成网页用的两种格式：sh encode.sh <母带目录> <img/voyage> <名字...>
set -e
M=$1; O=$2; shift 2
for n in "$@"; do
  case $n in moon|ring) A=43 B=31;; *) A=36 B=28;; esac  # 月球和巨环细碎灯光多，压狠一点也看不出
  ffmpeg -loglevel error -y -i "$M/${n}_m.mp4" -an -c:v libvpx-vp9 -pix_fmt yuv420p -b:v 0 -crf ${CRF9:-$A} -row-mt 1 -threads 4 -tile-columns 1 -cpu-used 3 -g 240 -colorspace bt709 -color_primaries bt709 -color_trc bt709 "$O/$n.webm"
  ffmpeg -loglevel error -y -i "$M/${n}_m.mp4" -an -c:v libx264 -profile:v high -pix_fmt yuv420p -preset slow -crf ${CRF4:-$B} -tune animation -movflags +faststart -colorspace bt709 -color_primaries bt709 -color_trc bt709 "$O/$n.mp4"
done
