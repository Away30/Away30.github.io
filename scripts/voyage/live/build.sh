#!/bin/sh
# 重新生成 js/globe.js：把 globe.c、ring.c 编译成 WebAssembly，嵌进 globe.src.js。需要 clang 和 wasm-ld（apt install clang lld）
set -e
H=$(cd "$(dirname "$0")" && pwd); W=$(mktemp); trap 'rm -f "$W"' EXIT
clang --target=wasm32 -O3 -ffast-math -msimd128 -mnontrapping-fptoint -mbulk-memory -nostdlib -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=16384 -o "$W" "$H/all.c"
python3 - "$W" "$H/globe.src.js" "$H/../../../js/globe.js" <<'P'
import base64,sys; b=base64.b64encode(open(sys.argv[1],'rb').read()).decode(); s=open(sys.argv[2],encoding='utf8').read(); open(sys.argv[3],'w',encoding='utf8').write(s.replace('@@WASM@@',b))
P
