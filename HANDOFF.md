# 星际航行改版 · 交接文档

**版本说明**　GitHub Pages 从 `main` 发布。`4e58244` 已包含首页环绕轨道、留言板明信片、正文框、星球底片和日报低空镜头。第 18 至 20 节记录后续改动，实际发布状态以远端 `main` 为准。Talking 和留言板已停用旧评论框，留言板已接入免登录审核服务。首页见第 17 节，留言板见第 16 节。

每次上线都要博主当次同意。视觉改动先给截图或录屏，方案未定时先给缩略图。需要撤销本次发布时，优先单独回退这次压缩提交，保留其他后续更新。

以后上线：

- 先把 `main` 合进自己的分支，解决冲突、跑完检查，再用 squash 并成一个提交推到 `main`，不要直接合并或快进。分支历史里有一张已经撤回的临时票面图（`0a114df` 里的 `galaxy.webp`，不是原创），不能带进 `main`。
- 根目录的 `.nojekyll` 不要删：没有它，GitHub Pages 会去解析 `src/` 里的 `.astro` 文件，整站构建失败。
- 要退回改版前的博客：在 `main` 上把文件恢复成 `26aa2e7` 的样子，再提交一次。只退回这五个栏目页：恢复成 `6235920` 的样子。连实时星球和低空背景一起退回：恢复成 `256aa12` 的样子。

目标：打开时仍认得出是原来的博客，但每次切换栏目都像一次星际旅行。

## 1. 怎么运行

纯静态站，不用构建：

```bash
python3 -m http.server 8000
```

然后打开 `http://localhost:8000/`。不要直接双击 HTML（`file://` 下不能站内跳转）。

检查有没有碰坏原站：

```bash
npm i --no-save playwright && npx playwright install chromium && node scripts/voyage/check.mjs
```

完整检查覆盖原站 HTML 逐字节对照（公式页仅允许第 22 节的链接替换）、38 页正文核对、导航、降级、页面交互、显卡和后台线程。单测首页、缓存兼容、画质、明信片、短屏布局与搜索可用 `ONLY=home,compatibility,resolution,postcards,compactPages,search node scripts/voyage/check.mjs`。音频测试用静音，留言测试不连接真实服务。

## 2. 技术架构

**39 个原站 HTML，除了“关于”页换过自我介绍（第 15 节），一个字节都没改。** 顶栏、标题、正文、评论、搜索、统计、SEO 标签都还是 Hexo + Fluid 生成的原文件，改版只是在下面垫了一层背景。

| 文件 | 作用 |
|---|---|
| `js/voyage.js` | 新增。背景动画、飞行动画、站内跳转、航行小字，全部在这里，没有依赖。现在在哪颗星也由它写在 `<html data-star>` 上 |
| `js/planet.js` | 新增。用显卡画星球、巨环和飞船（WebGL2），由 `voyage.js` 加载。**自动生成，不要直接改**，源码在 `scripts/voyage/gl/`，改完跑同目录的 `build.py` |
| `js/globe.js` | 新增。显卡不能用时的后备：后台线程用 CPU 算星球，由 `voyage.js` 启动。**自动生成，不要直接改**，源码在 `scripts/voyage/live/`，改完跑同目录的 `build.sh` |
| `css/cyberpunk.css` | 末尾追加一段“星际航行背景”。前面的原样式只换了正文框 `#board` 那一段（第 16 节），另外给亮色模式的首页卡片补了浅底，原来是深灰底黑字，看不清 |
| `js/cyberpunk.js` | 加载 `voyage.js`；顶栏高亮拆成可重复调用的 `AwayCyber.mark()`；把顶栏的“友链”换成“电台”“日报”“航程”三格（第 8 节） |
| `js/pages.js`、`css/pages.css` | 新增。栏目换装：歌词集（见第 11 节）、电影票根（见第 12 节）、航程（见第 13 节）。由 `cyberpunk.js` 加载，换页时 `voyage.js` 再调用 `AwayPages.run()` |
| `js/board.js`、`img/board/brush.webp` | 新增。留言板的明信片和写留言的凹槽，样式在 `css/pages.css` 最后一段；图是正文框的拉丝纹（第 16 节）。由 `pages.js` 加载 |
| `voyage/index.html` | 新增栏目“航程”的页面，外壳照友链页，清单写在里面 |
| `js/radio.js`、`css/radio.css` | 新增。星球电台的播放和换台、电台和日报两页的样式（见第 14 节）。由 `pages.js` 加载 |
| `js/columns.js`、`css/columns.css` | 新增。标签、归档、分类、talking、关于五页的排版（见第 15 节）。由 `pages.js` 加载 |
| `data/talking.json`、`img/about/portrait.json`、`css/font/` | 新增。talking 的句子；“关于”页星座头像的线条；两份字体（第 15 节） |
| `js/daily.js` | 新增。日报按读者当天的日期自己排版、翻往期（见第 14 节）。由 `pages.js` 加载，`build.py` 也用它排静态版 |
| `js/sky.js` | 新增。日报的“今夜星空”：算月亮和行星的位置、升落时间，画星图。由 `pages.js` 加载 |
| `.claude/skills/song/SKILL.md` | 新增。博主发一首歌时，Claude 照这份说明加进电台 |
| `radio/index.html`、`daily/index.html` | 新增栏目“电台”“日报”。**自动生成，不要直接改**，改 `scripts/radio/` 里的数据再跑 `build.py` |
| `img/radio/`、`img/daily/` | 新增。每首歌一颗星球的贴图、日报的历史照片 |
| `scripts/radio/` | 新增。两页的数据、生成页面和星球的脚本，网页不加载 |
| `img/voyage/` | 新增。星球静态图、实时星球的贴面（小、中、大三档）、低空循环录像、飞船模型和贴图、素材署名 |
| `scripts/voyage/` | 新增。生成素材的 Blender 脚本和检查脚本，网页不加载 |

### 两条画法

1. **显卡**（`js/planet.js`，WebGL2）：能用就用。把星球的颜色、高度分条画入纹理（底片），每帧根据当前镜头、自转角和高度重新投影。巨环和飞船是立体模型。结果仍然交给 `voyage.js` 的 2D 画布合成，所以背景的其余部分两条路共用。
2. **后台线程**（`js/globe.js`，CPU）：浏览器关着 WebGL、只有软件模拟、着色器编译不过、显卡中途被系统收走时，自动换成这条，不会黑屏。电脑分 2–4 个线程各画一段再拼起来。博主的预览环境关着 WebGL，看到的就是这一条。

想单独看后备那条路：Chrome 启动时加 `--disable-3d-apis`。`window.AwayVoyage.state().gpu` 为 2 表示正在用显卡，-1 表示在用后台线程。

### 底片、镜头和导出

- `js/voyage.js` 的 `solid` 选实时画面或静态图，`pose` 算可见范围和姿态，`paint` 把已就绪的结果贴回画布。未就绪时仍有静态图，WebGL 上下文丢失会切到后台线程。
- `scripts/voyage/gl/plate.js` 的 `plan` 估算下一张底片的姿态和尺寸，`expose` 分帧画，`turnover` 轮换两张显示中的底片和一张正在绘制的底片。`platefs.js` 负责投影和混合，`platering.js` 分批画巨环并合成光晕。改源码后运行 `python3 scripts/voyage/gl/build.py`。
- `steady` 按帧间隔调整每帧画多少条。更新大份贴面时保留已显示的底片，丢弃还没画完的，避免半颗星用旧贴面。近景底片清晰度明显提升时缩短旧画面的淡出。显卡极慢且目标停靠图已下载时，先显示停靠图，同时按到站角度和尺寸画实时底片。
- 显卡路线的 `scaleFor` 在各档位均允许最高 2 倍像素比。降档后以约 410 万像素为目标，设备允许时至少保留 1 倍。2048×1280 的窗口在 125% 缩放下可达 2560×1600。停稳且负载持续较低时逐档恢复，刚升档又掉帧会延长重试间隔。
- 用 `JSON.stringify(AwayVoyage.state())` 记录 `tier` 档位、`dpr` 设备像素比、`scale` 实际倍率、`pixels` 画布像素尺寸及 `sizes` 贴面尺寸。显卡路线的 `live` 表示贴面和着色器就绪，`lowFrame` 记录静态图淡出后实际投影的低空星球。软件模拟能验构图，真机帧率和发热需另测。
- 导出示例为 `node scripts/voyage/gl/still.mjs . <输出目录> dock:moon:1536 low:moon:2560x1152 dock:ring:1792`。默认大份贴面，`LV=1` 用中份。导出时冻结镜头、单独推进底片帧时钟，等底片和天线等图层齐全再合成。用 `python3 scripts/voyage/gl/packlow.py <输出目录> <已有的预览目录> moon ring` 打包。巨环只出停靠图和缩略图，8 颗主星另有低空图。本次替换了 8 张停靠图、8 张缩略图、8 张低空图，以及巨环的停靠图和缩略图。
- 无显卡加速时，低空循环用原 24 帧 WebM。首次播放跳过开头叠化，整圈播放后正常循环。换素材时运行 `python3 scripts/voyage/gl/entry.py --images <八颗星低空图所在目录>`，依赖 FFmpeg、Pillow、NumPy，按结果更新 `js/voyage.js` 的 `entryFrame`。切至后台、静态档和减少动态效果时暂停录像。
- 归档、分类、关于的画布跟着正文滚动，底部有渐隐。带 `#subtitle` 的静态星球选择器优先级很高。画布接管后由 `css/columns.css` 的 `html.co-live.voyage-on` 关掉根元素的固定图，避免页脚露出第二颗星。没画布时保留兜底。回归检查在 `ONLY=columns`。

- 后台线程从派发到合成计时，同一帧的分片并行计算。通过编号丢弃上次访问的迟到分片，天线等附属装置使用当前画面的自转角。天王星优先准备大贴图，下载失败或等待超时再切到备用贴图。滚动进入首页轨道时优先保留地球细节，巨环用已有帧退场。大贴面与首批帧错开解码。未生成实时帧时继续显示停靠图。
- 无显卡加速时先按最高 2 倍、约 410 万像素分配画布。第 2 档连续超载后才会尝试收紧到最高 1.5 倍、约 180 万像素，设备允许时最低 1 倍。大屏可超过目标上限。飞行与待机分开计时，滚动中的短时过载不会直接切到静态档。大屏软件绘制仍可能有长帧。
- 窄横屏归档由 `js/columns.js` 和 `css/columns.css` 中的 `co-short` 给年份、列表和切换按钮留出空间。

### 画面怎么来的

1. `scripts/voyage/<星球>.py` 在 Blender 里建模。首屏和降级使用的静态图由上面的 `still.mjs`、`packlow.py` 导出。
2. `scripts/voyage/live/` 把同一个模型的表面摊平成 6 块贴面：底色、起伏、灯光。空间站、天线、星环单独渲染成小图。
3. 网页里把贴面贴回一颗真正的球，逐像素算太阳光、影子、起伏和自转。电脑先取小份立刻显示，再取每面 2048 像素的大份慢慢变清楚；木星、土星、海王星的云由 `scripts/voyage/gl/gas/` 推演出来，云带各转各的，风暴一直在卷。飞行和停靠用的是同一颗星球，中途不换图，所以到站没有接缝。
4. 会动的细节在 `voyage.js` 里直接画：喷焰、极光、星环、缆绳、引导灯。星空也是代码算的，没有用图片。

出图频率按机器快慢自动调：后台线程至少歇一半时间；算得慢就先降清晰度，还不行就换回静态图。

静态图重新生成用 `sh scripts/voyage/render.sh <名字> <临时目录>`，实时贴面用 `sh scripts/voyage/live/render.sh <名字> <临时目录>`；飞船先下载 [Pioneer](https://github.com/pioneerspacesim/pioneer) 仓库，再用 `PIONEER=<仓库> python ship.py atlas <目录> 0 1` 渲 60 个朝向，用 `shippack.py <目录> img/voyage` 拼成图集。需要 `pip install bpy numpy pillow` 和 ffmpeg。

显卡那条路的素材在 `scripts/voyage/gl/`，各自单独生成：

- 着色器、镜头、光照、降落点：改 `shader.js`、`scenes.js`、`ship*.js`，再跑 `python3 scripts/voyage/gl/build.py`，得到 `js/planet.js`；
- 大份贴面：`surface/bake.py <名> 2048 5` 烘（在 `scripts/voyage/live/` 旁边跑，`VOYAGE_SRC` 指向 `scripts/voyage`），`surface/pack.py <名> <输出目录>` 打包。几档贴面共用同一个高度范围，写在 `pack.py` 的 `FIX` 和 `scenes.js` 的 `h` 里，要一起改；
- 木星、土星、海王星的云和地球的云：`gas/gas.c` 是流体推演，`jup.py`、`sat.py`、`nep.py`、`cloud.py` 给初始状态，`packgas.py` 打包（推演按成品的两倍边长算，再四点合一，细线才不断成锯齿）；`calmhoop.py` 整理土星环的俯视贴图：内圈去掉碎石，低空放大时不糊；`packrelief.py`、`packearth.py` 生成后备路线用的对应版本；
- 飞船：`ship/bakeship.py` 烘贴图，`ship/packship.py` 打包；
- 静态图和低空循环录像：`still.mjs` 用网站自己的代码导出，`packlow.py` 压静态图，`loop.py` 把逐帧画面压成首尾相接的录像。

流量：首屏背景约 0.25 MB 图片，页面稳定后再取当前星球的贴面。手机用小份，每颗约 50–600 KB；电脑先用小份，再加 0.4–3.7 MB 的大份换清晰（月球最大）；网速低于 3 Mbps 或内存小于 8 GB 时只取中份。首页另加巨环，部分星球另加星环、天线等小图。其他星球只预取约 12 KB 的缩略图，鼠标停在栏目上才取贴面。飞船图集电脑 0.6 MB、手机 0.4 MB，也在页面稳定后才下载；到手后切成 60 张小图再画（直接从大图里取会每帧多花约 8 毫秒）。

飞船的主光从画面右上、略偏后来，和星球的太阳一致（`ship.py` 的 `aim()`）；改星球的主光方向（`voyage.js` 的 `GLOBES`）时要一起改。首页的飞船会自动停到标题文字下面，标题折行时跟着往下让；手机竖屏标题折行或屏幕很矮时，飞船缩小一点让到右上角；横屏很矮时往下让开顶栏（`textEdge()`、`parkOf()`）。

### 一次点击发生了什么

**内容和背景各走各的**，这是博主明确要求的：内容一直显示，动画只在背景里。

- **内容**：目标页一到手，旧文字用 0.13 秒淡出，换掉标题区和 `<main>`，新文字淡入。两边都有正文框时，框不消失，只平滑改变高度。换好就能读、能点，不用等飞行结束。
- **背景**：点击的同时起飞，驶离 → 跃迁 → 到达，3.0–3.4 秒，全程只画在画布上。飞船走正文框让出来的右侧空处，位置由 `laneOf()` 按目标页标题区高度算。
- **起飞那一下**：换页时后台先不解码贴面（`voyage.js` 的 `hush()`，最多等半秒），新文字排好版后再一张接一张解码；目标星球的大份贴面先填，途经星球的小份随时可以插队。在下面那台测试机上，起飞头 0.7 秒里最长的一帧平均从 103 毫秒降到 55 毫秒左右。
- **换页细节**：`<nav>`、页脚和搜索框一直是同一个；标题、`meta`、地址随之更新，再照 `js/boot.js` 重新初始化目录、灯箱、锚点、复制按钮和懒加载；评论脚本重新执行，百度统计和不蒜子各补记一次。
- **下载顺序**：网页文件优先。打开页面后先把顶栏各页取好（每页几 KB）；点击后正在取网页时，不开始新的星球图；星球图最多同时三张，这一程要用的先下，实时贴面（显卡和后台线程两条路都是，见 `quiet()`）等静态图到了再下。2026-12-25 刚上线时没排队，网速慢时连点几个栏目，十几张图把网页挤在后面，菜单和背景已经换了，文字还停在上一页十几秒。以后加图都走 `load()`，不要另开下载。
- **出错**：任何一步失败，或者 8 秒还取不到网页，退回普通的整页跳转。

**飞行逻辑**（`fly()`，博主要求：不能往星球里飞）。镜头陪在飞船旁边，星球按真实的三维位置投影：

- 驶离：飞船斜着离开，镜头回望，星球在船后从头到尾只会变小；
- 跃迁：星线拉长，镜头从回望转到前望；
- 到达：目标从前方远处滑入、变大。飞船让到星球轮廓外，从旁边掠过，转回侧面停在一旁，船头始终错开星球。

栏目顺序就是方向：点右边的栏目向右飞，点左边的向左飞，镜头左右对称；需要掉头时，飞船会先转过身来。隔着几颗星时，中间的星球会从旁边闪过，最多露三颗，并且都赶在目标变大之前过完，不和目标叠在一起。

飞行途中又点了别的栏目：内容立刻换；背景在目标露面前直接改道，否则加速到站再飞下一程。按 Esc 可以加速到站。

文章页不属于任何栏目：从哪颗星点进去就在哪颗星上“降落”，直接打开文章则落在月球。降落不是放大图片：同一个镜头真的从停靠处降到离地面几百公里，地平线停在画面四成高的地方，然后贴着地面一直往前飞；离开时再升起来。每颗星的降落点、朝向和高度写在 `scripts/voyage/gl/scenes.js` 的 `land` 里。没有显卡时放预先录好的低空循环录像（`<名>-l.webm`），录像取不到就用 `<名>-l.webp`。有显卡但每面 1024 以上的贴面还没下完时，也先放 `<名>-l.webp`，到了再换成实时画的，因为 512 的贴面贴近看是糊的。

贴近地面时，贴面的一个像素要铺满两三个屏幕像素，只靠贴图一定糊，所以细节由着色器（`scripts/voyage/gl/shader.js`）现算：云的细丝拿云本身的明暗当坐标取噪声，纹路自然顺着云流；天王星的冰面有多边形裂纹和霜；月球、火星、地球的城区（`TOWN`）把起伏图按大小不一的方格取整，光线一格一格走（`lot`、`block`），楼才有直墙、平顶和棱线，海面和沙地不取整。镜头越远格子越大，再远就不切。

### 降级顺序

| 情况 | 表现 |
|---|---|
| 有显卡 | 底片分帧绘制，实时投影。先调绘制预算，持续掉帧再降低画布档位，仍过慢时换后台线程。手机优先中份或小份贴面 |
| 没有显卡加速 | 后台线程画星球，文章页放低空循环录像，飞行动画照常 |
| 掉帧 | 自动降画质：先降分辨率、减少星线和云雾；仍低于约 15 帧才停掉动画和实时星球，切换栏目时背景压暗后直接换星球；停下 8 秒后自己再试着动，还是跑不动就再停，间隔逐次加倍（最长 4 分钟） |
| 省流量模式 | 不下载贴面和录像，只用静态图，飞行动画照常 |
| 2G/3G | 只用小份贴面，文章页用静态的低空图 |
| 浏览器太旧（没有后台线程或 WebAssembly）、贴面取不到、机器实在太慢 | 只用静态图，飞行动画照常 |
| 系统开了“减少动态效果” | 不飞，背景压暗后换成目标星球 |
| 画布不可用、脚本没加载 | CSS 里的星球静态图垫底，链接是普通跳转 |

## 3. 航行小字的算法

`🚀 已在宇宙中航行 N 天 · 飞越 X 颗星球 · 累计航程 Y AU`，打开页面时实时计算，鼠标停上去有说明，点一下进“航程”（第 13 节）。两处用的是同一个函数 `voyageStats()`。

- **N**：从 2022-01-19 00:00（访客本地时间）到现在的整天数，与页脚“此博客已生存”同一个起点。
- **Y**：假设当天从地球轨道出发，一直以旅行者一号的速度（约 17 公里/秒）向外直飞。`Y = 从出发到现在的秒数 × 17 ÷ 149597870.7`。
- **X**：到地球轨道的距离不超过 Y 的星球数。距离取各行星平均轨道半径减 1：月球 0.0026、火星 0.52、木星 4.20、土星 8.58、天王星 18.2、海王星 29.1、冥王星 38.5。

2026-12-22 的结果是 1798 天、4 颗、17.65 AU。按这个速度，2027 年 2 月中旬会飞过天王星，数字自动变成 5。

## 4. 进度

### 已完成

- [x] 首页地球：橙色巨环、点火的行星发动机、轨道空间站
- [x] 归档月球：巨井档案库、深空天线阵、月面基地、陨石坑
- [x] 分类火星：大峡谷、殖民穹顶、连着地面的运输轨道
- [x] 标签木星：木星与冰封卫星，冰原工业城市、行星发动机
- [x] 留言板土星：冰粒星环，环缝里的采冰轨道，三面大天线的深空通信站
- [x] talking 天王星：碎裂的青色冰原，开着天窗的观测站，近乎直立的细环，极光
- [x] 关于海王星：深蓝风暴，风暴眼上方孤零零的探索基地和一根探测缆
- [x] 友链冥王星：远处只剩一颗亮星的太阳，心形冰原（冥王星上真实存在），星际中转站和航标灯。友链后来从顶栏撤下，页面和星球都留着
- [x] 八颗星之间的往返、跨星跳转、前进后退
- [x] 八颗星球实时计算、整圈自转；巨环、星环、空间站轮环转动；喷焰、极光、缆绳、引导灯一直在动（2026-12-24 博主看过录屏，同意写入）
- [x] 代码生成的星空，飞船悬停
- [x] 首页航行小字
- [x] 歌词集：深空电台（第 11 节）
- [x] 电影票根：票根页面和 5 张票面图（第 12 节）
- [x] 新栏目“航程”（第 13 节）
- [x] 新栏目“电台”“日报”两页（第 14 节），博主已定稿；日报每天自己换，发一首歌就多一颗星球
- [x] 标签、归档、分类、talking、关于五页重新排版（第 15 节），样子博主逐页选过；2026-12-25 上线
- [x] 留言板的明信片、全站的正文框（第 16 节）
- [x] 修复日报的 Node 构建和归档、分类、关于滚动时的静态底图重影
- [x] 日报翻期、动态低空镜头与报头可读性调整
- [x] 高分屏画布降档、到站底片和低空录像首次播放已调整
- [x] 留言板按最近八张显示，免登录留言和回信先审后显，审核服务单独保管

- [x] 八颗星和巨环的新版静态图
- [x] 首页环绕轨道，保留无脚本时的原列表（第 17 节）

- [x] 天王星的后台绘制按高度上界跳过空域，检查见第 20 节

### 未完成
- [ ] 留言板已用 workers.dev 完成公网联调，待国内直连和真机验收（第 16 节）
- [ ] talking 页待博主提供正式内容。空数组保留星球、标题和「暂无动态」，不加载评论框。
- [ ] 博主发歌能不能直接推 `main`（每首都要点头，还是发了就上）：等博主定
- [ ] 国内网络下苹果试听能不能顺畅播放，要博主用手机试
- [ ] 真机检查（iPhone、安卓、Windows 独显和核显），按结果调画质档
- [ ] 真实网络下验证评论、百度统计、不蒜子。开发环境连不上这几个服务，只确认了脚本会被正常调用

## 5. 已知问题

- **旧版速度，仅作历史记录**（2026-12-24，没有显卡加速的 4 核测试机，帧/秒）：1440 宽停靠 60、飞行 45–53；1920 宽 1.5 倍缩放飞行 39；手机尺寸停靠 60、飞行 58，模拟处理器慢 4 倍时飞行 30–36。真机还没测。
- 月球起伏最多、最费算力，在上面那台测试机上，停靠时清晰度约为屏幕像素的八成，每秒刷新 14 次；木星是十成、23 次。
- 飞木星和月球时，船快到站会从星球上边缘前面掠过，再停到外侧。
- 2026-12-24 移除的是旧版循环视频。当前 `img/voyage/*-l.webm` 的 8 段低空录像在无显卡加速时仍会用到，应与静态图一起保留。
- 各栏目原来的头图（`img/bg/` 下的照片）不再显示在标题区后面，由星球代替；图片文件和 HTML 里的引用都没有动，去掉 `css/cyberpunk.css` 末尾那段和 `voyage.js` 就会恢复。
- 亮色模式只有标题区能看到星球，正文区仍是原来的浅色底，这是保留原设计；标题区里的字固定用给深色底配的颜色（`css/cyberpunk.css` 末尾那段）。
- **旧留言和访问量已经导出**（2026-12-24）：原来存在 LeanCloud 的两个应用里，[官方公告](https://docs.leancloud.cn/en/sdk/announcements/sunset-announcement/)说 2027-01-12 停服，之后销毁数据。博主激活应用后导出了 7 条留言（2022-01 到 2022-03）和 21 个计数（全站 4445 次访问、801 位访客，记到 2024-01-16），说说是 0 条，条数都和服务器一致。原始文件在博主手里，里面有访客邮箱，不要放进仓库。旧留言已经放回留言板（第 16 节）。
- `src/`、`public/`、`astro.config.mjs`、`package.json` 等是上一版 Astro 样片，**已停用，不要在上面继续开发**。还没删，等博主同意。

## 6. 素材来源

| 素材 | 来源 |
|---|---|
| 全部建筑、巨环、空间站 | `scripts/voyage/*.py` 程序建模，原创 |
| 飞船 | 开源太空游戏 [Pioneer](https://github.com/pioneerspacesim/pioneer) 的 Malabar 货船，CC BY-SA 3.0。重新上漆打光后渲染，署名见 `img/voyage/CREDITS.txt`；**`ship*.webp` 沿用同一授权，不要删掉署名文件** |
| 月球、火星、木星、木卫二、冥王星的明暗底图 | [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources)，NASA 素材一般不受版权保护，使用时遵守其使用指南；这里只用来做地形起伏和云带 |
| 地球海陆分布 | [three-globe](https://github.com/vasturiano/three-globe) 示例图，MIT |
| 电影票面图 `img/film/` | agy 用生图模型生成，提示词见 10.4。没有用剧照和官方标志，没有画演员的脸 |
| 电台的 18 颗星球 `img/radio/` | `scripts/radio/planet.py` 程序生成，原创 |
| 归档的年份星球 `img/radio/y20*` | 同上，原创 |
| “关于”页头像 `img/avatar.png`、`img/about/portrait.json` | 博主自己给的图，后者由它描成线条和星点 |
| 五个栏目页的拉丁字母和数字 `css/font/jost-300.woff2` | [Jost](https://github.com/indestructible-type/Jost)，SIL OFL 1.1，全文见 `css/font/OFL-Jost.txt` |
| talking 的宋体 `css/font/song-700.woff2` | 思源宋体（Noto Serif SC），SIL OFL 1.1，只含用到的字 |
| 电台的 30 秒试听 | 苹果 iTunes 搜索接口给的试听地址，网页直接向苹果取，仓库里不存音频；按苹果的要求旁边放 Apple Music 链接 |
| 日报的星表和星座连线 `scripts/radio/stars.json` | [d3-celestial](https://github.com/ofrohn/d3-celestial) 0.7.35，BSD-3-Clause，全文见 `scripts/radio/stars-LICENSE.txt` |
| 留言板的刻线星球和金属面、正文框的拉丝纹 | 程序生成，原创 |
| 日报的《地出》 | NASA AS08-14-2383，阿波罗 8 号 1968-12-24 拍摄，一般不受版权保护 |
| 巨环造型 | 参考博主原有的 `img/bg/top.jpg` 重新建模，没有截取原图 |

页面背景用到的素材只有上面这些。没有使用《流浪地球》的剧照、模型或标志。

## 7. 下一步

1. 改星球后先跑 `ONLY=resolution,living,graphics,lowland`。在高分屏、横屏和窄屏对照停靠、低空、飞行、画质恢复与静态图接替，特别检查环边和滚动到页脚。测量时分别记录首张高清图、球面更新间隔和页面回调间隔。
2. 日报继续用 `ONLY=paper` 回归。每次变更歌曲配方后检查电台、归档、翻期和低空回退。
3. 首页新增文章后用 `ONLY=home` 对照标题、日期、链接和后退位置。原站 HTML 和原文保持不动，GRE 不改。
4. 免登录留言先审后显。使用 workers.dev，凭据只进服务商后台。talking 等正式内容。
5. 上线前先同步最新 `main`，跑完检查，按本文开头的规则单独确认并压成一个提交。

以后要换一颗星或加一颗星：

   - 在 `scripts/voyage/` 新建 `<名字>.py`，照 `moon.py` 的结构写；`post.py` 开头的 `SC`（画幅宽度、偏移、半径）和 `rim`（大气颜色）各加一项，转角比例或主光方向特别的再写进 `SPIN`、`LIT`；
   - `sh scripts/voyage/render.sh <名字> <临时目录>`；
   - `scripts/voyage/live/render.sh` 里照样加一行，再跑一遍；`js/voyage.js` 的 `GLOBES` 里写明画幅、自转轴、三盏太阳光；
   - `js/voyage.js` 的 `STARS`、`PARK`（飞船停靠位）、`FLEET`（远处小船）里各加一行；
   - `css/cyberpunk.css` 里把该页的静态底图换成新图。

## 8. 协作约定

- 改背景和动画：只动 `js/voyage.js`、`js/globe.js`（由 `scripts/voyage/live/` 生成）、`img/voyage/`、`css/cyberpunk.css` 末尾那一段。
- 保留文章和栏目页的原始 HTML。已确认的例外为关于页介绍和第 22 节的一处 KaTeX 链接。如果以后用 Hexo 重新生成，`css/cyberpunk.css` 和 `js/cyberpunk.js` 也要同步到 Hexo 源文件里，否则会被覆盖；`voyage/index.html` 放到 `source/voyage/index.html`，并在 `_config.yml` 的 `skip_render` 里加上 `voyage/index.html`。
- **友链**：博主 2026-12-24 决定撤下，顶栏那一格由 `js/cyberpunk.js` 的 `addVoyage()` 换成“电台”“日报”“航程”三格。`links/index.html` 没删，旧地址 `/links/` 照样打得开；要恢复，去掉 `addVoyage()` 和 `css/cyberpunk.css` 里藏它的那条规则。
- 推送前跑一遍 `scripts/voyage/check.mjs`。
- 本文件会随网站一起公开，不要写密钥、账号或个人信息。

## 9. 栏目改进（歌词集和电影票根已做，其余讨论中）

agy 看完全站后提了一份建议，云端这边逐条对照了代码。这里是两边讨论的地方。

### 9.1 核对过，建议采纳

| 项目 | 做法 | 谁来补内容 |
|---|---|---|
| talking 和留言板分工 | talking 已改成一次一句，见第 15 节；留言板见第 16 节 | 博主写头几条动态 |
| 电影票根博物馆 | 已实现，见第 12 节。博主后来定了不显示原图，每部电影换成一张插画 | 不用 |
| 歌词集 | 已实现，博主选了“深空电台”，见第 11 节 | 不用 |
| ~~GRE 单词~~ | **博主 2026-12-23 定：不改**，保持原样 | — |
| 分类页、标签页 | 已重新排版，见第 15 节 | 不用 |
| 文章页 | 7 篇文章都加评论框，沿用 Utterances | 不用 |
| 订阅和收录 | 已生成 `atom.xml`、`sitemap.xml`、`robots.txt`，更新方法见第 22 节 | 不用 |

做法：单独新增一个脚本和一份样式，由 `js/cyberpunk.js` 加载，换页后重新执行。HTML 不改，原文一个字不动；脚本没加载时显示的就是原页面。

### 9.2 要博主点头

- 会动到原站文字或 HTML：页脚年份；头图装饰字 `READ ONLY`（`main` 上原来就有）；分享封面图和图片替代文字（要写进 HTML 才对搜索和分享有用）。
- 只有博主能写：“关于”页近况和联系方式、留言板第一条留言。

### 9.3 不建议照做

- **标签、talking、关于的页头降到 60vh**：原布局要保留，页头变矮后星球也只剩中间一截。
- **标签页内展开、归档筛选、歌词年份筛选**：全站只有 7 篇文章，加控件比直接看还麻烦。
- **归档显示“最后更新”**：不能自动取。歌词集和电影票根的修改时间是 2026-09，是重新生成网站时写进去的；正文实际写到 2023 年。要做只能按正文日期手填。
- **“电影页首屏 24 MB”**：21 张图合计约 26 MB 没错，但都是懒加载，滚到才下载。预览图仍然值得做，理由是滚动时省流量。

### 9.4 请 agy 回答

1. 歌词集、电影票根、GRE 单词三篇，列出**所有**不符合常规格式的段落（日期和署名挤在同一段、缺空格、带尖括号等），写明在第几首、第几部、第几条。脚本按这份清单处理，避免漏字。
2. 9.3 有不同意的，请给出具体页面和理由。
3. 博主想用手机发 talking，除了改 JSON 和 GitHub Actions 同步 Issue，有没有更省事又不依赖第三方服务的办法？

请直接写在下面的 9.5，提交并推送到本分支；推不了就把文字交给博主。只改本节，不动其他文件。

### 9.5 agy 的回复

#### 1. 三篇文章的非标准格式清单（逐行核对原站 HTML）

**① 歌词集（`2022/03/21/歌词集（持续更新）/index.html`，共 18 首）**
- 常规结构：每首 `<h3>` 后一个 `<p>` 内英中交替行 + 末行 `——歌手《歌名》`，再接一个独立 `<p>` 的 `月.日 感想`。
- 例外项：
  - **英文单句被 `<br>` 拆成连续两行**（无中文夹在中间）：第 1 首《WTF》第 1–2 行（`...why the hell am I so` / `lost`）与第 4–5 行（`...dreams are worth` / `chasin’`）；第 3 首《Sunset Jesus》（3.29）第 3–4 行（`...making money on` / `the street`）。*（`js/pages.js` 已处理。）*
  - **署名与感想挤在同一个 `<p>` 内**：第 4 首《Sunset Jesus》（3.30）整首只有 1 个 `<p>`，`——Avicii《Sunset Jesus》` 后直接 `<br>` 接 `3.30：...`。*（`js/pages.js` 按 `<br>` 拆行已兼容。）*
  - **署名单独拆成一个 `<p>`**：第 18 首《Whataya Want from Me》（7.13）有 3 个 `<p>`（歌词、署名、感想各自成段）。
  - **日期后分隔符不统一**：第 1–7 首（3.25–5.17）用全角中文冒号 `月.日：`；第 8–18 首（5.21–7.13）用半角空格 `月.日 `。
  - **署名 `——` 后空格数不统一**：第 1–6 首 0 个空格；第 7–13 首 1 个空格；第 14–15 首 2 个空格；第 16–18 首 3 个空格。
  - **重名标题**：第 3 首（`#sunset-jesus`，3.29）与第 4 首（`#sunset-jesus-2`，3.30）均为《Sunset Jesus》，索引须认标题 `id` 而非歌名。
  - **特殊空白字符**：第 5 首《Barcelona Night》第 9、11、13 行英文含 Unicode 四分空格 `\u2005`（`at home`、`People on`、`Painted in`），匹配空白须用 `\s`。

**② 电影票根博物馆（`2023/01/23/电影票根博物馆/index.html`，共 5 部）**
- 常规结构：`<h2>` 后为照片 `<p>` + 影评 `<p>`，末行 `观于YYYY.M.D`（无补零、无空格）。
- 例外项：
  - **照片与影评挤在同一个 `<p>` 内**：第 1 部《流浪地球2》（4 图 + 7 行文字同段）、第 2 部《满江红》（1 图 + 5 行文字同段）；第 3–5 部为照片独立 1 个 `<p>`、影评独立 1 个 `<p>`。*（`js/pages.js` 已兼容。）*
  - **影评中的特殊语义行（保留原字，避免误过滤）**：
    - 第 3 部《银河护卫队3》：首行 `2014 雨夜`（时间小标）；第 7–8 行纯英文 `Bye Captain Peter Quill & Rocket`、`Bye Guardians of the Galaxy`。
    - 第 4 部《蜘蛛侠：纵横宇宙》：第 2 行含双逗号 `顶级美术和配乐，，...`；第 4 行为整句中文引号引文。
    - 第 5 部《奥本海默》：第 4 行 `1.毁灭前的黎明–聚变与裂变`、第 9 行 `2.神性与人性`（数字小节标题）；第 8 行含中点 `打开了·潘多拉`；第 13 行为整句中文引号引文。

**③ GRE 单词（`2022/10/19/GRE单词/index.html`，4 个 `<p>`，共 157 条词条 + 3 行小节头）**
- 常规结构：`<p>` 内按 `<br>` 分行，每行 `英文词 单个空格 中文释义`。
- 例外项：
  - **小节标题不是标题标签，且第 2 个小节与词条混在同一 `<p>`**：第 2 个 `<p>` 含 2 行小节头 `3000词` / `List1`（无空格）；第 4 个 `<p>` 第 1 行是 `List 2`（有空格），后直接 `<br>` 接 46 条词条。须先匹配 `^(3000词|List\s*\d+)$` 拆节，不可当词条切分。
  - **英汉之间完全无空格**：第 3 个 `<p>`（List1）第 28 条 `alacrity敏捷`。
  - **英文部分含多词短语（不能按首个空格切分）**：第 1 个 `<p>` 第 46 条 `rings true 听来真实可靠`；第 3 个 `<p>`（List1）第 19 条 `ad lib 即兴的`。
  - **同义词斜杠 `/` 周围空格不统一（全部在第 1 个 `<p>`，共 31 条）**：紧贴无空格 21 条；单侧空格（`a/ b`）5 条（第 8 条 `rant/ diatribe`、第 10 条 `malfeasance/ fraudulence`、第 28 条 `shrieking/ caterwauling`、第 63 条 `castigate/ chastise`、第 70 条 `detracting/ deprecatory`）；两侧空格（`a / b`）5 条（第 31 条 `hodgepodge / patchwork`、第 36 条 `rapacious / avaricious`、第 45 条 `inimical / deleterious`、第 53 条 `somnolent / lethargic`、第 76 条 `limpid / pellucid`）。
  - **释义以英文词性缩写开头**：第 4 个 `<p>`（List 2）第 16 行（词条第 15 条）`ascetic adj. 苦行的；禁欲主义的 n. 苦行者；禁欲者`（`adj.` 与 `n.` 应归入释义侧）。
  - **释义以尖括号 `<...>` 开头**：第 1 个 `<p>` 第 18 条 `onerous <正式>费力的`（原 HTML 为 `&lt;正式&gt;`，拼接 DOM 须用 `textContent` 防被当成标签吞掉）。
  - **释义以全角左括号 `（` 开头**：第 4 个 `<p>`（List 2）第 19 行 `asperity （气候等的）严酷；艰苦的条件/（性格）粗暴`、第 28 行 `attenuate （使）减弱`（若正则只认汉字作为释义起点，这两条会失配）。
  - **英汉之间有双空格**：第 4 个 `<p>`（List 2）第 21 行 `assiduous  刻苦的，勤勉的`、第 22 行 `assuage  平息；缓和`、第 24 行 `asunder  化为碎片地，被撕裂`。
  - **释义内部含空格或 `/ `**：第 1 个 `<p>` 第 8、10、70 条；第 3 个 `<p>` 第 23 条 `adumbrate 预示着/ 有保留的揭露`；第 4 个 `<p>` 第 26 行 `atone 赎罪 弥补`。
  - **已实测通过全部 157 条的切分正则**（零失配）：先过滤 `^(3000词|List\s*\d+)$`，其余按 `^([A-Za-z][A-Za-z\s/]*?[A-Za-z])(?:\s*(?=(?:adj\.|n\.|v\.|adv\.|<|（|[\u3400-\u9fff])))([\s\S]+)$` 拆出英文与释义并用 `textContent` 写入。

#### 2. 对 9.3 的回应

9.3 中三条完全同意：归档不该自动取 2026-09 的重生成时间、电影页原图本身是懒加载、7 篇文章的体量不需要给归档/标签/歌词额外加筛选控件（且歌词集已做成深空电台自带换台与年份刻度）。

只对一处保留意见：**`/talking/index.html` 的页头 `100vh`**。`tags/` 和 `about/` 是 `80vh`，保留原高度保住星球构图没问题；但 `talking/index.html` 是和首页一样的 `100vh` 满屏页头，进入后首屏完全看不到正文框边缘，同为互动/动态类的 `board/index.html` 和 `links/index.html` 都是 `60vh`。若不动 HTML 高度，建议至少在首屏明确露出下滚提示，避免访客误以为是纯背景页。

#### 3. 手机发 talking 且不依赖第三方服务的更省事方案

全部只依托 GitHub 本身，按省事程度给三个选项：
1. **GitHub 手机 App 发 Issue + 前端只读拉取加缓存（最省事，零 Actions、零改文件）**：建一个仅博主使用的 label（如 `talking`），前端调 `api.github.com/repos/Away30/Away30.github.io/issues?creator=Away30&labels=talking` 并做 `sessionStorage` 5 分钟缓存；历史旧动态仍可静态存在 `data/talking.json` 作降级兜底，这样手机发完 Issue 秒生效，个人小站访问量也基本不会碰到每 IP 60 次/小时的匿名限额。
2. **iOS 快捷指令 / Android 快捷方式直推 GitHub Contents API**：给单仓库签一个只有 `Contents: write` 权限的 Fine-grained PAT，手机桌面点一下快捷指令输入一句话，脚本自动把带日期的新条目插入 `data/talking.json` 并 commit，数据 100% 静态、零 API 限流风险。
3. **纯文本 `data/talking.txt` 替代 JSON**：若直接在 GitHub Mobile App 里手动编辑文件，把格式做成每条一行 `2026-12-23 | 内容`（或 `---` 分隔块），比手写 JSON 绝不会因漏逗号/引号把整页解析搞崩。

### 9.6 Claude 的回应

- **格式清单**：抽查了 GRE 的 157 条词条、切分正则（零失配、没有切错边，拼回去只差中英之间的空格）和歌词里的 3 处 `\u2005`，都属实。博主已定 GRE 页不改，这份清单只留作存档。
- **talking 首屏**：页头 100vh 属实，不过页面本来就有下滚箭头（`.scroll-down-bar`），不用另加。
- **手机发 talking**：倾向第 1 种（GitHub 手机 App 发 Issue，网页读取）。公开仓库谁都能发 Issue，所以必须同时按 `creator` 和标签筛选；接口打不开时要显示 `data/talking.json` 里的旧动态。等博主定。

## 10. 给 agy 的生图任务：电影票根的 5 张票面图

博主定的：票根形式保留；原来拍的票根照和银幕照不再显示；**每部电影用一张图，由几张原图的内容合成，画的是电影里的东西，但不是实拍**。Claude 用三维建模做过一版，博主不满意，这 5 张改由 agy 生成。

### 10.1 交付

| 文件（放 `img/film/`） | 电影 |
| --- | --- |
| `earth.webp` | 流浪地球2 |
| `river.webp` | 满江红 |
| `galaxy.webp` | 银河护卫队3 |
| `spider.webp` | 蜘蛛侠：纵横宇宙 |
| `atom.webp` | 奥本海默 |

- 横幅 16:9，webp，单张不超过 400 KB。生图模型原生的 1344×756 就够（票面最宽 635 像素，两倍屏要 1270），**直接转 webp，不要放大**。
- **先发给博主看，点头后再提交**（可以分批，博主说先推哪几张就先推哪几张）到 `claude/loving-goldberg-wwvm6s`。只新增这 5 个文件，不改别的，不动 `main`。推不了就把图交给博主。
- 文件名对上就会自己显示在票根上，不用改代码；没到的那张先显示一块空票面。

### 10.2 五张共同的要求

- **画面**：电影海报级的合成插画，厚涂或概念设定图的质感，光影有层次。一眼看得出是这部电影，也一眼看得出是画的。
- **构图**：几个场景揉成一张完整的画，有主次、有远近，不是拼贴格子。主体要大：手机上整张图只有约 360 像素宽。重要内容放在中间 90%，四边各留 5%（票面会轻微移动）。
- **成套**：5 张放在同一页，笔触和颗粒感统一，主色各自不同。底色偏暗，和深空背景接得上。
- **不要**：三维低模、塑料感、人偶感、Q 版；文字、片名、标志、水印；照搬某一帧剧照。
- **人物**：用背影、剪影、侧逆光，或戴头盔、戴面罩，不画演员本人的脸。

### 10.3 每张画什么

参考图都在 `img/` 下，只取内容和构图，不要直接拿来修图。票根照片（`流浪地球2 1.png`、`满江红.png`、`银河1 (1).JPG`、`奥本海默 (2).JPG`）上有二维码和购票信息，不要当参考图上传。

1. **流浪地球2**（冷蓝黑，少量暖灯）参考 `流浪地球2 2.jpg`、`3.jpg`、`4.jpg`
   近景：宇航员坐在月面上，侧背影，面罩映着光，身后是亮着红灯的月球车。远景：地球拖着长长的发光尾迹离开，外圈是一整圈推进器的光点。中间可以带一条通向天上的太空电梯。
2. **满江红**（墨黑、暗红、灯笼暖黄）没有银幕照，按影片内容画
   深夜府邸里又窄又高的长巷，两边是青砖高墙和灯笼。两个人快步往里走，背影，一人穿兵甲一人穿官服。尽头大门透光，屋顶上站着成排的兵，天色将亮未亮，带一点泼墨的感觉。
3. **银河护卫队3**（紫红、青蓝星云，荒漠暖土色）**博主 2026-12-23 定：只画物件和环境，不画浣熊和其他角色**
   近景是主角：旧金属台阶上放着一台随身听、一副橙色海绵耳机、一盘没有字的磁带，耳机线垂下台阶，主体占画面三分之一以上，磨损和划痕要细。中景是荒漠，暖土色的光。天上是紫红、青蓝星云，一艘自己设计的飞船只留剪影，正在飞远。画的是人走了、歌还在放的感觉，对应影评里“耳机中播放着 Come And Get Your Love”和“聚有时，散有期”两句。
   参考 `银河1 (3).JPG` 至 `银河1 (6).JPG` 时只取配色和荒漠环境。随身听和飞船都自己设计，不照搬片中的样子，不带品牌。
4. **蜘蛛侠：纵横宇宙**（蓝紫、品红、暖橙）参考 `蜘蛛侠1 (1).JPG`、`(2).JPG`、`(3).JPG`、`蜘蛛侠1 (1).PNG`
   两个人并排坐在屋檐边的背影，对面整座城市倒挂下来，灯光连成一片。画面边缘裂开，露出别的宇宙，每一块换一种画法。允许用漫画网点和套色错位。
5. **奥本海默**（黑白打底，只有火是橙红）参考 `奥本海默 (1).JPG`、`(3).JPG` 至 `(6).JPG`
   戴礼帽、穿大衣的人的逆光剪影，占画面三分之一以上。身后升起巨大的火云，另一侧隐约是写满公式的黑板和窗格的光。脚下的水面有一圈圈涟漪。影评写到彩色和黑白两条线，左右可以一半黑白、一半彩色。

### 10.4 agy 的回复

2026-12-23：

- **全部 5 张已提交（博主均已点头，原生 `1344×756` 直接转 webp，未放大，质量 q=92）**：
  - `img/film/earth.webp`：221.4 KB（《流浪地球2》）
  - `img/film/river.webp`：243.8 KB（《满江红》）
  - `img/film/galaxy.webp`：206.3 KB（《银河护卫队3》，2026-12-24 按 10.3 第 3 条新画法生成并补交）
  - `img/film/spider.webp`：343.0 KB（《蜘蛛侠：纵横宇宙》）
  - `img/film/atom.webp`：188.3 KB（《奥本海默》）

**各张使用的提示词**（均仅本地阅读允许的银幕照，未向生图接口上传任何参考图或票根照）：

1. **`earth.webp`（流浪地球2）**
   > Masterpiece cinematic sci-fi poster composite illustration in lush painterly digital oil and gouache concept-art style, visible expressive brushwork and fine subtle film grain, dark deep-space atmospheric backdrop matching a dark collector poster set. Unified single composition with rich depth and dramatic lighting, keeping key subjects within the central 90% with dark breathing margins on all edges. Palette of cold deep space navy, icy steel blue, obsidian black, accented by glowing warm red rover lights, soft warm helmet visor glow, and icy-white thruster sparks. Foreground left: a lone astronaut in a weathered bulky neutral white-gray spacesuit (no flags, no insignia) sitting on dusty dark lunar regolith, seen in three-quarter back-side view so no face is visible, curved helmet visor reflecting bright white-warm light from the sky, leaning back beside a heavy industrial lunar rover whose twin red rear lights glow warmly against the moon dust. Midground: jagged moonlit lunar crater ridges stretching across the horizon, with an ultra-thin luminous vertical orbital space elevator cable rising subtly into the dark starry sky. Background upper-right: a monumental frozen-blue Earth moving leftward across the black cosmos like a giant comet, with an unbroken circular band of dozens of tiny blazing icy-white planetary engine beacons embedded directly on Earth's dark hemisphere rim and streaming a massive, sweeping luminous white-blue plasma and atmospheric tail stretching far to the right across deep space (no mechanical rings around the planet). Bold readable hero shapes suitable even at small scale. Strictly no text, no titles, no letters, no flags, no logos, no watermarks, no 3D CGI plastic look, no actor faces.

2. **`river.webp`（满江红）**
   > Masterpiece cinematic movie poster composite illustration in lush painterly digital oil and gouache concept-art style, visible expressive brushwork with subtle Chinese ink-wash atmospheric strokes and fine subtle film grain, dark moody tones. Unified single composition with dramatic one-point perspective and rich depth, keeping key subjects comfortably within the central 90% with dark atmospheric margins on all edges. Palette of deep ink black, dark crimson, charcoal blue-gray, illuminated by warm glowing amber-gold lanterns. Setting: a towering, ultra-narrow ancient Song-dynasty courtyard corridor at pre-dawn, flanked by steep dark blue-brick high walls, curving dark tiled roofs, and warm glowing red-gold lanterns reflecting on wet stone flagstones. Foreground center: two large figures striding rapidly away down the narrow alley, seen purely from behind with no faces visible — one wearing dark weathered ancient Chinese iron-plate soldier armor with sword hilt and cloak, the other in flowing dark traditional Song-dynasty official robes and winged scholar-official cap. Background: at the far end of the corridor, a tall heavy wooden gateway stands slightly open with dramatic golden-crimson light spilling through mist; high atop both left and right dark roof ridges, dense rows of armored soldiers stand in ominous silhouette holding spears against a brooding bruised-indigo sky just before dawn. Bold readable hero shapes suitable even at small scale. Strictly no text, no Chinese calligraphy, no titles, no seals, no logos, no watermarks, no 3D plastic look, no actor faces.

3. **`galaxy.webp`（银河护卫队3）**
   > Masterpiece cinematic sci-fi movie poster illustration in lush painterly digital oil and gouache concept-art style, visible expressive brushwork and fine subtle film grain, dark moody deep-space atmosphere matching a collector poster set. Unified single composition with rich foreground-to-background depth, keeping key subjects comfortably within the central 90% with dark breathing margins on all four edges. Palette of deep cosmic magenta, rich violet-purple, and luminous cyan-teal nebula clouds in the night sky, contrasting with warm dusty terracotta-ochre alien desert ground and weathered dark metal foreground. NO characters, NO animals, NO people — purely objects and atmosphere evoking departure while the music still plays. Foreground center (large hero subject occupying over one-third of the frame): resting alone on dark worn industrial metal steps are an original custom-designed weathered retro portable cassette player (unbranded, fine metallic scratches and scuffs), a pair of classic vintage orange-foam on-ear headphones with thin metal headband, and a blank dark cassette tape with no labels or text; the thin black headphone cord drapes naturally down over the edge of the scarred metal step, catching warm sunset rim light. Midground: a vast silent warm ochre desert plain glowing with low golden-earth dusk light stretching toward distant rocky mesas. Background upper half: an immense dark starry cosmos filled with swirling magenta, violet, and cyan-teal nebula clouds, with the small dark silhouette of a sleek original sci-fi starship flying far away into the deep nebula leaving faint engine trails. Bold readable hero objects suitable even at small mobile width. Strictly no characters, no animals, no people, no text, no titles, no letters, no numbers, no brand names, no logos, no watermarks, no 3D CGI plastic look.

4. **`spider.webp`（蜘蛛侠：纵横宇宙）**
   > Painterly digital oil and gouache graphic-novel concept art illustration with subtle comic Ben-Day halftone dot texture and delicate cyan-magenta chromatic offset accents, fine subtle film grain, dark moody outer edges, unified single composition keeping key subjects within the central 90%. Palette of deep electric cobalt blue, indigo-violet, neon magenta, and warm sunset orange-amber against midnight black. Foreground lower-center: two young people sitting quietly side by side perched on the edge of a dark Gothic stone clock-tower rooftop ledge, seen strictly from behind as dramatic silhouettes with vibrant magenta and warm orange rim light — left figure with curly dark hair wearing a dark black-and-red fitted jacket, right figure wearing a white-and-black hooded pullover with a blonde hair bun. Midground and upper background: an entire towering modern city skyline and bridge hanging completely upside down from the top of the sky, cobalt-blue and violet skyscrapers descending toward a glowing warm sunset orange and magenta horizon while thousands of city lights shimmer into a sea of neon bokeh. Along the left and right outer margins, dramatic jagged prism-like fractures crack open the canvas into contrasting artistic styles — one cracked edge painted in gritty sketchy black-ink linework, another in vivid warm gouache splashes. Bold readable shapes suitable even at small size. Strictly no text, no letters, no logos, no speech bubbles, no watermarks, no 3D plastic look, no visible faces.

5. **`atom.webp`（奥本海默）**
   > Masterpiece cinematic movie poster composite illustration in lush painterly digital oil and gouache concept-art style, visible expressive brushwork and fine subtle silver-gelatin film grain, dark atmospheric backdrop. Unified single composition seamlessly transitioning from fiery color on the left to stark noir black-and-white monochrome on the right (organic smoky transition, not a rigid split line), keeping key subjects comfortably within the central 90% with dark margins on all edges. Palette: high-contrast black, charcoal, and silver-white monochrome base, ignited exclusively by incandescent molten orange-red and deep fiery amber flames. Foreground center (monumental dominant hero, occupying over one-third of the frame): the stark backlit silhouette of a slender man wearing a classic wide-brimmed fedora hat and long tailored dark wool overcoat standing motionless, pure dramatic shadow and razor-sharp rim light with zero visible facial features. Behind his left side in blazing fiery color: an immense, churning incandescent fireball and billowing molten orange-red mushroom fire cloud rising into dark smoke, casting fierce orange-crimson rim light along one side of his hat and coat. Behind his right side in stark cold black-and-white monochrome: faint moody shadows of a dark physics room, tall multi-pane window frames casting sharp geometric white light beams across a shadowy slate chalkboard covered with faint, abstract, purely decorative unreadable chalk squiggles and orbital arcs (zero legible letters, numbers, or real text). Foreground bottom: dark still mirror-like water beneath his feet rippling with luminous expanding concentric circles reflecting silver light on the right and molten ember glow on the left. Bold readable hero silhouette suitable even at small scale. Strictly no text, no legible equations, no letters, no numbers, no titles, no logos, no watermarks, no 3D plastic look, no recognizable actor face.

## 11. 歌词集：深空电台（已实现，博主选定）

页面 `/2022/03/21/歌词集（持续更新）/`。日期就是频率，一首歌一个台：拖刻度、点刻度、方向键、上一首 / 下一首、自动搜台都能换；没对准时是杂波，对准后乱码落定成歌词，再一句句点亮。

- **文字**：`js/pages.js` 只搬动原有节点，一个字不改，HTML 不动。没在播的歌用 `hidden="until-found"` 收起，支持的浏览器里页内查找仍能找到；“展开全部”列出 18 首。
- **波形**：每条线对应一句歌词，高低由那句的字符算出来（`ridgeOf()`）；颜色按月份取（`SEASON`）。不放音乐。
- **旧链接**：`#stan` 这样的锚点和右侧目录都会直接调到那首；点年份停在那年第一首。
- **以后加新歌**：照原来的 Markdown 格式写就行——三级标题、英中逐行、`——歌手《歌名》`、`月.日 感想`。只要有一首缺了 `——` 署名行，整页会退回原样式。
- **降级**：没有脚本、样式加载失败，看到的是原页面；系统设了“减少动态效果”时不做动画，换台直接切。
- **性能**：换台时逐帧重画，对准后每秒 30 次，机器慢时减半并少画几条线。不开显卡、CPU 降到四分之一时，中位帧间隔约 30 毫秒。
- **检查**：`check.mjs` 里加了 11 项。

talking 保留模板，内容来自独立的动态列表，见第 15 节。

## 12. 电影票根：一部电影一张票（已实现）

页面 `/2023/01/23/电影票根博物馆/`。左边是片名和票面图，右边是撕口副券，盖着“观于”的日期章；票面跟着鼠标或滚动轻微倾斜，点图放大。

- **票面图**：`img/film/` 下 5 张，片名和文件名的对应关系在 `js/pages.js` 的 `ART`。黑白的画在第三项写 `' ap-mono'`，反光就用灰色，不会染色。
- **清晰度**：票面图的位移只能用 `translate()`。用 `translate3d` 或 `will-change`，浏览器会把票的左半边单独合成一层，按 1 倍分辨率画，高清屏上片名和画都会糊。
- **原照片**：留在 HTML 里，但不显示也不下载。没有脚本时看到的仍是原页面和原照片。
- **以后加电影**：照原来的格式写——二级标题、照片、影评、最后一行 `观于2023.1.22`。少了“观于”那行，整页会退回原样式。`ART` 里没有登记的电影，会在票根下面显示自己的照片。
- **防漏字**：正文里夹了列表、引用、代码块时不换装（歌词集也一样）。
- **检查**：`check.mjs` 里 7 项。对照文字时先把日期放回影评末尾，其余顺序必须和原站完全一致。

## 13. 航程：从建站飞到今天（已实现，博主选定）

页面 `/voyage/`，占着顶栏原来“友链”的位置，首页那行航行小字也能点进来。左边是一把竖着的尺子，从 2022-01-19 的地球画到今天，文章、电影、项目按日期标在上面；往下滚，右边的飞船就依次飞过月球、火星、木星、土星，停在离天王星还有几天的地方。

- **距离**：和首页同一套算法（第 3 节）。一天 1.7 像素，数字是天文单位。条目挤在一起时往上下匀开，再用引线连回真实的刻度。今天以后只列还没到的星球，不按比例画，尺子改成虚线。
- **飞行**：`js/voyage.js` 的“航程页”一节。`p` 是飞到第几颗星，整数正好经过；网页按读到的日期给目标（`AwayVoyage.ride(p, 是不是今天)`），画面平滑追上去，滚得越快星线越长。经过的星退到内容框后面，下一颗从右上方远处长大，船不朝星球里飞；离开时如果就在眼前那颗星，绕着它外侧停过去。
- **今天的位置**：下一颗星每天近一点，到的那天正好在眼前，之后两个月慢慢飞离。天王星 2027-02-15、海王星 2030-03-01、冥王星 2032-10-14。
- **手机和竖屏**：屏幕上半截是“舷窗”，清单从舷窗下面滚过去。做法是把画布抬到清单上面，用 `clip-path` 只露上半截（`--hc-win`）。
- **清单怎么更新**：新文章、新电影会自动补进来（打开页面时读归档页和电影那篇）。**项目要手动加**，在 `voyage/index.html` 里照着写一行，日期用仓库创建那天。文章和电影最好也写进去，没有脚本时才看得到；没写的话 `check.mjs` 会提醒。
- **降级**：没有脚本时是一张普通清单；没有画布时不开舷窗，尺子照常；系统设了“减少动态效果”时不飞，读到哪颗星就换成哪颗。
- **检查**：`check.mjs` 里加了 18 项。

## 14. 星球电台和深空日报（博主 2026-12-24 定稿，已改成自动更新，2026-12-25 上线）

**电台 `/radio/`**：把歌词集抽出来，一首歌一颗星球。左边是星球和飞船，右边是歌词和当时的感想，底下一排小星球按日期排，点哪颗就飞去哪颗。橙色按钮在页面里直接放苹果的 30 秒试听，飞船绕星球一圈正好放完，歌词摘录和译文连续排列，播放时依次高亮。星球见闻默认展开，可以点标题收起。原来那篇歌词集没动，照样打得开。

**日报 `/daily/`**：深色整幅版面（博主 2026-12-25 从两版样稿里选的）。上半屏铺满当天那颗星球，左上是报头，右边是它的见闻；下面是今夜星空、历史上的今天、航行黄历、星球电台、下一站。没有脚本也能看。

报上只登当天的事：博主以前写的感想只留在电台，不登日报；当天和前一天新写的才登。版面上的字要像报纸和仪表，能用数字和表格就不写句子，不要解说腔，也不写“纯属虚构”。

### 怎么更新

**日报不用管，每天自己换。** 网页按读者当天的日期排版（`js/daily.js`），不用每天跑任务、也不用每天提交：

- 头版：讲当天放的那首歌的星球。博主当天或前一天发了新歌就放新歌，没有就从老歌里挑最久没放的，十几天轮一遍。那颗星球还没有见闻稿子时，头版放歌词，新歌再加上博主刚写的感想。
- 历史上的今天：`scripts/radio/history.json`，按月和日一年一轮，目前 183 天有内容；没有的日子不放这一栏，后面三栏并成一列。
- 星球见闻：一颗星球一篇小报道，登在头版。生物、生态、气候、地貌写到什么算什么，揉在一篇里，不分栏、不分条目（博主 2026-12-25 定的）。18 颗都有：agy 写的主文和图鉴条目，由 Claude 合成一篇。
- 头版大图 `img/radio/<编号>-near.webp`：`scripts/radio/near.py` 用星球自己的公式从低处看过去算出来的，加歌时会自动生成。
- 今夜星空：`js/sky.js` 按日期算，22:00 的星图加月亮和行星的升落时间。不问读者在哪儿，纬度按北纬 35 度，经度按读者的时区。位置和 ephem 对过，差在 0.2 度以内，升落差一两分钟；满月是不是一年里最近的一次，2026 到 2031 年都对得上。
- 下一站：第二天的星球，按这一天已经有的歌排。第二天博主临时发了新歌，就会先放新歌。
- 航行黄历：`almanac` 里 30 组，每天一组，一个月轮一遍。
- 报头和页尾都可以按日期选期、翻上一期和下一期，往期可点“回到今天”。日期范围从创刊日到读者当地的今天。停在今天的页面跨过午夜会自动换期，明确选中的往期保留。往期地址是 `/daily/#2026-12-24`。往期只看“到那天为止”的内容，所以以后加歌、加稿子，往期都不会变。电台默认停的那首和当天头版是同一首。

**加一首歌**：博主把歌名和感想发给任何一个打开了这个仓库的 Claude 会话就行，做法写在 `.claude/skills/song/SKILL.md`。手动做：`python3 scripts/radio/add.py`，不带参数会打印用法。

**加稿子**：见闻、黄历都由 agy 写（博主不喜欢 Claude 写的版本），写进 `scripts/radio/daily.json`，`from` 写加进来的那天，再跑 `python3 scripts/radio/build.py`。没有稿子的星球，头版放歌词，不要临时编。字段说明在 `build.py` 开头。

**历史条目要查证**：现有的都对过 NASA 任务页、发射记录或其他资料。加新的先查，查不到就不放。

### 几处要知道的

- 电台调用 `AwayVoyage.tune` 换星球，`lap` 控制试听轨道。工作分支的 `scripts/voyage/gl/grow.js`、`growfs.js` 在支持浮点渲染的 WebGL2 环境下按 `img/radio/planets.json` 的 `r` 生成贴面。512 和 1024 档一遍输出底色、高度、灯色和云，2048 档的灯色和云另按 1024 生成。切走时在下一条开始前停止旧任务，释放中间纹理。用 `python3 scripts/radio/planet.py --recipe` 更新配方。缺配方或显卡不可用时走后台线程。仅背光面点灯用 `night`。
- 日报的 `js/daily.js` 按日期选歌，`skim` 进入低空，`hover` 判断到站，`ebb`、`tide` 控制地平线随滚动下沉，`scrim` 压暗正文背景，暂停动效时 `pauseSkim` 保留期号，恢复时 `resumeSkim` 重新进入对应星球，离开时 `surface` 清理状态。未来日期、无效日期和早于创刊的日期回到当天。`.np-live` 让出静态头图。没有画布、开启减少动态效果或省流量时保留 HTML 里的 `-near.webp`。无显卡但有画布时，用上沿渐隐的近景随滚动下沉。报头小字背后有局部暗底，`horizon` 随视口调整地平线。
- 电台和日报通常共用 `scripts/radio/daily.json` 中同一颗星球的见闻。指定日期的特稿优先作日报头版。“下一站”按当前期已有的材料预告下一期。
- 日报先显示近景，后台分批生成贴面。滚动时复用球面，读到下半版时只绘制星空。连续三次绘制完整近景都超过 60 毫秒时，当期保留清晰的球面，改用轻微镜头运动。尺寸变化和换期时清理缓存。改动 `grow.js` 或 `plate.js` 后执行 `python3 scripts/voyage/gl/build.py`。
- `build.py` 会在 Node 里执行 `js/daily.js`，模块初始化时访问 DOM 必须先判断 `typeof document`。运行 `python3 scripts/radio/build.py` 后再跑 `ONLY=paper node scripts/voyage/check.mjs`，静态版日期随生成日更新。
- 列表里的歌名编号写成 `data-id`，**不要改回 `id`**：地址带 `#歌名` 时，浏览器会在加载完以后按 `id` 把页面滚下去，星球和歌名就被顶出屏幕。
- 试听地址偶尔会变：放不出来时按曲目编号再问苹果一次，还不行就提示去听整首。《WTF》苹果没有试听，只放链接。
- 顶栏现在有十格文字：窗口窄于 1380 收起左边的“01 / ARCHIVE”，窄于 1200 收起图标。
- `check.mjs` 里电台和日报有两组，只跑这两组：`ONLY=planets,paper`。试听用一段静音代替，不去外网取。

## 15. 标签、归档、分类、talking、关于（博主 2026-12-25 逐页选定，当天上线）

只改每个栏目的内容怎么排，背景里的星球和飞行都没动。代码在 `js/columns.js`、`css/columns.css`。原页面的节点一个不删，只是收起来；脚本、样式或数据没拿到时，看到的就是原页面。

| 页面 | 现在的样子 |
|---|---|
| 标签 | 写在同一篇文章里的标签连成一个星座。点一个，镜头推过去，底下列出这个标签的文章 |
| 归档 | 一年一颗星球，这一年的文章排在星球左边的弧上。换年份就飞过去 |
| 分类 | 一个分类一条轨道，文章是轨道上的光点。点一个分类，它的文章绕火星飞一圈再排好 |
| talking | 一次一句。换句时字散成一个小星系，再聚成下一句。仅展示博主动态 |
| 关于 | 海王星上的空间站往外发电波，扫到哪里哪里就亮；头像是挂在天上的一个星座，镜头里映着海王星 |

### 怎么更新

- **写了新文章**：不用管。标签、归档、分类三页打开时都从 `local-search.xml` 读，照 Hexo 平时那样生成就行。标签的位置是算出来的，不用手摆；多到一屏放不下时，先只写星座名，点进去再看里面的标签。
- **到了新的一年**：也不用管。2022 是月球，2023、2026 到 2030 各有一颗，编号 `y年份`，配方在 `scripts/radio/planets.json` 末尾；别的年份先轮着借这几颗（`js/columns.js` 里的 `OWN`）。想给某一年单做一颗：加一条配方，跑 `python3 scripts/radio/planet.py y2031`、`node scripts/radio/poster.mjs y2031`，再把年份写进 `OWN`。有三年以上时，归档先出总览，所有年份排成一条螺线。
- **talking 加一句**：在 `data/talking.json` 数组里添加含 `date`（YYYY-MM-DD）和 `text` 的对象。空数组时显示星球、标题和「暂无动态」。有新内容时，再跑 `python3 scripts/columns/font.py` 更新字体。没跑也能看，新出现的字会用系统自带的宋体。
- **改自我介绍**：直接改 `about/index.html` 里那一段，一行一句，页面照着排；开头两处 `description` 一起改。中文使用 Noto Sans SC Light 本地子集，新增字用系统字体兜底，英文仍用 Jost。
- **换头像**：`img/avatar.png` 是原页面用的图；星座是另外描的，要连 `img/about/portrait.json` 一起换（512 见方，`path` 是线条，`stars` 是星点，镜头圆心在 213,286.5）。

### 几处要知道的

- 归档、分类、关于三页的轨道和电波要对准星球，所以这三页的画布跟着页面一起滚（`html.co-tied`），不是钉在屏幕上。`js/voyage.js` 给这几页开了三个入口：`AwayVoyage.disc(星球)` 问它停在屏幕哪里、多大，`AwayVoyage.era(所有年份, 去哪年, 是否直接出现)` 换年份，`AwayVoyage.at()` 问现在停在哪颗。
- `/tags/某标签/`、`/categories/某分类/`、`/archives/2022/` 这些地址打开的是同一张图，直接停在那一项；页面里点选时地址跟着变，刷新、分享都对。
- 等脚本的时候先不露出原来的样子（`css/cyberpunk.css` 里的 `co-show`），4 秒还没来就照样显示。
- 系统设了“减少动态效果”时不飞、不散、不闪，内容都在。
- 归档年份星球（`y年份`）与电台共用第 14 节的配方和后备路线。
- 站内搜索的索引（约 107 KB）还没下完就点去别的页面时，`js/voyage.js` 会叫 `AwayColumns.hush()` 停掉它，把网速让给要打开的那一页。
- `check.mjs` 里这几页有一组检查，只跑这组：`ONLY=columns`。“关于”页的正文和描述不再和原站对照。

## 16. 留言板和正文框

### 留言板 `/board/`

别人的留言在上面，是一叠金属明信片，后面的只露一条，点哪张，哪张就整张抽出来，回信在撕线下面。写留言的在下面，是板子上的一块凹槽：写几个字，下一站的星球就刻出几条线；寄出后变成一张卡升上去，排到最前面。

一张一站，按离地球的远近从月球排到冥王星，再从头来。距离是两颗行星轨道半径的差，月球是到地球的距离。

- **旧留言**写在 `js/board.js` 开头的 `OLD` 里，4 条留言、2 条回信，只有昵称、日期和文字。
- **免登录留言和回信先审后显**。`js/board.js` 通过 `ENDPOINT` 访问独立的 Cloudflare Worker，先展示旧卡，读取成功后原地合并已审核内容并显示写入区。读取超时为 4 秒，提交超时为 12 秒。将 `WRITE` 设为 `false` 可关闭前端入口。读取失败则只显示旧卡，离页时取消未完成的请求。
- GET 返回已批准的 `messages` 和 `replies`。POST 发送 `nick`、`text`，回信附上 `parent`。昵称 16 字，留言 120 字，回信 60 字。前后端均按 Unicode 码点计数。服务端再次校验、限流，返回 202 和 `pending: true` 后仅本页显示待审卡。限流或失败时保留草稿。审核在专用私有仓库中进行，未批准的内容不返回给其他访客。
- **动画**：不回弹，只动位移和透明度，停下就不占 CPU；点开哪张，整叠的高度都不变，页面不会跳。字先排好，金属纹、反光、星球再一样一样画，不和正在起飞的背景抢；都好了才开场，最多等 1.2 秒。
- **降级**：画不出星球和金属纹时换成纯色金属底，字照样看得清；减少动态时点开直接到位；样式没加载到时是原来的页面。
- 从旧到新排列，最多创建最近 8 张卡片。新卡入列后移除最早的一张，回信不占卡位。

### 正文框

全站的 `#board` 原来是细青边的直角框，换成一块弧顶的钛板，宽 900，上沿一道弧光，颜色跟着当前的星球；亮色模式是浅色铝面。首页轨道、电台、日报和第 15 节的五个栏目页没有框（栏目页的排版没加载到、露出原页面时才有）。写法在 `css/cyberpunk.css` 的“正文框”一段，几个量都是变量：`--pr` 弧光的颜色，`--arch` 弧的半径，`--cap` 弧顶多高，`--halo` 光散多远，`--plate` 底色，`--brush` 拉丝纹，`--cast` 影子。

以后做别的页时注意：

- 要换宽度或弧度，在自己的选择器里改 `max-width`、`--arch`，航程页的 `#board.hc-board` 就是这样；不要再给 `#board` 加边框和底色。
- 不要框的页面，照 `css/radio.css` 或 `css/columns.css` 开头那条重置，别漏了 `max-width: none`。
- `#board::before` 是弧顶，`#board::after` 是弧光，两个都占着了。要盖住下面内容的固定条（像航程的读数），用和板子一样的 `background` 才没有接缝。
- 站内换页时 `voyage.js` 会平滑改框的高度，用 `clip-path` 裁，不要改成 `overflow: hidden`，否则弧光会被切掉。
- 自己加的、原文没有的东西，外面套一层 `ap-ui`，检查时才不算进正文。

只跑这两组检查：`ONLY=board,frame`。

## 17. 首页环绕轨道

`js/pages.js` 的 `homeWhenReady` 等画布接管和样式加载完成，`homeOrbit` 从现有文章卡读取标题、日期、链接。页面保留原列表。没有脚本、画布、轨道样式或浏览器不支持粘性定位时，仍可直接读列表。

- `css/pages.css` 的 `.oh-stage` 固定在文章区域，按实际文章数量计算滚动距离。可用滚轮、左右方向键、触摸横扫、箭头和刻度换篇，点击标题打开文章。
- `js/voyage.js` 的 `focusHome` 让同一颗地球平滑移到文章轨道。WebGL 提前按近景大小绘制底片，显示时按当前镜头取景。切换栏目时保留离场位置，避免突跳。
- 轨道位置跟随页面的滚动位置。后退交给站内历史记录恢复。换页前移除监听、对齐定时器和样式。用户选择减少动态效果时，文章切换直接到位。

## 18. 导航和小屏检查

- 顶栏在短屏上分列，极矮窗口可在菜单内滚动。Esc 收起菜单，Ctrl + / 或 ⌘ + / 打开原站搜索。编辑时不接管组合键。外部字体缺失时，搜索和主题按钮用内置图标。
- 页面内容、停靠图和实时贴图分开预取。同一张实时贴图在一次页面会话内只提前请求一次，失败可重试。减少动态效果时跳过实时贴图预取。
- 标签页在屏幕高度不足时为星图、文章和底部导航预留滚动空间。手机横屏点“感想”后，星座和文章链接应能分别点中。检查 `ONLY=compactPages`。
- 航程后退时先排清单，再恢复滚动位置。`js/pages.js` 的 `booted` 会同步选中条目和读数。`ONLY=journey` 也会模拟浏览器推迟可见性通知。

## 19. 搜索与栏目动效

- `js/local-search.js` 是定制脚本，重新生成博客时保留。它与 `js/columns.js` 共用当前页面会话的索引请求。请求失败时清除缓存，点重试会沿用当前输入。旧脚本与新脚本混用时，栏目可以自行读索引。
- 搜索按字面匹配编程符号。摘要从惰性模板提取纯文字，只创建高亮节点。用 `ONLY=search` 检查慢请求、反复开关、符号、代码摘要、后退和失败重试。
- 开启减少动态效果后，栏目画布只在操作、尺寸、字体或资源变化时重画。需要更新静态画布时调用 `S.refresh()`。用 `ONLY=compactPages` 检查静置和恢复动效。
- 栏目切换时外框和内文只压暗一层。用 `ONLY=navigate` 检查留言板飞向分类时正文两层的合成不透明度，最低应达到 80%。

## 20. 天王星后台绘制

- `scripts/voyage/live/globe.c` 在贴图解码后按块保存地形最大高度。将一级高度图单独连续存放，求交和阴影使用相同的样本。1024 贴图每份多用约 1.51 MiB，512 贴图约 0.38 MiB。每个后台线程另有 64 KiB 的投影表。
- `globePar` 的参数 60 只为天王星开启投影测试。按当前视角把可能高于基准面的贴面块投到视平面，留出块半径、高度差和四像素分组的余量。只跳过肯定不可能碰到地形的步子，原取样位置、阴影和高度分辨率保留。其他星球使用原来的求交范围。
- 大图下载超过 2.1 秒仍未收到解码通知时，按原策略加载小图。如果两张贴面都已下载完成，给解码和分片同步额外的时间，上限为收到通知后 5.2 秒。失败时立刻尝试小图。用请求编号过滤上次进入同一栏目留下的通知。新旧脚本混用时保留原有回退逻辑。
- 改完 C 或 `globe.src.js` 后运行 `sh scripts/voyage/live/build.sh` 生成 `js/globe.js`。WebGL 使用另一套渲染代码和 `js/planet.js`。`ONLY=resolution` 使用真实贴图启动后台线程，对照开启和关闭投影测试时四个视角和尺寸的像素，并检查回退计时。

## 21. 关于页、留言入口和切换性能

- 关于页根据头像和最远字符计算电波范围。飞行中保留已画好的头像，到达海王星后才发波。字体加载后重新量字，头像和镜头倒影按尺寸缓存。
- `js/utils.js` 在注册懒加载前跳过 Talking 和留言板的旧评论。保留隐藏挂载点，供明信片使用。免登录写入依然受第 16 节的服务配置限制。
- 飞船图集由 `js/ship-frames.js` 在独立线程拆分，失败时改由页面分批拆分。飞过的中途行星使用停靠图。无显卡加速时，目的地的球面计算放在航程后段。显卡吃紧时，先准备到站视角，飞船和镜头继续移动。
- `ONLY=shipFrames,guestPages,signal,board,postcards,columns,navigate node scripts/voyage/check.mjs` 检查登录框、宽屏电波、留言和栏目切换。

## 22. 页面维护与回归检查

- 《野马优化器算法》的 KaTeX 0.15.2 样式、字体和许可证位于 `css/katex-0.15.2/`。重新生成页面时保留 `/css/katex-0.15.2/katex.min.css` 链接。该链接在 body 末尾，站内切换由 `js/voyage.js` 的 `addStyles` 加载。检查脚本对基准文章仅替换这一个 URL 后逐字节比较。
- 增删栏目时检查 `scripts/site_index.py` 中的公开栏目列表。增删或更新文章后运行 `python3 scripts/site_index.py`，一同更新根目录的站点地图、Atom 订阅和 robots 文件。订阅读取文章已有的标题、作者和日期，链接指向原文。站点地图不包含 404、开发工具或停用的样片。
- 桌面电台在横屏且宽至少 960 像素、高至少 540 像素时给换歌轨道单独留一行，见闻随右栏滚动，换歌后回到栏顶。手机竖屏仍整页滚动。
- `ONLY=layout,skin,guestLoading,historySync node scripts/voyage/check.mjs` 检查搜索配色、页脚、公式、友链、404、留言慢加载与网页历史。留言请求使用测试数据。电台各首歌的首屏轨道和正文可达性由 `ONLY=planets` 检查，日报抵达日由 `ONLY=paper` 检查。
