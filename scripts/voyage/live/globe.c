/* 实时星球：逐像素算一颗自转的球。不用 WebGL，纯 CPU（WebAssembly SIMD），在后台线程里跑。
   贴面由 scripts/voyage/bake.py 从 Blender 场景展开：6 块，每块 N×N。每个像素两张 32 位图：
     col  底色 RGB（开方存）+ 自发光强度
     geo  法线偏移 a、b + 高度 + 自发光色调
   编译：clang --target=wasm32 -O3 -msimd128 -nostdlib -Wl,--no-entry -Wl,--import-memory ... */
#include <wasm_simd128.h>
typedef unsigned char u8; typedef unsigned int u32; typedef float f32;
#define EXPORT(n) __attribute__((export_name(#n)))
#define ADD16 wasm_i16x8_add
#define sqrtf __builtin_sqrtf
#define fabsf __builtin_fabsf
#define A_ 1.2732395f
#define B_ .2732395f
static inline f32 clampf(f32 x, f32 a, f32 b) { return x < a ? a : x > b ? b : x; }
static inline f32 smoothf(f32 a, f32 b, f32 x) { f32 t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

/* 参数区，由 JS 填写 */
typedef struct {
  f32 m[9];            /* 0  视图 → 贴面的旋转，按列 */
  f32 lv[3][3];        /* 9  三盏平行光在贴面坐标里的方向 */
  f32 lc[3][4];        /* 18 颜色 × 强度 / π */
  f32 amb[4];          /* 30 环境光；第四个：灯只在背光面亮的程度，0 = 一直亮（八颗行星都是 0） */
  f32 rim[4];          /* 34 大气边光颜色 */
  f32 lit[3];          /* 38 边光的朝向 x、y、背光侧 */
  f32 hmin, hmax;      /* 41 高度范围（以半径为 1） */
  f32 radius;          /* 43 球半径，像素 */
  f32 ring[8];         /* 44 星环：法线 xyz（贴面坐标）、内半径、外半径、主光投影用 */
  f32 lod;             /* 52 整体缩小时用低一级的图 */
  f32 emi;             /* 53 自发光倍数 */
  f32 atm[3];          /* 54 边光：里侧宽度、外侧宽度、强度 */
  f32 far;             /* 57 1 = 省一点：不算起伏的遮挡 */
  f32 cut, step;       /* 58 贴面清晰度的偏移；59 求交步子的疏密 */
  f32 bounds;         /* 60 开启高地投影包围测试 */
} Par;
Par P;
f32 HUE[257][4];     /* 自发光色调 → 颜色 */
f32 RINGA[1025];  /* 星环不透明度，按半径 */
EXPORT(addr) u32 addr(int k) { return k == 0 ? (u32)&P : k == 3 ? (u32)HUE : (u32)RINGA; }

typedef unsigned short u16_;
/* 一颗星的贴面在内存里：头部 + col 三级 + geo 三级 + 粗略的“起伏大不大”网格 */
typedef struct { int N; u32 *col[3], *geo[3]; u16_ *mask; u8 *peak, *height; } Tex;
#define MASK 32
EXPORT(texsize) u32 texsize(int N) { u32 n = 0; for (int l = 0; l < 3; l++) n += 6 * (N >> l) * (N >> l); return 64 + n * 8 + 18 * MASK * MASK + 6 * (N >> 1) * (N >> 1) + 64; }
EXPORT(texinit) void texinit(Tex *t, int N) { t->N = N; u32 *p = (u32 *)((u8 *)t + 64); for (int l = 0; l < 3; l++) { t->col[l] = p; p += 6 * (N >> l) * (N >> l); } for (int l = 0; l < 3; l++) { t->geo[l] = p; p += 6 * (N >> l) * (N >> l); } t->mask = (u16_ *)p; t->peak = (u8 *)(t->mask + 6 * MASK * MASK); t->height = t->peak + 6 * MASK * MASK; }
/* 从解码出来的 RGBA 条带里取一块。what：0 底色 RGB；1 自发光；2 法线 a；3 法线 b；4 高度；5 色调（后三样是半尺寸，放大一倍） */
EXPORT(put) void put(Tex *t, int face, int what, const u8 *src, int stride, int y0, int rows) {
  int N = t->N; u32 *c = t->col[0] + face * N * N, *g = t->geo[0] + face * N * N;
  if (what < 3) {
    for (int y = 0; y < rows; y++) { const u8 *s = src + y * stride; u32 *cc = c + (y0 + y) * N, *gg = g + (y0 + y) * N;
      for (int x = 0; x < N; x++, s += 4) { if (what == 0) cc[x] = (cc[x] & 0xff000000u) | (*(const u32 *)s & 0xffffffu); else if (what == 1) cc[x] = (cc[x] & 0xffffffu) | ((u32)s[0] << 24); else gg[x] = (gg[x] & 0xffffff00u) | s[0]; } }
  } else {
    int h = N / 2, sh = (what - 2) * 8; u32 keep = ~(255u << sh);
    for (int y = y0 * 2; y < (y0 + rows) * 2; y++) { f32 fy = (y - .5f) * .5f - y0; if (fy < 0) fy = 0; if (fy > rows - 1) fy = rows - 1; int j = (int)fy, j2 = j + 1 < rows ? j + 1 : j; fy -= j; const u8 *a = src + j * stride, *b = src + j2 * stride; u32 *gg = g + y * N;
      for (int x = 0; x < N; x++) { f32 fx = (x - .5f) * .5f; if (fx < 0) fx = 0; if (fx > h - 1) fx = h - 1; int i = (int)fx, i2 = i + 1 < h ? i + 1 : i; fx -= i; f32 v = (a[i * 4] * (1 - fx) + a[i2 * 4] * fx) * (1 - fy) + (b[i * 4] * (1 - fx) + b[i2 * 4] * fx) * fy; gg[x] = (gg[x] & keep) | ((u32)(v + .5f) << sh); } }
  }
}
EXPORT(finish) void finish(Tex *t, int thr) { /* 缩小的两级，和起伏网格：格子里高低差超过 thr 才需要逐步求交 */
  for (int l = 1; l < 3; l++) { int n = t->N >> l, m = n * 2; for (int k = 0; k < 2; k++) { u32 *d = (k ? t->geo : t->col)[l], *s = (k ? t->geo : t->col)[l - 1]; for (int f = 0; f < 6; f++, d += n * n, s += m * m) for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) {
    v128_t a = wasm_u16x8_load8x8(s + (y * 2) * m + x * 2), b = wasm_u16x8_load8x8(s + (y * 2 + 1) * m + x * 2), q = wasm_i16x8_add(a, b); q = wasm_i16x8_add(q, wasm_i64x2_shuffle(q, q, 1, 0)); q = wasm_u16x8_shr(wasm_i16x8_add(q, wasm_i16x8_splat(2)), 2); d[y * n + x] = wasm_u32x4_extract_lane(wasm_u8x16_narrow_i16x8(q, q), 0); } } }
  /* 求交和投影共用一级高度图，连续存放，逐帧无需取法线和颜色。 */
  const int side = t->N >> 1, span = side / MASK;
  for (int f=0; f<6; f++) for (int j=0; j<MASK; j++) for (int i=0; i<MASK; i++) {
    int peak = 0;
    for (int y=0; y<span; y++) for (int x=0; x<span; x++) {
      int at = (f*side+j*span+y)*side + i*span+x;
      int h = (t->geo[1][at] >> 16) & 255;
      t->height[at] = h;
      if (h > peak) peak = h;
    }
    t->peak[(f*MASK+j)*MASK+i] = peak;
  }
  int n = t->N >> 2, c = n / MASK; static u8 lo[MASK * MASK], hi[MASK * MASK];
  for (int f = 0; f < 6; f++) { u32 *g = t->geo[2] + f * n * n;
    for (int j = 0; j < MASK; j++) for (int i = 0; i < MASK; i++) { int a = 255, b = 0; for (int y = j * c; y < (j + 1) * c; y++) for (int x = i * c; x < (i + 1) * c; x++) { int h = (g[y * n + x] >> 16) & 255; if (h < a) a = h; if (h > b) b = h; } lo[j * MASK + i] = a; hi[j * MASK + i] = b; }
    for (int j = 0; j < MASK; j++) for (int i = 0; i < MASK; i++) { int a = 255, b = 0, r = 2; for (int y = j - r; y <= j + r; y++) for (int x = i - r; x <= i + r; x++) { if (x < 0 || y < 0 || x >= MASK || y >= MASK) continue; if (lo[y * MASK + x] < a) a = lo[y * MASK + x]; if (hi[y * MASK + x] > b) b = hi[y * MASK + x]; } t->mask[(f * MASK + j) * MASK + i] = b - a > thr ? b << 8 | a : 0; } }
}
typedef struct { int f; f32 u, v; } Hit;
static inline Hit cube(f32 x, f32 y, f32 z) { /* 方向 → 第几块、块里的坐标（0–1，含四周多留的边） */
  Hit h; f32 ax = fabsf(x), ay = fabsf(y), az = fabsf(z), a, b, i;
  if (ax >= ay && ax >= az) { h.f = x < 0; i = 1 / ax; a = y * i; b = z * i; } else if (ay >= az) { h.f = 2 + (y < 0); i = 1 / ay; a = x * i; b = z * i; } else { h.f = 4 + (z < 0); i = 1 / az; a = x * i; b = y * i; }
  h.u = a * (A_ - B_ * fabsf(a)); h.v = b * (A_ - B_ * fabsf(b)); return h;
}
static f32 ringShade(f32 x, f32 y, f32 z) { /* 星环挡在这一点和太阳之间多少 */
  const f32 *n = P.ring, *L = P.lv[0]; f32 e = L[0] * n[0] + L[1] * n[1] + L[2] * n[2], h = x * n[0] + y * n[1] + z * n[2], t; if (fabsf(e) < 1e-4f) return 1; t = -h / e; if (t < 0) return 1;
  x += t * L[0]; y += t * L[1]; z += t * L[2]; f32 r = sqrtf(x * x + y * y + z * z); r = (r - n[3]) / (n[4] - n[3]); if (r <= 0 || r >= 1) return 1; return 1 - RINGA[(int)(r * 1024)];
}
/* 下面一次算 4 个像素。V：4 个浮点 */
typedef v128_t V;
#define K_(x) wasm_f32x4_splat(x)
#define ADD wasm_f32x4_add
#define SUB wasm_f32x4_sub
#define MUL wasm_f32x4_mul
#define DIV wasm_f32x4_div
#define MIN wasm_f32x4_pmin
#define MAX wasm_f32x4_pmax
#define SEL(a, b, m) wasm_v128_bitselect(a, b, m)
#define L4(v, k) wasm_f32x4_extract_lane(v, k)
static inline V dot3(V a, V b, V c, const f32 *l) { return ADD(ADD(MUL(a, K_(l[0])), MUL(b, K_(l[1]))), MUL(c, K_(l[2]))); }
static inline V show(V s) { return MAX(K_(0), SUB(MUL(s, SUB(K_(1.19f), MUL(s, K_(.17f)))), K_(.0235f))); } /* 线性值的平方根 → 显示值，和 sRGB 曲线差不到 0.015 */
static inline V tapu(const u32 *p, int n, int fx, int fy) { /* 双线性取样，4 个 16 位整数在低半边，已经是 0–255 */
  V a = wasm_u16x8_load8x8(p), b = wasm_u16x8_load8x8(p + n); a = wasm_u16x8_shr(ADD16(wasm_i16x8_mul(a, wasm_i16x8_splat(256 - fy)), wasm_i16x8_mul(b, wasm_i16x8_splat(fy))), 8);
  a = wasm_i16x8_mul(a, wasm_i64x2_make((256 - fx) * 0x0001000100010001LL, fx * 0x0001000100010001LL)); return wasm_u16x8_shr(ADD16(a, wasm_i64x2_shuffle(a, a, 1, 0)), 8);
}
static inline V high4(const Tex *t, V x, V y, V z, f32 hk, f32 s1) { /* 四个方向上的地形高度（1 级图、最近点）。x y z 不必是单位长 */
  const V ax = wasm_f32x4_abs(x), ay = wasm_f32x4_abs(y), az = wasm_f32x4_abs(z), mx = wasm_v128_and(wasm_f32x4_ge(ax, ay), wasm_f32x4_ge(ax, az)), my = wasm_v128_andnot(wasm_f32x4_ge(ay, az), mx), im = DIV(K_(1), SEL(ax, SEL(ay, az, my), mx)), side = SEL(x, SEL(y, z, my), mx), pu = MUL(SEL(y, x, mx), im), pv = MUL(SEL(y, z, wasm_v128_not(wasm_v128_or(mx, my))), im);
  const int n = t->N >> 1; const V sc = K_(s1 * n), of = K_(.5f * n), u = wasm_i32x4_trunc_sat_f32x4(ADD(MUL(MUL(pu, SUB(K_(A_), MUL(wasm_f32x4_abs(pu), K_(B_)))), sc), of)), v = wasm_i32x4_trunc_sat_f32x4(ADD(MUL(MUL(pv, SUB(K_(A_), MUL(wasm_f32x4_abs(pv), K_(B_)))), sc), of));
  const V f = wasm_i32x4_sub(wasm_i32x4_splat(4), wasm_v128_or(wasm_v128_and(mx, wasm_i32x4_splat(4)), wasm_v128_and(my, wasm_i32x4_splat(2)))), i = wasm_i32x4_add(wasm_i32x4_mul(wasm_i32x4_add(wasm_i32x4_mul(wasm_i32x4_add(f, wasm_u32x4_shr(side, 31)), wasm_i32x4_splat(n)), v), wasm_i32x4_splat(n)), u); const u8 *g = t->height;
  return ADD(K_(P.hmin), MUL(K_(hk), wasm_f32x4_make(g[wasm_i32x4_extract_lane(i, 0)], g[wasm_i32x4_extract_lane(i, 1)], g[wasm_i32x4_extract_lane(i, 2)], g[wasm_i32x4_extract_lane(i, 3)])));
}
static inline V gap4(const Tex *t, V x, V y, V z, V q, f32 hk, f32 s1) { /* 视线上这一点离地面还有多高 */
  const f32 *m = P.m; return SUB(SUB(wasm_f32x4_sqrt(ADD(q, MUL(z, z))), K_(1)), high4(t, ADD(ADD(MUL(x, K_(m[0])), MUL(y, K_(m[3]))), MUL(z, K_(m[6]))), ADD(ADD(MUL(x, K_(m[1])), MUL(y, K_(m[4]))), MUL(z, K_(m[7]))), ADD(ADD(MUL(x, K_(m[2])), MUL(y, K_(m[5]))), MUL(z, K_(m[8]))), hk, s1));
}

/* 天王星的大部分地表接近海平面，少数冰峰把求交起点推到了球外很远。
   将可能高出基准面的贴面块保守投影到视平面。每格只记录可能遇到的最大半径。
   只跳过肯定在地表之外的步子，保留原步长、求交精度和所有地形阴影。 */
#define GRID 128
#define SCALE (GRID / 3.f)
static f32 roof[GRID][GRID];
static inline int cell(f32 x) { return (int)clampf(x * SCALE + GRID * .5f, 0, GRID - 1); }
static inline f32 uncube(f32 u) {
  return 2 * u / (A_ + sqrtf(A_ * A_ - 4 * B_ * fabsf(u)));
}
static void project(const Tex *t, f32 hk, f32 s1) {
  const f32 floor = 1.025f, *m = P.m;
  for (int j=0; j<GRID; j++) for (int i=0; i<GRID; i++) roof[j][i] = floor;
  for (int f=0; f<6; f++) for (int j=0; j<MASK; j++) for (int i=0; i<MASK; i++) {
    int peak = t->peak[(f*MASK+j)*MASK+i];
    const f32 hi = 1 + P.hmin + peak * hk + .0001f;
    if (hi <= floor) continue;
    const f32 a = uncube(((i+.5f)/MASK - .5f)/s1);
    const f32 b = uncube(((j+.5f)/MASK - .5f)/s1);
    const f32 d = (f & 1) ? -1.f : 1.f;
    const f32 x = f<2 ? d : a, y = f<2 ? a : f<4 ? d : b, z = f<4 ? b : d;
    const f32 r = (floor + hi) * .5f / sqrtf(1+a*a+b*b);
    const f32 cx = r*(m[0]*x+m[1]*y+m[2]*z), cy = r*(m[3]*x+m[4]*y+m[5]*z);
    /* 逆映射导数在有效范围小于 1.4，归一化不放大块内距离。加上高度半幅和四像素组余量。 */
    const f32 e = hi * 2.1f / MASK + (hi-floor)*.5f + 4/P.radius;
    int x1=cell(cx+e), y1=cell(cy+e);
    for (int row=cell(cy-e); row<=y1; row++) for (int col=cell(cx-e); col<=x1; col++)
      if (hi > roof[row][col]) roof[row][col] = hi;
  }
}
static V march4(const Tex *t, V x, V y, V q, f32 top, f32 s1, f32 hk, int near, f32 bound, V *ok) { /* 沿视线一步步找和地形的交点，返回深度；ok：碰到了 */
  f32 bot = 1 + P.hmin; { const f32 hi = P.hmin + hk * ((near >> 8) + 1), lo = P.hmin + hk * ((near & 255) - 1), q1 = L4(q, 1), w = (1 + hi) * (1 + hi) - q1; if (w > .1f && (hi - lo) * (hi - lo) * q1 < .0081f * w) { top = 1 + hi; bot = 1 + lo; } } /* 附近高低差不大时只在这一小段里找 */
  const V zt = wasm_f32x4_sqrt(MAX(K_(0), SUB(K_(top * top), q))), w = SUB(K_(bot * bot), q), zb = SEL(wasm_f32x4_sqrt(MAX(K_(0), w)), MUL(zt, K_(-.25f)), wasm_f32x4_gt(w, K_(0))), len = SUB(zt, zb); f32 lm = 0; for (int k = 0; k < 4; k++) { f32 l = wasm_f32x4_extract_lane(len, 0); if (k == 1) l = L4(len, 1); if (k == 2) l = L4(len, 2); if (k == 3) l = L4(len, 3); if (l > lm) lm = l; }
  const int n = (int)clampf(lm * P.radius * P.step, 4, 32); const V st = MUL(len, K_(1.f / n)); V z = zt, was = zt, lo = zt, hi = zt, hit = K_(0);
  int k = 0;
  if (top > bound) {
    V stop = SUB(K_(bound * bound), q);
    while (k <= n && wasm_i32x4_all_true(wasm_f32x4_gt(MUL(z,z), stop))) {
      was = z; z = SUB(z, st); k++;
    }
  }
  for (; k <= n; k++) { const V in = wasm_v128_andnot(wasm_f32x4_le(gap4(t, x, y, z, q, hk, s1), K_(0)), hit); lo = SEL(z, lo, in); hi = SEL(was, hi, in); hit = wasm_v128_or(hit, in); if (wasm_i32x4_all_true(hit)) break; was = z; z = SUB(z, st); }
  const V in0 = wasm_v128_andnot(wasm_f32x4_gt(w, K_(0)), hit); lo = SEL(zb, lo, in0); hi = SEL(zb, hi, in0); hit = wasm_v128_or(hit, in0); /* 从缝里漏过去的，就落在最低处，不留黑洞 */
  if (!wasm_v128_any_true(hit)) { *ok = hit; return lo; }
  for (int b = 0; b < 3; b++) { const V mid = MUL(ADD(lo, hi), K_(.5f)), in = wasm_f32x4_le(gap4(t, x, y, mid, q, hk, s1), K_(0)); lo = SEL(mid, lo, in); hi = SEL(hi, mid, in); }
  *ok = hit; return MUL(ADD(lo, hi), K_(.5f));
}
static inline int roughAt(const Tex *t, f32 x, f32 y, f32 z, f32 s1) { Hit h = cube(x, y, z); return t->mask[(h.f * MASK + (int)((h.v * s1 + .5f) * MASK)) * MASK + (int)((h.u * s1 + .5f) * MASK)]; }
EXPORT(globe) void globe(const Tex *t, u32 *out, int S, int y0, int y1) { /* 画到 S×S 的图里，球心在正中 */
  const f32 R = P.radius, iR = 1 / R, s1 = (f32)(t->N - 4) / t->N * .5f, hk = (P.hmax - P.hmin) / 255, half = S * .5f, *m = P.m; const int rugged = P.far == 0 && P.hmax - P.hmin > .02f, rings = P.ring[4] > 0;
  const f32 top = rugged ? 1 + P.hmax : 1, ext = 1 + P.atm[1] * 5, outer = top > ext ? top : ext, in = 1 - P.atm[0] * 5; const V zero = K_(0), one = K_(1), four = wasm_f32x4_make(0, 1, 2, 3); const u32 NN = t->N;
  const int bounded = rugged && P.bounds && t->N == 1024;
  if (bounded) project(t, hk, s1);
  for (int j = y0; j < y1; j++) { const f32 y = (half - j - .5f) * iR; u32 *o = out + j * S; const f32 w2 = outer * outer - y * y; int a = 0, b = S;
    if (w2 <= 0) { for (int i = 0; i < S; i++) o[i] = 0; continue; } { f32 w = sqrtf(w2) * R; a = (int)(half - w) & ~3; if (a < 0) a = 0; b = (int)(half + w) + 2; if (b > S) b = S; for (int i = 0; i < a; i++) o[i] = 0; for (int i = b; i < S; i++) o[i] = 0; }
    for (int i = a; i < b; i += 4) {
      const V x = MUL(ADD(four, K_(i + .5f - half)), K_(iR)), yy = K_(y), q = ADD(MUL(x, x), K_(y * y)), rr = wasm_f32x4_sqrt(q); const f32 near = L4(rr, 0) < L4(rr, 3) ? L4(rr, 0) : L4(rr, 3), farr = L4(rr, 0) > L4(rr, 3) ? L4(rr, 0) : L4(rr, 3);
      V cov = MIN(one, MAX(zero, ADD(MUL(SUB(one, rr), K_(R)), K_(.5f)))), z = wasm_f32x4_sqrt(MAX(zero, SUB(one, q))), iv = farr > 1 ? DIV(one, MAX(one, rr)) : one, px = MUL(x, iv), py = MUL(yy, iv), r_ = zero, g_ = zero, b_ = zero;
      const f32 bound = bounded ? roof[cell(y)][cell(L4(x,1))] : top;
      if (rugged && near < bound) { f32 xm = L4(px, 1), ym = L4(py, 1), zm = L4(z, 1); int rough = roughAt(t, m[0] * xm + m[3] * ym + m[6] * zm, m[1] * xm + m[4] * ym + m[7] * zm, m[2] * xm + m[5] * ym + m[8] * zm, s1);
        if (!rough) { xm = L4(x, 2); f32 w = top * top - xm * xm - y * y; if (w > 0) { zm = sqrtf(w); rough = roughAt(t, m[0] * xm + m[3] * y + m[6] * zm, m[1] * xm + m[4] * y + m[7] * zm, m[2] * xm + m[5] * y + m[8] * zm, s1); } }
        if (rough) { V ok, zz = march4(t, x, yy, q, top, s1, hk, rough, bound, &ok), in = wasm_f32x4_lt(q, K_(top * top)), n = DIV(one, wasm_f32x4_sqrt(MAX(K_(1e-6f), ADD(q, MUL(zz, zz))))); px = SEL(MUL(x, n), px, ok); py = SEL(MUL(yy, n), py, ok); z = SEL(MUL(zz, n), z, ok); cov = SEL(SEL(one, zero, ok), cov, in); } }
      if (wasm_v128_any_true(wasm_f32x4_gt(cov, zero))) {
        const V dx = ADD(ADD(MUL(px, K_(m[0])), MUL(py, K_(m[3]))), MUL(z, K_(m[6]))), dy = ADD(ADD(MUL(px, K_(m[1])), MUL(py, K_(m[4]))), MUL(z, K_(m[7]))), dz = ADD(ADD(MUL(px, K_(m[2])), MUL(py, K_(m[5]))), MUL(z, K_(m[8]))), ax = wasm_f32x4_abs(dx), ay = wasm_f32x4_abs(dy), az = wasm_f32x4_abs(dz);
        const V mx = wasm_v128_and(wasm_f32x4_ge(ax, ay), wasm_f32x4_ge(ax, az)), my = wasm_v128_andnot(wasm_f32x4_ge(ay, az), mx), mz = wasm_v128_not(wasm_v128_or(mx, my)), ma = SEL(ax, SEL(ay, az, my), mx), im = DIV(one, ma), pu = MUL(SEL(dy, dx, mx), im), pv = MUL(SEL(dy, dz, mz), im), side = SEL(dx, SEL(dy, dz, my), mx);
        const V fc = wasm_i32x4_add(wasm_v128_or(wasm_v128_and(my, wasm_i32x4_splat(2)), wasm_v128_and(mz, wasm_i32x4_splat(4))), wasm_u32x4_shr(side, 31));
        const V uu = ADD(MUL(MUL(pu, SUB(K_(A_), MUL(wasm_f32x4_abs(pu), K_(B_)))), K_(s1)), K_(.5f)), vv = ADD(MUL(MUL(pv, SUB(K_(A_), MUL(wasm_f32x4_abs(pv), K_(B_)))), K_(s1)), K_(.5f));
        V c4[4], g4[4]; { f32 U[4], W[4], Z[4]; int F[4]; wasm_v128_store(U, uu); wasm_v128_store(W, vv); wasm_v128_store(F, fc); wasm_v128_store(Z, z);
          for (int k = 0; k < 4; k++) { const f32 l = P.lod + P.cut + (Z[k] < .55f ? (.55f - Z[k]) * 2.4f : 0) + (((i + k) * 7 + j * 13 & 15) - 7.5f) * .02f; const int lv = l < .5f ? 0 : l < 1.5f ? 1 : 2, n = NN >> lv; int u = (int)(U[k] * n * 256) - 128, v = (int)(W[k] * n * 256) - 128, hi = (n - 1) * 256 - 1; u = u < 0 ? 0 : u > hi ? hi : u; v = v < 0 ? 0 : v > hi ? hi : v; const int at = (F[k] * n + (v >> 8)) * n + (u >> 8); c4[k] = tapu(t->col[lv] + at, n, u & 255, v & 255); g4[k] = tapu(t->geo[lv] + at, n, u & 255, v & 255); } }
#define TR(q4, A0, A1, A2, A3) { V s0 = wasm_i16x8_shuffle(q4[0], q4[1], 0, 8, 1, 9, 2, 10, 3, 11), s2 = wasm_i16x8_shuffle(q4[2], q4[3], 0, 8, 1, 9, 2, 10, 3, 11), t0 = wasm_i32x4_shuffle(s0, s2, 0, 4, 1, 5), t1 = wasm_i32x4_shuffle(s0, s2, 2, 6, 3, 7); A0 = wasm_f32x4_convert_u32x4(wasm_u32x4_extend_low_u16x8(t0)); A1 = wasm_f32x4_convert_u32x4(wasm_u32x4_extend_high_u16x8(t0)); A2 = wasm_f32x4_convert_u32x4(wasm_u32x4_extend_low_u16x8(t1)); A3 = wasm_f32x4_convert_u32x4(wasm_u32x4_extend_high_u16x8(t1)); }
        V cr, cg, cb, ce, na, nb, hh, hu; TR(c4, cr, cg, cb, ce) TR(g4, na, nb, hh, hu) (void)hh; na = MUL(SUB(na, K_(128)), K_(1 / 127.f)); nb = MUL(SUB(nb, K_(128)), K_(1 / 127.f));
        /* 贴面里存的是法线在这一块两个方向上的偏移，第三个方向补出来 */
        const V ta = ADD(SEL(dy, dx, mx), na), tb = ADD(SEL(dy, dz, mz), nb), tc = wasm_v128_or(wasm_f32x4_sqrt(MAX(zero, SUB(SUB(one, MUL(ta, ta)), MUL(tb, tb)))), wasm_v128_and(side, wasm_i32x4_splat(0x80000000))), nx = SEL(tc, ta, mx), ny = SEL(ta, SEL(tc, tb, my), mx), nz = SEL(tc, tb, mz);
        V l0 = MAX(zero, dot3(nx, ny, nz, P.lv[0])), l1 = MAX(zero, dot3(nx, ny, nz, P.lv[1])), l2 = MAX(zero, dot3(nx, ny, nz, P.lv[2])), gl = MIN(one, MAX(zero, ADD(MUL(dot3(dx, dy, dz, P.lv[0]), K_(5)), K_(.5f)))); l0 = MUL(l0, MUL(MUL(gl, gl), SUB(K_(3), ADD(gl, gl))));
        if (rugged) { /* 山和环形山边缘投下的影子：沿着阳光走几步，看有没有被挡住 */
          const V e = dot3(dx, dy, dz, P.lv[0]), go = wasm_v128_and(wasm_f32x4_gt(l0, K_(.003f)), wasm_f32x4_lt(e, K_(.8f)));
          if (wasm_v128_any_true(go) && roughAt(t, L4(dx, 1), L4(dy, 1), L4(dz, 1), s1)) { const V h0 = ADD(K_(1.0015f + P.hmin), MUL(hh, K_(hk))), x0 = MUL(dx, h0), y0_ = MUL(dy, h0), z0 = MUL(dz, h0); const f32 *L = P.lv[0]; V s = one; f32 d = .0075f;
            for (int c = 0; c < 7; c++, d *= 1.65f) { const V qx = ADD(x0, K_(L[0] * d)), qy = ADD(y0_, K_(L[1] * d)), qz = ADD(z0, K_(L[2] * d)), r = wasm_f32x4_sqrt(ADD(ADD(MUL(qx, qx), MUL(qy, qy)), MUL(qz, qz))); s = MIN(s, SUB(one, MUL(SUB(ADD(high4(t, qx, qy, qz, hk, s1), one), r), K_(1 / (.0035f + d * .10f))))); if (!wasm_v128_any_true(wasm_v128_and(go, wasm_f32x4_gt(s, zero)))) break; }
            l0 = SEL(MUL(l0, MAX(zero, s)), l0, go); } }
        if (rings) { f32 A[4], B[4], C[4], D[4]; wasm_v128_store(A, dx); wasm_v128_store(B, dy); wasm_v128_store(C, dz); wasm_v128_store(D, l0); for (int k = 0; k < 4; k++) if (D[k] > .003f) D[k] *= ringShade(A[k], B[k], C[k]); l0 = wasm_v128_load(D); }
        const V k2 = K_(1 / 65025.f); cr = MUL(MUL(MUL(cr, cr), k2), ADD(ADD(K_(P.amb[0]), MUL(l0, K_(P.lc[0][0]))), ADD(MUL(l1, K_(P.lc[1][0])), MUL(l2, K_(P.lc[2][0]))))); cg = MUL(MUL(MUL(cg, cg), k2), ADD(ADD(K_(P.amb[1]), MUL(l0, K_(P.lc[0][1]))), ADD(MUL(l1, K_(P.lc[1][1])), MUL(l2, K_(P.lc[2][1]))))); cb = MUL(MUL(MUL(cb, cb), k2), ADD(ADD(K_(P.amb[2]), MUL(l0, K_(P.lc[0][2]))), ADD(MUL(l1, K_(P.lc[1][2])), MUL(l2, K_(P.lc[2][2])))));
        if (P.amb[3] > 0) ce = MUL(ce, MAX(K_(1 - P.amb[3]), MIN(one, SUB(K_(.55f), MUL(dot3(dx, dy, dz, P.lv[0]), K_(3.4f))))));
        if (wasm_v128_any_true(wasm_f32x4_gt(ce, K_(3)))) { V h0 = wasm_v128_load(HUE[(int)L4(hu, 0)]), h1 = wasm_v128_load(HUE[(int)L4(hu, 1)]), h2 = wasm_v128_load(HUE[(int)L4(hu, 2)]), h3 = wasm_v128_load(HUE[(int)L4(hu, 3)]), s0 = wasm_i32x4_shuffle(h0, h1, 0, 4, 1, 5), s1_ = wasm_i32x4_shuffle(h2, h3, 0, 4, 1, 5), s2 = wasm_i32x4_shuffle(h0, h1, 2, 6, 3, 7), s3 = wasm_i32x4_shuffle(h2, h3, 2, 6, 3, 7); ce = MUL(MUL(ce, ce), K_(P.emi / 65025.f)); cr = ADD(cr, MUL(ce, wasm_i64x2_shuffle(s0, s1_, 0, 2))); cg = ADD(cg, MUL(ce, wasm_i64x2_shuffle(s0, s1_, 1, 3))); cb = ADD(cb, MUL(ce, wasm_i64x2_shuffle(s2, s3, 0, 2))); }
        cr = show(wasm_f32x4_sqrt(MIN(one, cr))); cg = show(wasm_f32x4_sqrt(MIN(one, cg))); cb = show(wasm_f32x4_sqrt(MIN(one, cb)));
        V mm = MAX(cr, MAX(cg, cb)), w = MIN(one, MAX(K_(.35f), MUL(mm, K_(1 / .30f)))); w = MUL(ADD(K_(.4067f), MUL(w, SUB(K_(.8423f), MUL(w, K_(.249f))))), K_(1.16f)); /* 和 post.py 一致：提亮暗部、略加饱和 */
        const V lu = MUL(ADD(ADD(MUL(cr, K_(.3f)), MUL(cg, K_(.59f))), MUL(cb, K_(.11f))), K_(-.10f)); w = MUL(w, cov); r_ = MAX(zero, MUL(ADD(MUL(cr, K_(1.10f)), lu), w)); g_ = MAX(zero, MUL(ADD(MUL(cg, K_(1.10f)), lu), w)); b_ = MAX(zero, MUL(ADD(MUL(cb, K_(1.10f)), lu), w));
      }
      if (farr > in) { /* 大气边光 */
        const V ot = wasm_f32x4_gt(rr, one), w = MUL(wasm_f32x4_abs(SUB(rr, one)), SEL(K_(1 / P.atm[1]), K_(1 / P.atm[0]), ot)); V e = MAX(zero, SUB(one, MUL(w, K_(.2f)))), e2 = MUL(e, e); e = MUL(MUL(e2, e2), e); V li = MIN(one, MAX(zero, ADD(K_(.5f), MUL(ADD(MUL(x, K_(P.lit[0])), K_(y * P.lit[1])), K_(.62f))))); li = ADD(MUL(li, wasm_f32x4_sqrt(li)), MUL(K_(.22f), MAX(zero, MUL(x, K_(P.lit[2]))))); e = MUL(MUL(e, li), SEL(K_(.62f * P.atm[2]), K_(.55f * P.atm[2]), ot)); r_ = ADD(r_, MUL(e, K_(P.rim[0]))); g_ = ADD(g_, MUL(e, K_(P.rim[1]))); b_ = ADD(b_, MUL(e, K_(P.rim[2])));
      }
      V mm = MAX(r_, MAX(g_, b_)), hot = wasm_f32x4_gt(mm, K_(.8f)); if (wasm_v128_any_true(hot)) { V u = MUL(SUB(mm, K_(.8f)), K_(1 / .45f)), u2 = MUL(u, u), th = MIN(one, DIV(MUL(u, ADD(K_(27), u2)), ADD(K_(27), MUL(u2, K_(9))))), f = DIV(ADD(MUL(ADD(K_(.8f), MUL(th, K_(.2f))), K_(.7f)), MUL(MIN(one, mm), K_(.3f))), MAX(mm, K_(.1f))); f = SEL(f, one, hot); r_ = MUL(r_, f); g_ = MUL(g_, f); b_ = MUL(b_, f); mm = MUL(mm, f); }
      const V al = MIN(one, MAX(cov, mm)), k = DIV(K_(255), MAX(al, K_(.004f))), hf = K_(.5f); const V R4 = wasm_i32x4_trunc_sat_f32x4(ADD(MUL(r_, k), hf)), G4 = wasm_i32x4_trunc_sat_f32x4(ADD(MUL(g_, k), hf)), B4 = wasm_i32x4_trunc_sat_f32x4(ADD(MUL(b_, k), hf)), A4 = wasm_i32x4_trunc_sat_f32x4(ADD(MUL(al, K_(255)), hf)); const V p16 = wasm_i16x8_narrow_i32x4(R4, G4), q16 = wasm_i16x8_narrow_i32x4(B4, A4), p8 = wasm_u8x16_narrow_i16x8(p16, q16), px4 = wasm_i8x16_shuffle(p8, p8, 0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15);
      if (i + 4 <= S) wasm_v128_store(o + i, px4); else { u32 T[4]; wasm_v128_store(T, px4); for (int e = i; e < S; e++) o[e] = T[e - i]; }
    }
  }
}
