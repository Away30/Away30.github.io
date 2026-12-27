# 把着色器（shader.js）、镜头和光照（scenes.js）、飞船（ship*.js）拼成 js/planet.js：python3 scripts/voyage/gl/build.py
import re,json,os
G=os.path.dirname(os.path.abspath(__file__))+'/'; ROOT=G+'../../../'; s=open(G+'shader.js').read(); t=open(G+'scenes.js').read()
def r(a,b,n=1):
    global s; assert s.count(a)==n,(s.count(a),a[:80]); s=s.replace(a,b)
# --- 着色器：循环里一律不用自动求导，免得 Windows 上编译慢或编译不过
r("float ns(vec3 p){return texture(tN,p/16.).r*2.-1.;}","float ns(vec3 p){return textureLod(tN,p/16.,0.).r*2.-1.;}")
r("vec4 ng(vec3 p){vec4 v=texture(tN,p/16.);","vec4 ng(vec3 p){vec4 v=textureLod(tN,p/16.,0.);")
r("return 1.-.92*texture(tR,vec2(r,.5)).r;}","return 1.-.92*textureLod(tR,vec2(r,.5),0.).r;}")
r("uRelief,uFlow,uCloud,uSeed;uniform vec4 uRing;","uRelief,uFlow,uCloud,uSeed,uLod;uniform vec4 uRing;")
r("float bias=-.35;","float bias=-.35+uLod;"); r("float bias=-.45;","float bias=-.45+uLod;")
r("float gl=max(lod-.5,0.);","float gl=max(lod-.5,0.)+uLod;")
# --- 大份岩石贴面：底色、法线 + 灯、高度 + 色调分三个文件
r("precision highp float;uniform sampler2D a,b;uniform vec4 ra,rb,rc,rd;","precision highp float;uniform sampler2D a,b;uniform vec4 ra,rb,rc,rd,re;")
r("rb.z>0.?texture(b,at(rb,pf,w,vec2(textureSize(b,0)))).r:0.);","rb.z>0.?texture(b,at(rb,pf,w,vec2(textureSize(b,0)))).r:re.x>0.?texture(b,at(ra,pf,w,vec2(textureSize(b,0)))).b:0.);")
r(",h=texture(b,at(rc,pf,w,zb)).r;",",h=texture(b,at(rc,pf,w,zb)).r;if(re.x>0.){vec3 q=texture(a,at(ra,pf,w,vec2(textureSize(a,0)))).rgb;na=(q.r*255.-128.)/127.;nb=(q.g*255.-128.)/127.;}")
r("['ra', 'rb', 'rc', 'rd'].forEach(function (k) { if (q.u[k]) { gl.uniform4fv(q.u[k], rects[k] || [0, 0, 0, 1]); } });","['ra', 'rb', 'rc', 'rd', 're'].forEach(function (k) { if (q.u[k]) { gl.uniform4fv(q.u[k], rects[k] || [0, 0, 0, 1]); } });")
# --- 编译放到后台：没编好之前先显示静态图
r("var q = { p: p, u: {}, ok: null };","var q = { p: p, u: {}, ok: null, done: function () { return q.ok !== null || !para || !!gl.getProgramParameter(p, para.COMPLETION_STATUS_KHR); } };")
r("aniso = gl.getExtension('EXT_texture_filter_anisotropic');","aniso = gl.getExtension('EXT_texture_filter_anisotropic'), para = gl.getExtension('KHR_parallel_shader_compile');")
# --- 贴图分条上传，一帧一条，不卡页面
i=s.index("    function flat(im, grey) {"); j=s.index("    function bake(kind")
s=s[:i]+"""    function flat(im, grey, mips) { // 分条上传，条与条之间让出主线程，大图也不会卡一下
      var t = gl.createTexture(), w = im.width, h = im.height, step = Math.max(64, Math.floor(1.6e6 / w)), y = 0; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, grey ? gl.R8 : gl.RGBA8, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); ['WRAP_S', 'WRAP_T'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE); }); if (mips && aniso) { gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
      function next() {
        if (dead) { return t; } var n = Math.min(step, h - y); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, n, grey ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, im); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); y += n;
        if (y < h) { return rest().then(next); } if (mips) { gl.generateMipmap(gl.TEXTURE_2D); } im.close(); return t;
      }
      return Promise.resolve(next());
    }
"""+s[j:]
i=s.index("    // cfg：{ kind:"); j=s.index("    function drop(id)")
s=s[:i]+"""    /* 取一颗星的贴面。lv：0 = 每面 512，1 = 1024，2 = 2048。先到的先用，更大的到了再换上 */
    function load(id, lv) {
      if (id === 'ring') { return loadRing(lv); }
      var k = SKY[id], gas = k.kind === 'GAS', s = stars[id] || (stars[id] = { id: id, tex: {}, N: 0, wait: {}, at: 0 }), N = 512 << lv; if (dead || s.N >= N || s.wait[N]) { return s.wait[N] || Promise.resolve(s); }
      var key = k.kind + (k.defs || []).join(); s.q = progs[key] || (progs[key] = program('#version 300 es\\n#define ' + k.kind + '\\n' + (k.defs || []).map(function (d) { return '#define ' + d + '\\n'; }).join('') + GLOBE_FS));
      var P = N + N / 32, h = N / 2, p2 = h + h / 32, x = lv ? '' : '-s', url = function (f) { return DIR + id + f; }, once = function (name, f) { return !s.tex[name] && f ? grab(url(f)) : null; };
      s.wait[N] = Promise.all([grab(url(lv > 1 ? '-2.avif' : gas ? '-1' + x + '.webp' : '-c' + x + '.webp')), gas ? null : grab(url(lv > 1 ? '-2n.avif' : '-g' + x + '.webp')), gas || lv < 2 ? null : grab(url('-2h.webp')), once('flow', gas || k.cloud ? '-f.webp' : ''), once('cloud', k.cloud ? '-k.webp' : ''), once('hoop', k.hoop ? '-h.webp' : '')]).then(function (im) {
        if (stars[id] !== s || dead) { im.forEach(function (m) { if (m) { m.close(); } }); return s; } var T = {}, A, B, H;
        return flat(im[0]).then(function (t) { A = t; return im[1] ? flat(im[1], lv < 2) : null; }).then(function (t) { B = t; return im[2] ? flat(im[2], true) : null; }).then(function (t) {
          H = t; T.C = cubeTex(N); bake('COLOR', N, T.C, A, B, { ra: [0, 0, N, 3], rb: B && !H ? [0, 2 * P, N, 3] : [0, 0, 0, 1], re: [H ? 1 : 0, 0, 0, 0] }, N); return rest();
        }).then(function () {
          if (B) { var q = N / 2; T.G = cubeTex(N); if (H) { bake('GEO', N, T.G, B, H, { ra: [0, 0, N, 3], rb: [0, 0, h, 3], rc: [0, 0, h, 3], re: [1, 0, 0, 0] }, N); } else { bake('GEO', N, T.G, null, B, { ra: [0, 0, N, 3], rb: [0, 4 * P, h, 6], rc: [0, 4 * P + p2, h, 6] }, N); } T.U = cubeTex(q, gl.R8); bake('HUE', q, T.U, null, H || B, { rd: H ? [0, 2 * p2, h, 3] : [0, 4 * P + 2 * p2, h, 6] }, N); gl.deleteTexture(B); if (H) { gl.deleteTexture(H); } } gl.deleteTexture(A); return rest();
        }).then(function () {
          gl.activeTexture(gl.TEXTURE0); [[3, 'flow'], [4, 'cloud']].forEach(function (k) { var m = im[k[0]], t; if (!m) { return; } var n = m.width, y; t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); for (y = 0; y < 6; y += 1) { gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y * n); gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + y, 0, k[1] === 'flow' ? gl.RGBA8 : gl.R8, n, n, 0, k[1] === 'flow' ? gl.RGBA : gl.RED, gl.UNSIGNED_BYTE, m); } gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); m.close(); s.tex[k[1]] = t; });
          if (k.ra && !s.tex.ra) { var ra = new Uint8Array(k.ra.map(function (v) { return Math.round(v * 255); })), t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ra.length, 1, 0, gl.RED, gl.UNSIGNED_BYTE, ra); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); s.tex.ra = t; }
          return im[5] ? flat(im[5], false, true).then(function (t) { s.tex.hoop = t; }) : null;
        }).then(function () {
          if (s.N > N || stars[id] !== s) { Object.keys(T).forEach(function (k) { gl.deleteTexture(T[k]); }); return s; } // 更大的那份已经先到了
          ['C', 'G', 'U'].forEach(function (k) { if (T[k]) { if (s.tex[k]) { gl.deleteTexture(s.tex[k]); } s.tex[k] = T[k]; } }); s.soft = s.N ? Math.log2(N / s.N) : 0; s.N = N; return s;
        });
      }).catch(function (e) { s.fail = e; return s; });
      return s.wait[N];
    }
"""+s[j:]
# --- 画一颗
# 歌的星球（SONG）：灯光颜色、云的颜色按配方；TIDE 是海面
r("uniform float uHoop;uniform sampler2D tH;'","uniform float uHoop;uniform sampler2D tH;\\n#ifdef SONG\\nuniform vec3 uGl[7],uTint;uniform float uNight;\\n#endif\\n'")
r("'vec3 hue(float k){vec3 a,b;float t=k*6.99;',","'vec3 hue(float k){vec3 a,b;float t=k*6.99;',\n    '#ifdef SONG\\n k=clamp(k,0.,.999)*6.;int gi=int(k);return mix(uGl[gi],uGl[gi+1],fract(k));\\n#else',")
r("return mix(c5,c6,(k-.85)/.15);}'","return mix(c5,c6,(k-.85)/.15);\\n#endif\\n}'")
r("  if(hub>.01){vec3 g4","\\n#ifdef SONG\\nhub*=step(.01,uNight);\\n#endif\\n  if(hub>.01){vec3 g4")
r("  float em=cm.a*cm.a*uEmi;if(em>.004)","  float em=cm.a*cm.a*uEmi;\\n#ifdef SONG\\nem*=1.-uNight*day;\\n#endif\\n if(em>.004)")
r("vec3 cc=vec3(.80,.86,.92)*(","vec3 cc=\\n#ifdef SONG\\nuTint*.92\\n#else\\nvec3(.80,.86,.92)\\n#endif\\n*(")
r("    '#ifdef SEA',\n    '  float sea=","    '#ifdef TIDE',\n    '  {float sea=1.-smoothstep(.0003,.0012,hh-uH.x-.0005);vec3 hv=normalize(uSun-rd);vec4 w1=ng(d*300.+vec3(uT*.22,0,uT*.1)),w2=ng(d*1100.-vec3(0,uT*.42,0));float v1=smoothstep(.9,.3,foot*300.),v2=smoothstep(.9,.3,foot*1100.);vec3 wv=w1.yzw*.035*v1+w2.yzw*.05*v2;float sp=pow(max(dot(normalize(p+wv*uM),hv),0.),70.),fre=pow(1.-max(-dot(rd,p),0.),4.);col+=sea*(sp*.55+fre*.05*max(mu,0.))*uSunC*sunset*smoothstep(-.02,.1,mu);al*=1.+sea*(w2.x*.16*v2);}',\n    '#endif',\n    '#ifdef SEA',\n    '  float sea=")
r("nb=normalize(nb-dn*soft*uRelief);","\\n#ifdef TIDE\\n{float wet=1.-smoothstep(.0003,.0012,hh-uH.x-.0005);dn*=1.-wet;dv*=1.-.8*wet;}\\n#endif\\nnb=normalize(nb-dn*soft*uRelief);")
# 底片多记一张高度
r("uniform sampler2D tR,tL;out vec4 o;'","uniform sampler2D tR,tL;layout(location=0) out vec4 o;layout(location=1) out vec4 oh;'")
r("o=vec4(clamp(v,0.,a),a);}'\n  ].join","o=vec4(clamp(v,0.,a),a);oh=vec4(cov>0.?clamp((hh-uH.x)/max(uH.y-uH.x,1e-5),0.,1.):0.);}'\n  ].join")
r("var EDGE_FS = '#version 300 es\\nprecision highp float;uniform sampler2D t;out vec4 o;","var EDGE_FS = '#version 300 es\\nprecision highp float;uniform sampler2D t,tz;layout(location=0) out vec4 o;layout(location=1) out vec4 oh;")
r("vec2 z=1./vec2(textureSize(t,0)),u=gl_FragCoord.xy*z;vec4 M=texture(t,u),N=","oh=texelFetch(tz,ivec2(gl_FragCoord.xy),0);vec2 z=1./vec2(textureSize(t,0)),u=gl_FragCoord.xy*z;vec4 M=texture(t,u),N=")
i=s.index("    /* u：镜头和光的参数"); j=s.index("    // ---------------- 巨环\n    var hoop")
s=s[:i]+"""    function ready(id) { // 贴面到了、着色器也编好了
      if (dead) { return false; } if (id === 'ring') { return !!(hoop && hoop.ready); }
      var s = stars[id]; if (!s || !s.N || !s.q.done()) { return false; } if (!s.q.check()) { fall(); return false; } return true;
    }
    function fall() { dead = true; if (api.onlost) { api.onlost(); } }
"""+open(G+'plate.js').read()+open(G+'grow.js').read()+"\n"+s[j:]
r("  // 抗锯齿：低空时",open(G+'growfs.js').read()+"  // 抗锯齿：低空时")
r("  // 抗锯齿：低空时",open(G+'platefs.js').read()+"  // 抗锯齿：低空时")
r("function loadRing(cfg) { // cfg：{ c: 环面贴图, b: 方块, most: 每段最多画多少块 }","function loadRing(lv) {")
r("Promise.all([grab(cfg.c), window.fetch(cfg.b).then(function (r) { if (!r.ok) { throw new Error(cfg.b); }","Promise.all([grab(DIR + 'ring-2.webp'), get(DIR + 'ring-b.bin').then(function (r) {")
r("q.n = Math.min(Math.floor(v[1].byteLength / 10), cfg.most || 9e9);","q.n = Math.floor(v[1].byteLength / 10); q.most = [1800, 3600, 6400][lv];")
r("return rest().then(function () { if (q.prog.check() && q.blur.check() && q.mix.check()) { q.ready = true; } else { dead = true; if (api.onlost) { api.onlost(); } } });","var look = function () { if (dead || hoop !== q) { return null; } if (![q.prog, q.blur, q.mix].every(function (p) { return p.done(); })) { return new Promise(function (ok) { window.setTimeout(ok, 40); }).then(look); } if (q.prog.check() && q.blur.check() && q.mix.check()) { q.ready = true; } else { fall(); } return null; }; return rest().then(look);")
i=s.index("    // cam：{ e: 镜头位置"); j=s.index("    var api = { ring: loadRing"); s=s[:i]+open(G+'platering.js').read()+s[j:]
r("uniform float uK,uSpin,uPart;","uniform float uK,uSpin,uPart;uniform int uFrom;"); r("vH=fract(float(gl_InstanceID/24)*.61803","vH=fract(float(gl_InstanceID/24+uFrom)*.61803")
i=s.index("    var api = { ring: loadRing"); j=s.index("return ",s.index("\n",i))
print(s[i:j][:900])
s=s[:i]+"""    function keep(ids) { // 只留用得着的，其余的显存还回去
      Object.keys(stars).forEach(function (id) { if (ids.indexOf(id) < 0) { drop(id); lose(id); } });
      if (hoop && ids.indexOf('ring') < 0) { var q = hoop; hoop = null; Object.keys(q.tex).forEach(function (k) { gl.deleteTexture(q.tex[k]); }); if (q.vao) { gl.deleteVertexArray(q.vao); gl.deleteBuffer(q.buf); } if (bufs) { Object.keys(bufs).forEach(function (k) { strike(bufs[k]); }); bufs = null; } lose('ring'); }
    }
    var api = { gl: gl, canvas: cv, load: load, ready: ready, keep: keep, globe: globe, ring: ring, enrol: enrol, develop: develop, ringDevelop: ringDevelop, late: function (v) { meter.late = v; }, fit: size, meter: meter, sets: sets, stars: stars, name: (function () { var x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : ''; }()), ok: function () { return !dead; }, finish: function () { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }, error: '', onlost: null };
    """+s[j:]
r("var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);","var b = q.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);")
r("if (dead || !api) {","if (dead || !api) {",0) if False else None
# --- 镜头和光照
sk=t[t.index("var J0=null;var SKY={")+len("var J0=null;var SKY={"):t.index("function params(id,o)")]; sk=sk[:sk.index("\n};")]
J=json.load(open(ROOT+'img/voyage/globe.json')); num=lambda v:json.dumps(v,separators=(',',':')).replace('0.','.')
sk=re.sub(r"ringN:\[Math[^\]]*\]","ringN: unit([Math.cos(.16) * Math.cos(-1.02), Math.cos(.16) * Math.sin(-1.02), Math.sin(.16)])",sk)
D={'mars':"['SAND']",'earth':"['SEA', 'CLOUDS']",'moon':"['WAVE', 'PITS']",'uranus':"['CYAN', 'PULSE']",'pluto':"['PITS']"}
for k,v in D.items(): sk=re.sub(r"(\n %s:\{)"%k,r"\1defs:%s,"%v,sk)
for k in('mars','saturn'):
    ra=J[k]['ra']; sk=re.sub(r"(\n %s:\{)"%k,lambda m:m.group(1)+"ring:%s,ra:%s,"%(num([ra[0],ra[1],0,0]),num(ra[2:])),sk)
sk=re.sub(r"([,{\[]) *",r"\1 ",re.sub(r"([a-zA-Z0-9]+):",r"\1: ",sk)).replace('[ ','[').replace('{ ','{ ').replace("\n ","\n    ")
view=r"""
  // ---------------------------------------------------------------- 每颗星的光、大气和降落点
  /*
   * ax 自转轴，h 起伏的最低最高处，sun / sc / si 太阳的方向、颜色、亮度，fill / fc 背光面的冷光，amb 环境光，atm 大气厚度，beta / haze 大气的颜色，
   * land：读文章时降到低空的镜头。site = 从星球上哪里开始飞 [纬度, 经度, 往哪飞]，alt 离地多高（半径的倍数），hy 地平线在屏幕多高（手机竖屏再高 .12，不然会被正文卡片挡住），f 焦距，roll 地平线倾斜。
   */
  var DIR = '/img/voyage/', RAD = Math.PI / 180;
  function unit(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
  function dot(u, v) { return u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function blend(a, b, t) { return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }
  function times(v, k) { return [v[0] * k, v[1] * k, v[2] * k]; }
  function sum(a, x, b, y) { return [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y]; }
  function tilt(t, r) { return [Math.cos(t) * Math.sin(r), -Math.sin(t), Math.cos(t) * Math.cos(r)]; }
  function turnAbout(k, a, v) { var c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c); return [v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d, v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d, v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d]; }
  // 朝向用四元数插值：从停靠到低空，星球只转最短的那一段
  function quat(m) {
    var t = m[0] + m[4] + m[8], s; if (t > 0) { s = Math.sqrt(t + 1) * 2; return [(m[5] - m[7]) / s, (m[6] - m[2]) / s, (m[1] - m[3]) / s, s / 4]; }
    if (m[0] > m[4] && m[0] > m[8]) { s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; return [s / 4, (m[3] + m[1]) / s, (m[6] + m[2]) / s, (m[5] - m[7]) / s]; }
    if (m[4] > m[8]) { s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; return [(m[3] + m[1]) / s, s / 4, (m[7] + m[5]) / s, (m[6] - m[2]) / s]; }
    s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; return [(m[6] + m[2]) / s, (m[7] + m[5]) / s, s / 4, (m[1] - m[3]) / s];
  }
  function unquat(q) { var x = q[0], y = q[1], z = q[2], w = q[3]; return [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]; }
  function slerp(a, b, t, was) { // was：上一帧走的是哪一边，中途不换边
    var c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = was.side || (c < 0 ? -1 : 1), o = Math.acos(Math.max(-1, Math.min(1, c * s))), n = Math.sin(o), u = n < 1e-4 ? 1 - t : Math.sin((1 - t) * o) / n, v = n < 1e-4 ? t : Math.sin(t * o) / n; was.side = s; return a.map(function (x, i) { return x * u + b[i] * v * s; });
  }
  var SKY = {@@SKY@@
  };
  SKY.saturn.hoop = { a: [Math.cos(-.40), 0, -Math.sin(-.40)], b: [Math.sin(-.40) * Math.sin(.25), Math.cos(.25), Math.cos(-.40) * Math.sin(.25)], w: 41.2 }; ['mars', 'saturn'].forEach(function (k) { SKY[k].ringN = SKY[k].ax; });
  function view(id, o) { // 镜头和光 → 着色器的参数
    var q = SKY[id], C = o.C, L = o.land || 0, g = q.land, P, T, back = function (v) { return turnAbout(q.ax, -(o.spin || 0) * RAD, v); }, m = [].concat(back(C[0]), back(C[1]), back(C[2])), see = function (v) { return [dot(v, C[0]), dot(v, C[1]), dot(v, C[2])]; }, mem = q.mem || (q.mem = {});
    if (L) {
      P = unit([g.at[0], g.at[1], Math.sqrt(1 - g.at[0] * g.at[0] - g.at[1] * g.at[1])]); T = cross(P, unit(cross([0, 1, 0], P)));
      var N = cross(T, P), a = g.site[0] * RAD, b = g.site[1] * RAD, c = g.site[2] * RAD, f = (o.fly || 0) * RAD, s0 = [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)], east = unit(cross([0, 0, 1], s0)), h0 = sum(cross(s0, east), Math.cos(c), east, Math.sin(c)), s1 = sum(s0, Math.cos(f), h0, Math.sin(f)), h1 = sum(h0, Math.cos(f), s0, -Math.sin(f)), c1 = cross(h1, s1), m1 = [], i, k;
      for (i = 0; i < 3; i += 1) { for (k = 0; k < 3; k += 1) { m1[i * 3 + k] = s1[k] * P[i] + h1[k] * T[i] + c1[k] * N[i]; } }
      m = L >= 1 ? m1 : unquat(slerp(quat(m), quat(m1), L < .8 ? L * L * (3 - 2 * L / .8) / .64 : 1, mem));
    } else { mem.side = 0; }
    var here = function (v) { return [0, 1, 2].map(function (i) { return m[i * 3] * v[0] + m[i * 3 + 1] * v[1] + m[i * 3 + 2] * v[2]; }); }, tall = mix(1, g ? g.tall || .6 : 1, L); // 低空时把起伏压低一点，悬崖不会拉花
    var u = { uM: m, uSun: unit(see(unit(q.sun))), uSunC: times(q.sc, q.si), uFill: unit(see(unit(q.fill))), uFillC: q.fc, uAmb: q.amb, uBeta: q.beta, uHaze: q.haze, uAtm: q.atm, uT: o.t || 0, uRelief: q.relief, uFlow: q.flow || 0, uSeed: 3.1, uEmi: q.emi || 3, uFar: o.far ? 1 : 0, uLand: L, uCloud: q.cloud || 0, uH: [(q.h || [0, 0])[0] * tall, (q.h || [0, 0])[1] * tall], uRing: q.ring || [0, 0, 0, 0], uRingN: q.ringN ? here(q.ringN) : [0, 0, 1], uDusk: q.dusk || [1, .5, .28], uHoop: 0, uHoopX: [0, 0, 0], uHoopY: [0, 0, 0] };
    if (q.hoop && L) { var tw = (o.spin || 0) * RAD, z = 10 / q.hoop.w; u.uHoopX = times(here(turnAbout(q.ax, tw, q.hoop.a)), z); u.uHoopY = times(here(turnAbout(q.ax, tw, q.hoop.b)), z); u.uHoop = Math.min(1, L * 3); }
    if (!L) { u.uO = 1; u.uEye = [0, 0, 4]; u.uA = [1 / o.R, 0, 0]; u.uB = [0, 1 / o.R, 0]; u.uC = [0, 0, -1]; u.uP = [o.cx, o.cy]; u.uPx = 1 / o.R; return u; }
    /* 停靠时相当于在 60 倍半径外用长焦看；降落 = 距离和焦距一起按对数往下走，同一个镜头从头连到尾。
       镜头朝哪由地平线定：地平线（一开始是星球的上沿）在画面上的位置从停靠时的位置平稳移到低空时的位置，星球不会跑出画面 */
    var far = 60, d = Math.exp(mix(Math.log(far - 1), Math.log(g.alt), L)) + 1, F = Math.exp(mix(Math.log(o.R * Math.sqrt(far * far - 1)), Math.log(g.f * o.H), L)), dir = unit(blend([0, 0, 1], P, L)), t = unit(sum([0, 1, 0], 1, dir, -dir[1]));
    var th = Math.asin(1 / d) - Math.atan(mix(o.R, (.5 - (o.W < o.H * .8 ? g.hy - .12 : g.hy)) * o.H, L) / F), fw = sum(t, Math.sin(th), dir, -Math.cos(th)), up = turnAbout(fw, (g.roll || 0) * RAD * L, sum(t, Math.cos(th), dir, Math.sin(th)));
    u.uO = 0; u.uEye = times(dir, d); u.uA = times(cross(fw, up), 1 / F); u.uB = times(up, 1 / F); u.uC = fw; u.uP = [mix(o.cx, o.W / 2, L), mix(o.cy, o.H / 2, L)]; u.uPx = 1 / F; return u;
  }
  // 巨环的镜头：透视，离环心 46，和 ring.py 一致。turn：绕行时怎么转
  var RINGCAM = { c: [.601815, 0, .798636], rt: [-.774913, -.241922, .583939], up: [.193207, -.970296, -.145592] };
  var RINGSUN = (function () { var q = RINGCAM, S = [[.35, -.75, -.55], [-.75, .35, -.5], [.85, -.1, -.35], [-.2, .9, -.3]].map(function (s) { return unit([0, 1, 2].map(function (i) { return -(q.rt[i] * s[0] + q.up[i] * s[1] + q.c[i] * s[2]); })); }), c = [[1, .42, .14, 1.6], [1, .45, .16, .9], [.08, .50, .62, 1.3], [.07, .36, .46, .6]].map(function (c) { return times(c, c[3] / Math.PI * 1.6); }); return { L: [].concat.apply([], S), c: [].concat.apply([], c) }; }());
  function ringView(o) {
    var q = RINGCAM, e = o.lift * RAD, z = o.a * RAD, turn = function (v) { return turnAbout(q.up, z, turnAbout(q.rt, e, v)); }, C = turn(sum(q.c, 46, q.rt, -.9));
    return { e: [C[0], C[1], C[2] - 1.6], r: turn(q.rt), u: turn(q.up), f: turn(times(q.c, -1)), k: 2 * 46 / 36.5, spin: o.spin * RAD, t: o.t, L: RINGSUN.L, Lc: RINGSUN.c, core: [0, 1, 2].map(function (i) { return (i === 2 ? -4.51 : 0) + q.rt[i] * 1.5 - q.up[i] * 2.5; }) };
  }
""".replace('@@SKY@@',sk)
r("\n  function create(opt) {",view+"\n  function create(opt) {")
# --- 飞船
r("\n  // ---------------------------------------------------------------- 每颗星的光","\n"+open(G+"shippart.js").read()+"\n  // ---------------------------------------------------------------- 每颗星的光")
r("    function keep(ids) {",open(G+"shipcode.js").read()+"    function keep(ids) {")
r("function target(n, samples, depth) {","function target(n, samples, m, low) {")
r("var f = { n: n, f: gl.createFramebuffer() }, r;","m = m || n; var hi = half && !low ? gl.RGBA16F : gl.RGBA8, f = { n: n, m: m, f: gl.createFramebuffer() }, r;")
s=s.replace("half ? gl.RGBA16F : gl.RGBA8, n, n)","hi, n, m)").replace("gl.DEPTH_COMPONENT24, n, n)","gl.DEPTH_COMPONENT24, n, m)")
r("if (id === 'ring') { return loadRing(lv); }","if (id === 'ring') { return loadRing(lv); } if (id === 'ship') { return loadShip(lv); }")
r("if (id === 'ring') { return !!(hoop && hoop.ready); }","if (id === 'ring') { return !!(hoop && hoop.ready); } if (id === 'ship') { return !!(boat && boat.ready); }")
r("globe: globe, ring: ring,","globe: globe, ring: ring, ship: drawShip,")
i=s.index("/*"); s="""/*
 * 用显卡画星球和巨环。由 js/voyage.js 按需加载；没有显卡加速时 create() 返回 null，由 voyage.js 退回后台线程那一套（js/globe.js）。
 *
 * 星球：每个像素射一条光线，和带起伏的球面求交，再算阳光、影子、大气。停靠、飞行、文章页是同一颗星球、同一个镜头，
 *   只是远近不同，所以放多近都是按屏幕的像素重新画的，不是放大图片。
 *   - 气体行星：云沿着风的方向一直在流（两份错开的位移来回淡化），风暴在转，夜面有闪电；
 *   - 岩石和城市：高低起伏有自己的影子，灯在明灭，沿着街道有光点在跑；
 *   - 近看时再叠一层现算的细节，贴面的格子不会露出来。
 * 巨环：真的立体模型，一段 15 度里几千个方块，重复 24 段。
 * 贴面在 img/voyage/，由 scripts/voyage/gl/ 和 scripts/voyage/live/ 生成。
 */
"""+s[s.index("(function (window) {"):]
s=re.sub(r"(?m)^    // cfg.*\n","",s)
# 歌的星球：参数从配方来；sink：低空时镜头往上抬，地平线往下沉多少（占屏幕高的比例）；hx：星球在画面里靠左多少
r("uDusk: q.dusk || [1, .5, .28],","uDusk: q.dusk || [1, .5, .28], uNight: q.night || 0, uTint: q.tint || [.8, .86, .92],")
r("uSun: unit(see(unit(q.sun))),","uSun: unit(g && g.sun && L ? blend(see(unit(q.sun)), g.sun, L) : see(unit(q.sun))),")
r("u.uP = [mix(o.cx, o.W / 2, L), mix(o.cy, o.H / 2, L)]; u.uPx","u.uP = [mix(o.cx, o.W * (o.W < o.H * .8 ? .5 : g.hx || .5), L), mix(o.cy, o.H / 2, L) - (o.sink || 0) * o.H * L]; u.uPx")
r("if (id === 'ring') { return loadRing(lv); }","if (id === 'ring') { return loadRing(lv); } if (SKY[id] && SKY[id].song) { return grow(id, lv); }")
open(ROOT+'js/planet.js','w').write(s)
