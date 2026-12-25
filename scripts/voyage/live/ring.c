/* 实时巨环：正面（圆环面）、内壁、外壁三张贴面，各只存一段（15°，24 段相同）。环绕自己的轴转，灯不动。
   镜头不变的时候，每个像素落在环上的哪里也不变，所以先算一遍“位置表”存起来，之后每帧只查贴面，很省。 */
#define RI 10.f
#define RO 12.4f
#define DP 8.2f
#define SEG 24
#define TU 192
#define FULL 49152 /* 一整圈 = 24 段 × 2048 */
typedef struct { unsigned short a, v; unsigned short a1, v1; u32 light; u8 kind, h0, h1, n; } Rec; /* kind 0 正面 1 内壁 2 外壁；n = 后面还有几条 */
typedef struct { f32 o[3], r[3], u[3], f[3], half, k; f32 v0[3], v1[3]; } RPar; /* 镜头位置、右、上、前，画面半宽（像素），每像素对应的切线值 */
static RPar RP; static int VH[3] = {240, 472, 472};
EXPORT(raddr) u32 raddr(void) { return (u32)&RP; }
/* 贴面内存：每面 alb（带透明度）、emi，外壁多一张高度；宽 TU+1（最后一列重复第一列）；光照图 128×48 每面 */
typedef struct { u32 *alb[3][3], *emi[3][3], *light; u8 *hi, tall[64]; } RTex; static RTex RT; /* 每样三级，画小了用低一级的，边缘不会锯齿 */
EXPORT(rsize) u32 rsize(void) { u32 n = 0; for (int m = 0; m < 3; m++) for (int l = 0; l < 3; l++) n += ((TU >> l) + 1) * (VH[m] >> l) * 8; return n + 128 * 48 * 3 * 4 + (TU + 1) * VH[2] + 64; }
EXPORT(rinit) void rinit(u8 *p) { for (int m = 0; m < 3; m++) for (int l = 0; l < 3; l++) { u32 n = ((TU >> l) + 1) * (VH[m] >> l) * 4; RT.alb[m][l] = (u32 *)p; p += n; RT.emi[m][l] = (u32 *)p; p += n; } RT.light = (u32 *)p; p += 128 * 48 * 12; RT.hi = p; }
static void half(const u32 *s, int w, int h, u32 *d) { /* s 宽 w+1，d 宽 w/2+1 */
  int n = w / 2; for (int y = 0; y < h / 2; y++) { u32 *o = d + y * (n + 1); const u32 *a = s + 2 * y * (w + 1), *b = a + w + 1; for (int x = 0; x < n; x++) { u32 v = 0; for (int c = 0; c < 32; c += 8) v |= (((a[2 * x] >> c & 255) + (a[2 * x + 1] >> c & 255) + (b[2 * x] >> c & 255) + (b[2 * x + 1] >> c & 255) + 2) >> 2) << c; o[x] = v; } o[n] = o[0]; }
}
/* 图里从上到下：正面 底色|灯，内壁 底色|灯，外壁 底色|灯，每行两块并排，第三块是灰度（透明度 / 外壁高度）；最下面是三张光照图 */
EXPORT(rput) void rput(const u8 *src, int stride) {
  int y0 = 0; for (int m = 0; m < 3; m++) { for (int y = 0; y < VH[m]; y++) { const u32 *s = (const u32 *)(src + (y0 + y) * stride); u32 *a = RT.alb[m][0] + y * (TU + 1), *e = RT.emi[m][0] + y * (TU + 1);
      for (int x = 0; x <= TU; x++) { int i = x == TU ? 0 : x; u32 g = s[2 * TU + i] & 255; a[x] = (s[i] & 0xffffff) | (m == 2 ? 0xff000000u : g << 24); e[x] = s[TU + i] & 0xffffff; if (m == 2) RT.hi[y * (TU + 1) + x] = g; } } y0 += VH[m]; }
  for (int m = 0; m < 3; m++) for (int l = 1; l < 3; l++) { half(RT.alb[m][l - 1], TU >> (l - 1), VH[m] >> (l - 1), RT.alb[m][l]); half(RT.emi[m][l - 1], TU >> (l - 1), VH[m] >> (l - 1), RT.emi[m][l]); }
  for (int i = 0; i < 64; i++) { int t = 0; for (int y = 0; y < VH[2]; y++) for (int x = i * 3; x < i * 3 + 3; x++) if (RT.hi[y * (TU + 1) + x] > 90) t = 1; RT.tall[i] = t; }
  for (int m = 0; m < 3; m++) for (int y = 0; y < 48; y++) { const u32 *s = (const u32 *)(src + (y0 + y) * stride) + m * 128; for (int x = 0; x < 128; x++) RT.light[(m * 48 + y) * 128 + x] = s[x]; }
}
static inline f32 atan01(f32 y, f32 x) { /* 0–1 圈 */
  f32 a = fabsf(x), b = fabsf(y), mx = a > b ? a : b, mn = a > b ? b : a, t = mn / (mx + 1e-9f), s = t * t, r = ((-.0464964749f * s + .15931422f) * s - .327622764f) * s * t + t; if (b > a) r = 1.57079637f - r; if (x < 0) r = 3.14159274f - r; if (y < 0) r = 6.28318531f - r; r *= .159154943f; return r >= 1 ? 0 : r;
}
static u32 lightAt(int m, f32 a, f32 v) { /* 光照图双线性，a 为圈数，v 为 0–1 */
  f32 x = a * 128, y = clampf(v * 48 - .5f, 0, 46.99f); int i = (int)x, j = (int)y; f32 fx = x - i, fy = y - j; i &= 127; int i2 = (i + 1) & 127; const u32 *p = RT.light + (m * 48 + j) * 128, *q = p + 128; u32 o = 0;
  for (int c = 0; c < 24; c += 8) { f32 k = ((p[i] >> c & 255) * (1 - fx) + (p[i2] >> c & 255) * fx) * (1 - fy) + ((q[i] >> c & 255) * (1 - fx) + (q[i2] >> c & 255) * fx) * fy; o |= (u32)(k + .5f) << c; } return o;
}
static inline void rec(Rec *r, int m, f32 x, f32 y, f32 v, f32 fade) { f32 a = atan01(y, x), w = clampf((v - RP.v0[m]) / (RP.v1[m] - RP.v0[m]), 0, .9999f); r->a = (unsigned short)(a * FULL); r->v = (unsigned short)(w * 65535); r->light = lightAt(m, a, w) | (u32)(fade * 255) << 24; r->kind = m; r->n = 0; }
#define TOWER .02f /* 外壁按平的画。原来让塔楼凸出来，斜着看会拉成一缕一缕的碎片；真的塔楼只在显卡那一套（js/planet.js）里有 */
/* 位置表：第 i 个像素从 idx[i] 开始，有几条由 n 决定；idx=0 表示空 */
EXPORT(rgeo) int rgeo(u32 *idx, Rec *R0, int S, int cap) {
  int k = 1; const f32 *o = RP.o;
  for (int j = 0; j < S; j++) for (int i = 0; i < S; i++) { idx[j * S + i] = 0; if (k > cap - 4) continue;
    f32 sx = (i + .5f - RP.half) * RP.k, sy = (RP.half - j - .5f) * RP.k, d[3]; for (int c = 0; c < 3; c++) d[c] = RP.f[c] + RP.r[c] * sx + RP.u[c] * sy; { f32 n = 1 / sqrtf(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); for (int c = 0; c < 3; c++) d[c] *= n; }
    int c = 0; Rec *q = R0 + k; f32 A = d[0] * d[0] + d[1] * d[1], B = o[0] * d[0] + o[1] * d[1], C0 = o[0] * o[0] + o[1] * o[1]; const int front = d[2] < 0; f32 zp = front ? 0 : -DP, tp = (zp - o[2]) / d[2], X = o[0] + d[0] * tp, Y = o[1] + d[1] * tp, r = sqrtf(X * X + Y * Y), px = tp * RP.k * 1.5f; int facing = 0, solid = 0;
    f32 Rt = RO + TOWER, Dt = B * B - A * (C0 - Rt * Rt), D1 = B * B - A * (C0 - RO * RO);
    if (r > RI - .35f && r < RO + .5f) facing = 1;
    if (facing) { rec(q + c, 0, X, Y, r, front ? 1 : .35f); c++; solid = r > RI + .12f + px && r < RO - .1f - px; }
    if (!solid && r > RI + .1f && Dt > 0) { /* 外壁：从塔顶高度的圆柱面走到筒身 */
      f32 t0 = (-B - sqrtf(Dt)) / A, t1 = D1 > 0 ? (-B - sqrtf(D1)) / A : -B / A, za = o[2] + d[2] * t0, zb = o[2] + d[2] * t1;
      if (r > RO - .3f && !((za > .7f && zb > .7f) || (za < -DP - .7f && zb < -DP - .7f))) { Rec *w = q + c; f32 xa = o[0] + d[0] * t0, ya = o[1] + d[1] * t0, xb = o[0] + d[0] * t1, yb = o[1] + d[1] * t1, rb = sqrtf(xb * xb + yb * yb), lim = front ? .02f : -DP; 
        if (front ? za > .5f : za < -DP - .5f) { f32 zc = front ? .5f : -DP - .5f, t = (zc - za) / (zb - za + (zb == za) * 1e-6f); xa += (xb - xa) * t; ya += (yb - ya) * t; za = zc; } (void)lim;
        rec(w, 2, xb, yb, zb, 1); f32 a0 = atan01(ya, xa), ra = sqrtf(xa * xa + ya * ya); w->a1 = w->a; w->v1 = w->v; w->a = (unsigned short)(a0 * FULL); w->v = (unsigned short)(clampf((za - RP.v0[2]) / (RP.v1[2] - RP.v0[2]), 0, .9999f) * 65535); w->h0 = (u8)(clampf((ra - RO) / TOWER, 0, 1) * 255); w->h1 = (u8)(clampf((rb - RO) / TOWER, 0, 1) * 255); if (D1 <= 0 || zb > .3f || zb < -DP - .3f) w->h1 = w->h1 ? w->h1 : 1; c++; } }
    if (!solid && r < RI + .3f) { f32 Di = B * B - A * (C0 - RI * RI); if (Di > 0) { f32 t = (-B + sqrtf(Di)) / A, z = o[2] + d[2] * t; if (z < .4f && z > -DP - .5f) { rec(q + c, 1, o[0] + d[0] * t, o[1] + d[1] * t, z, 1); c++; } } }
    if (c) { idx[j * S + i] = k; for (int e = 0; e < c; e++) q[e].n = c - 1 - e; k += c; }
  }
  return k;
}
static inline V rtap(const u32 *t, u32 a, f32 v, int h, int l) { /* 角度（49152 一圈）、0–1 的纵向位置、哪一级 → 0–1 的四个数 */
  const int w = TU >> l; h >>= l; v = v * h - .5f; if (v < 0) v = 0; u32 u = (a % 2048) * w; int x = u >> 11, fx = (u & 2047) >> 3, y = (int)v, fy = (int)((v - y) * 256); if (y > h - 2) { y = h - 2; fy = 255; } return MUL(wasm_f32x4_convert_u32x4(wasm_u32x4_extend_low_u16x8(tapu(t + y * (w + 1) + x, w + 1, fx, fy))), K_(1 / 255.f));
}
EXPORT(rdraw) void rdraw(const u32 *idx, const Rec *R0, u32 *out, int S, u32 spin) {
  const f32 fine = 46 * RP.k / .0185f; const int lv = fine < 1.5f ? 0 : fine < 3 ? 1 : 2;
  for (int i = 0; i < S * S; i++) { u32 k = idx[i]; if (!k) { out[i] = 0; continue; } const Rec *q = R0 + k; V acc = K_(0); f32 T = 1; int more = 1;
    for (; more; q++) { more = q->n; int m = q->kind, h = VH[m]; u32 a = q->a; f32 v = q->v * (1 / 65535.f), al = 1;
      if (m == 2) { /* 沿视线找塔：高度图比视线高就算碰到 */
        int da = (int)q->a1 - (int)q->a; if (da > FULL / 2) da -= FULL; else if (da < -FULL / 2) da += FULL; f32 v2 = q->v1 * (1 / 65535.f); int hit = q->h1 == 0, tall = 0, b0 = (int)(q->a + FULL + spin), b1 = b0 + da; if (b0 > b1) { int s = b0; b0 = b1; b1 = s; }
        for (int s = b0 >> 5; s <= b1 >> 5 && !tall; s++) tall = RT.tall[s & 63]; a = q->a1; f32 v1 = v; v = v2;
        if (tall || q->h1) { const int N = 20; for (int s = 0; s <= N; s++) { f32 t = (f32)s / N, vv = v1 + (v2 - v1) * t, hh = q->h0 + (q->h1 - q->h0) * t; u32 aa = (u32)(q->a + (int)(da * t) + FULL + spin) % 2048; int y = (int)(vv * h); if (y > h - 1) y = h - 1; if (RT.hi[y * (TU + 1) + (aa * TU >> 11)] >= hh + 3) { hit = 1; a = q->a + (int)(da * t) + FULL; v = vv; break; } } }
        if (!hit) continue; a += spin; } else a += spin;
      V c = rtap(RT.alb[m][lv], a, v, h, lv), e = rtap(RT.emi[m][lv], a, v, h, lv); if (m != 2) al = L4(c, 3); if (al < .004f) continue; f32 fade = (q->light >> 24) * (1 / 255.f);
      V l = MUL(wasm_f32x4_convert_u32x4(wasm_u32x4_make(q->light & 255, q->light >> 8 & 255, q->light >> 16 & 255, 0)), K_(2.f / 255)); c = MUL(MUL(c, l), K_(fade)); e = MUL(e, K_(1.5f * fade)); /* 都是开过方的值 */
      acc = ADD(acc, MUL(ADD(MUL(c, c), MUL(e, e)), K_(T * al))); T *= 1 - al; if (T < .02f) break; }
    f32 cov = 1 - T; if (cov < .004f) { out[i] = 0; continue; } acc = show(wasm_f32x4_sqrt(MIN(K_(1), MUL(acc, K_(1 / cov))))); f32 r = L4(acc, 0), g = L4(acc, 1), b = L4(acc, 2), mm = r > g ? r : g; if (b > mm) mm = b; f32 w = clampf(mm / .30f, .35f, 1); w = (.4067f + w * (.8423f - w * .249f)) * 1.16f; f32 lu = (.3f * r + .59f * g + .11f * b) * -.10f; mm *= w * 1.1f; if (mm > .8f) { f32 u = (mm - .8f) / .45f, u2 = u * u, th = u * (27 + u2) / (27 + 9 * u2); if (th > 1) th = 1; w *= ((.8f + .2f * th) * .7f + .3f * (mm < 1 ? mm : 1)) / mm; }
    V c = MUL(ADD(MUL(acc, K_(1.10f)), K_(lu)), K_(w * 255)); c = ADD(MAX(K_(0), c), K_(.5f)); c = wasm_f32x4_replace_lane(c, 3, cov * 255 + .5f); c = wasm_i32x4_trunc_sat_f32x4(c); c = wasm_i16x8_narrow_i32x4(c, c); out[i] = wasm_u32x4_extract_lane(wasm_u8x16_narrow_i16x8(c, c), 0);
  }
}
/* 光晕：缩小 8 倍的亮部，来回平均三遍 */
EXPORT(halo) void halo(const u32 *in, int S, u32 *out, f32 *tmp, int n) { /* n = S/8 */
  int st = S / n; for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) { f32 s[3] = {0, 0, 0}; for (int j = 1; j < st; j += 2) for (int i = 1; i < st; i += 2) { u32 p = in[(y * st + j) * S + x * st + i]; f32 a = (p >> 24) * (1 / 65025.f), r = (p & 255) * a, g = (p >> 8 & 255) * a, b = (p >> 16 & 255) * a, m = r > b ? r : b, k = m > .62f ? (m - .62f) * 2.6f : 0; s[0] += r * k; s[1] += g * k; s[2] += b * k; } f32 w = 4.f / (st * st); tmp[(y * n + x) * 3] = s[0] * w; tmp[(y * n + x) * 3 + 1] = s[1] * w; tmp[(y * n + x) * 3 + 2] = s[2] * w; }
  static f32 L[3 * 512]; const int rad[3] = {2, 4, 9}; for (int p = 0; p < 6; p++) { int ver = p & 1, r = n * rad[p >> 1] / 160 + 1; for (int k = 0; k < n; k++) { f32 *b = tmp + (ver ? k * 3 : k * n * 3); int sp = ver ? n * 3 : 3; for (int c = 0; c < 3; c++) { f32 a = 0; for (int i = 0; i < n; i++) L[i] = b[i * sp + c]; for (int i = 0; i < r && i < n; i++) a += L[i]; for (int i = 0; i < n; i++) { if (i + r < n) a += L[i + r]; if (i - r - 1 >= 0) a -= L[i - r - 1]; b[i * sp + c] = a / (2 * r + 1); } } } }
  for (int i = 0; i < n * n; i++) { f32 r = tmp[i * 3] * 1.5f, g = tmp[i * 3 + 1] * 1.5f, b = tmp[i * 3 + 2] * 1.5f, m = r > g ? r : g; if (b > m) m = b; if (m > 1) { r /= m; g /= m; b /= m; m = 1; } if (m < .002f) { out[i] = 0; continue; } f32 k = 255 / m; out[i] = (u32)(r * k) | (u32)(g * k) << 8 | (u32)(b * k) << 16 | (u32)(m * 255 + .5f) << 24; }
}

/* 把光晕直接合进大图：页面那边就只用贴一张。光是加上去的，所以透明处存成“颜色 + 很低的不透明度” */
EXPORT(blend) void blend(u32 *o, int S, const u32 *h, int n) { /* S 是 8 的倍数，n = S/8 */
  static V H[256 * 256], row[257]; const V one = K_(1), k1 = K_(1 / 255.f), k2 = K_(255), hf = K_(.5f);
  for (int i = 0; i < n * n; i++) { u32 p = h[i]; f32 a = (p >> 24) * (1 / 65025.f); H[i] = wasm_f32x4_make((p & 255) * a, (p >> 8 & 255) * a, (p >> 16 & 255) * a, 0); }
  for (int y = 0; y < S; y++, o += S) {
    f32 fy = (y + .5f) * .125f - .5f; if (fy < 0) fy = 0; int y0 = (int)fy; if (y0 > n - 2) y0 = n - 2; fy -= y0; if (fy > 1) fy = 1; const V *a = H + y0 * n, *b = a + n, vy = K_(fy); for (int c = 0; c < n; c++) row[c] = ADD(a[c], MUL(SUB(b[c], a[c]), vy));
    for (int c = -1; c < n; c++) { const V L = row[c < 0 ? 0 : c], d = MUL(SUB(row[c + 1 < n ? c + 1 : n - 1], L), K_(.125f)); if (!wasm_v128_any_true(wasm_f32x4_gt(ADD(L, row[c + 1 < n ? c + 1 : n - 1]), K_(.006f)))) continue;
      V g = ADD(L, MUL(d, hf)); int e = 4 + 8 * c, z = e + 8; if (z > S) z = S; for (; e < z; e++, g = ADD(g, d)) { if (e < 0) continue; const u32 p = o[e], A = p >> 24; V s;
        if (A == 255) s = MIN(k2, ADD(ADD(wasm_f32x4_convert_u32x4(wasm_u32x4_extend_low_u16x8(wasm_u16x8_load8x8(o + e))), MUL(g, k2)), hf));
        else { s = A ? ADD(MUL(MUL(wasm_f32x4_convert_u32x4(wasm_u32x4_extend_low_u16x8(wasm_u16x8_load8x8(o + e))), k1), K_(A * (1 / 255.f))), g) : g; f32 m = L4(s, 0), m1 = L4(s, 1), m2 = L4(s, 2), al = A * (1 / 255.f); if (m1 > m) m = m1; if (m2 > m) m = m2; if (m > al) al = m; if (al > 1) al = 1; if (al < .004f) continue; s = wasm_f32x4_replace_lane(ADD(MIN(k2, MUL(s, K_(255 / al))), hf), 3, al * 255 + .5f); }
        V i = wasm_i32x4_trunc_sat_f32x4(s); i = wasm_i16x8_narrow_i32x4(i, i); i = wasm_u8x16_narrow_i16x8(i, i); o[e] = A == 255 ? (wasm_u32x4_extract_lane(i, 0) | 0xff000000u) : wasm_u32x4_extract_lane(i, 0); } } }
}
