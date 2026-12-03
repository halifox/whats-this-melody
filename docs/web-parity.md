# SPlayer 网页功能规格

行为基线是 [ITManCHINA/SPlayer-Server](https://github.com/ITManCHINA/SPlayer-Server/tree/46dfcef46f78a8849323543e5b58ab1cdb96f645) 默认分支 `feat/iOS-build` 的提交 `46dfcef46f78a8849323543e5b58ab1cdb96f645`。该仓库包含 Vue/Electron 播放器及 API 适配和部署配置。本项目以 React 和 shadcn 实现原创界面，复刻操作、数据与状态行为。上游仅供阅读，浅克隆位于 Git 忽略的 `.reference/SPlayer-Server`。

## 页面、导航和行为

上游使用 hash 历史。下列 URL 描述路由语义，查询参数要支持刷新、前进后退和复制链接。没有必需参数进入 403，未识别地址进入 404，请求异常应有重试入口。账号专属页面在访客状态下提示并开启登录入口。设置、当前播放、队列与个人 FM 是跨页界面状态，页面切换不应使播放器重建。

| 范围 | URL | 功能 |
| --- | --- | --- |
| 首页 | `/` | 问候、每日推荐及喜欢的音乐快捷入口。向访客展示公共推荐、向正常账号展示个性化推荐。栏目包括推荐歌单、雷达歌单、推荐歌手、推荐 MV、推荐播客、新碟，栏目可排序和隐藏。 |
| 搜索 | `/search/{songs,playlists,artists,albums,videos,radios}?keyword=` | 默认单曲，显示历史（清除）、热搜、默认词和联想，匹配视图，各类型分开分页。搜索框可保留、离焦清空或同步当前词。移动端有触控入口和紧凑布局。 |
| 发现 | `/discover/{playlists,toplists,artists,new}` | 默认歌单。普通分类和精品分类、榜单分组、按区域/类型/首字母筛选歌手、地区新碟或新歌。精品分页使用时间游标。 |
| 详情 | `/playlist?id=`、`/album?id=`、`/artist/{songs,albums,videos}?id=` | 歌单/专辑元信息和曲目、歌手热门/全部曲目及专辑/MV。播放全部、从所选歌曲开始、下一首、添加到歌单、收藏、评论、分享、筛选与适用的排序。无法播放的曲目仍可在列表展示可用性。 |
| 歌曲百科 | `/song/wiki?id=` | 展示服务端提供的作品基本信息、制作人员和百科条目，以及有数据时的乐谱预览、首发和关联资源。 |
| 视频 | `/video?id=&type=` | MV 或普通视频分别取详情及地址；视频播放器、资源统计和评论，媒体失败状态。 |
| 播客 | `/radio-hot`、`/radio-type?id=&name=`、`/radio?id=` | 热门/推荐、分类、节目分页、节目播放、订阅切换、按资源类别进入评论。 |
| 评论 | `/comment?id=&type=` | 独立评论页与播放界面评论视图。推荐/热度/时间排序、热门评论、带游标翻页、用户存储的关键词与正则过滤、可用时的抱一抱详情和操作。资源类型决定查询参数。 |
| 每日推荐和 FM | `/daily-songs`；FM 在播放器内 | 日推以本地时间 06:00 为更新边界，支持强制刷新、播放全部、单曲不感兴趣、批量操作。个人 FM 有独立队列，可换一批、跳过或移入垃圾桶，与普通队列切换时保留普通队列。 |
| 我的收藏 | `/like-songs`、`/like/{playlists,albums,artists,videos,radios}` | 喜欢歌曲及各种收藏、用户创建与收藏歌单、播放/分享/取消等动作；普通会话可以喜欢歌曲、收藏歌单/专辑/歌手、订阅播客。在喜欢歌曲的列表使用心动模式时请求推荐序列。 |
| 歌单管理 | 侧栏和歌单详情 | 新建歌单及私密设置、编辑名称/简介/标签、将私密歌单公开、删除歌单、添加/移除单首或多首、调整曲目顺序。区分拥有与收藏，确认删除，操作结束后同步列表及详情。 |
| 云盘 | `/cloud` | 歌曲数与空间、分页取全、模糊筛选、刷新、播放、批量、删除和歌曲匹配/取消匹配。普通在线歌曲菜单可通过曲目元数据导入云盘。源代码有本地文件 multipart 上传接口，当前基线无对应 UI。 |
| 流媒体 | `/streaming/{songs,artists,albums,playlists}`、`/streaming-playlist?id=` | Subsonic/Navidrome、Jellyfin、Emby。设置中启用、增加/编辑/测试/删除服务器、切换当前服务器、断开连接、自动连接。连接后浏览单曲、歌手、专辑、歌单及其曲目，复用全局播放器。区分响应跨域、认证错误、空库与断开。 |
| 最近播放 | `/history` | 显示本机去重的最近播放，可播放历史队列，确认后清空，重载后保留记录。 |
| 状态 | `/403`、`/404`、`/500` | 显示对应状态及返回导航。 |

列表的共享动作包括点击或双击播放、下一首插队、仅加入队列、播放全部、收藏、进入艺人/专辑、搜索同名、查看百科、复制歌曲信息和链接。实际菜单按歌曲来源、账号权限、所有权、是否有视频及设置显示。长列表支持分页或虚拟滚动。批量弹窗提供勾选/全选、加入歌单、浏览器下载和 CSV 导出，按列表权限提供移除动作。

## 登录与会话

- **二维码。** 取 `/login/qr/key` 返回的 `data.unikey`，生成 `https://music.163.com/login?codekey=…` 的二维码。轮询 `/login/qr/check` 约每秒一次。800 已过期并更新，801 待扫码，802 待确认并显示昵称和头像，803 持有效 `MUSIC_U` 才成功。退出登录弹窗、切换认证方式、组件卸载时停止或暂停轮询。上游也定义了 `/login/qr/create`，现有二维码弹窗直接生成链接。
- **短信。** 选择国家/地区并默认 +86，验证号码格式，发送验证码显示倒计时，调用 `/captcha/verify` 后再登录。手机号与验证码输入和服务端失败分别反馈。
- **Cookie。** 支持手动粘贴包含 `MUSIC_U` 的 Cookie，可识别 URL 编码输入，通过用户账号验证；原生窗口自动抓取属于桌面能力。
- **UID。** 通过数字 ID 读取公开资料及公开歌单，允许以该身份浏览，收藏、云盘、心动模式等实际账号能力仍须标准会话。访客、UID、完整账号三个状态应分别建模。
- **会话。** 完整登录后获取授权资料与计数，加载喜欢及收藏列表；各列表分页和局部错误应独立。保留可切换账号、移除已存账号、退出与重新登录能力。上游在最后登录时间超过 3 天尝试刷新；切换/退出应清除先前账号的缓存，避免跨账号泄漏。浏览器端可用同源会话保存凭据，浏览器历史、查询日志、页面内容中应避免暴露完整 Cookie。

## 播放、歌词、设置

| 功能 | 可见行为与默认值 |
| --- | --- |
| 播放和队列 | 底栏和全屏界面共享同一播放、暂停、前后曲、进度、时长、静音、音量及播放速率。列表循环、单曲循环、关闭循环，随机与恢复原序；支持队列播放、插队、拖动/调整、移除、清空、队列计数。曲目失败或无授权 URL 有明确状态，自动跳过不得无限循环。刷新恢复歌曲、队列、模式、音量、速率和可选进度，浏览器手势后播放。 |
| 实际音源 | 在线音质默认为 `exhigh`，可调整并按权限和服务端可用音质回退；试听默认关闭，开启时采用服务端允许的试听片段。普通 Web Audio、下一曲预载（默认开启）、音量淡入淡出（默认关闭，300 ms）、ReplayGain 单曲/专辑模式、浏览器 Media Session（默认开启）、Seek 提示、进度吸附最近歌词、播放计时与补偿。浏览器直接播放音源地址。 |
| 播放工具 | 自定义速率、A–B 片段循环、定时停止 10/20/30/45/60/90/120 分钟或 1–120 分钟自定义，支持等当曲结束。页面快捷键包括 Ctrl/Cmd+Space 暂停、Ctrl/Cmd+左右键切歌、单独左右键快进快退 5 秒、Ctrl/Cmd+上下键音量、P 全屏、L 队列、Esc 关闭、/ 搜索。输入区域避免截获。浏览器媒体键/锁屏元数据和可用控制随播放器同步。 |
| 歌词 | 歌曲进度同步歌词，点击行跳转，移动端支持滚动。网易云 LRC/YRC 或在线 TTML，包含逐行、逐字、翻译和音译，首选源失败则回退，允许调整每首歌词偏移、复制选定歌词、纯歌词界面、进度歌词提示、倒计时和底栏当前行。歌词支持替换括号、繁体变体、字号/字重/字体、边距、滚动落点、动画、模糊、混合模式和翻译/音译交换。 |
| 歌词默认 | 默认启用 Apple Music-like Lyrics 样式、弹簧、逐字、翻译、音译、自适应字号、在线 TTML、逐字音译；普通歌词视图可以切换。自动位置默认左、滚动锚点 25%、偏移步长 500 ms。过滤配置包括用户关键词和正则、导入导出、可分别应用于来源。 |
| 外观 | 跟随系统、浅色、深色，使用官方 shadcn b0 主题；封面取色仅用于播放器媒体背景，不覆盖界面主题色。封面/唱片/全屏封面、比例和渐变、模糊/纯色/动画背景及动画速度/帧率/渲染比例，背景可随暂停。可配置侧栏、首页栏、歌单头部、封面显示、播放器控制、菜单、页面切换、曲目列与特权/显式内容/原翻唱标签；紧凑模式有触屏菜单、移动端底栏和全屏歌词。 |
| 常规和连接 | 可搜索的设置页，支持分享链接网页版/移动版、历史和评论过滤、恢复默认、清空数据及关于信息。流媒体配置、浏览器媒体会话、`realIP`/随机中国 IP 配置，以及可选 Last.fm API key/secret、外部授权会话、正在播放与 Scrobble。网易云自有听歌打卡默认关闭，可配置阈值时间及比例；README 已划去自动每日/云贝签到。 |
| 下载 | 在线单曲及批量可打开质量选择，获取可用的音频 URL 并交给浏览器下载，错误时保留明确的重新尝试入口。下载后台列表、磁盘路径及标签/歌词嵌入由桌面处理。 |

初次使用、未播放、无歌词、未授权、请求失败、空结果要有各自适合的提示，媒体与列表应独立显示加载状态。上游还提供首次用户协议、关于页及开发者设置入口。开发者自定义 CSS/JS 属于页面逻辑，使用时应明确作用域，运行用户自己的配置应由用户主动开启。

### 浏览器与桌面边界

上游的 `needApp` 保护覆盖 `/download/{downloaded,downloading}`、`/local/{songs,artists,albums,folders,playlists}`、`/desktop-lyric`。功能门控或原生依赖还覆盖文件扫描与标签、磁盘/音频缓存管理、本地模式、原生同步歌词和任务栏/状态栏浮窗、全局快捷键及快捷键设置面板、系统协议注册、托盘/任务栏窗口行为、原生输出设备、MPV、Discord RPC、WebSocket 控制服务、设置 JSON 备份恢复、自动抓 Cookie、QQ 歌词、音频解锁和混音的原生分析。Web 实际可用的定时停止、淡入淡出和页面键盘操作均保留。

均衡器对话框可打开，但 Web 开关与频段不可操作。全屏频谱有 Web Audio 组件，设置入口只对 Electron 开放。README 列出的 PWA 在该快照中未找到可安装清单或服务工作线程。浏览器增强若实现这些能力，验收应独立记录。

## 参考项目 API 合同

下表记录参考项目快照使用的历史接口。

开发默认同源 `/api/netease`，生产由参考项目的 `VITE_API_URL` 配置，示例也是同源路径；`VITE_WEB_PORT=14558`，`VITE_SERVER_PORT=25884`。上游 Docker 的 Nginx 把前缀移除，转给 3000 端口的 `@neteasecloudmusicapienhanced/api`，依赖声明为 `^4.40.1`。原生 Fastify 适配同一包并直接回传 `result.body`。Web 客户端按端点处理 `data`、`result`、`songs`、`playlist` 等字段，不套一层通用成功对象。HTTP 与响应体 `code` 都可能表达失败。动态请求有 `timestamp`，登录流程使用 `noCookie`。原请求使用 credentials 模式，超时 15 秒，网络超时有失败提示。上传需正确转发 multipart 边界。避免对可能已生效的写请求自动重试。部署时使用同源代理或经过验证的 CORS 配置。

| 模块 | 路径与关键行为 |
| --- | --- |
| 登录 | `/login/qr/key`、`/login/qr/create`、`/login/qr/check`、`/countries/code/list`、`/captcha/sent`、`/captcha/verify`、`/login/cellphone`、`/login/status`、`/login/refresh`、`/logout`，短信参数 `phone,captcha,ctcode`。 |
| 账号及收藏 | `/user/account`、`/user/detail`、`/user/subcount`、`/user/level`、`/user/playlist`、`/likelist`、`/like`、`/album/sublist`、`/artist/sublist`、`/mv/sublist`、`/dj/sublist`、`/scrobble`。 |
| 搜索 | `/search/default`、`/search/hot/detail`、`/search/suggest`、`/search/multimatch`、`/cloudsearch`。分页 `limit,offset`，`keywords,type`；单曲/专辑/歌手/歌单/视频页的 MV/电台依次是 1/10/100/1000/1004/1009，视频页以 `result.mvs` 为数据。接口另定义普通视频类型 1014。 |
| 推荐、发现、FM | `/personalized` 及类型子路由、`/recommend/resource`、`/recommend/songs`、`/recommend/songs/dislike`、`/top/artists`、`/top/song`、`/album/new`、`/personal_fm`、`/fm_trash`、`/playmode/intelligence/list`。 |
| 歌单 | `/playlist/detail`、`/playlist/track/all`、`/playlist/catlist`、`/playlist/highquality/tags`、`/top/playlist`、`/top/playlist/highquality`、`/toplist`、`/toplist/detail`。创建/删除/更新/公开/收藏对应 `/playlist/{create,delete,update,privacy,subscribe}`。曲目维护 POST `/playlist/tracks` 参数 `pid,tracks,op`，部分结果为 `status,body.code`；POST `/song/order/update` 传 `pid` 和 JSON 字符串 `ids`。 |
| 歌曲、歌词、乐谱 | POST `/song/detail`，`ids` 逗号连接；`/song/music/detail`，`/song/url/v1?id=&level=`，杜比使用 `/song/url?br=999000&immerseType=c51`，`/song/download/url/v1`、`/lyric/new`（LRC/YRC 等）、`/song/dynamic/cover`、`/song/chorus`、`/song/wiki/summary`、`/sheet/list`、`/sheet/preview`、`/music/first/listen/info`。在线 TTML 在 Web 请求含 `%s` 占位的配置 URL，默认 `https://amlldb.bikonoo.com/ncm-lyrics/%s.ttml`。原生适配走 `/lyric/ttml`。 |
| 艺人、专辑、视频 | `/artist/list`、`/artist/detail`、`/artists`、`/artist/songs`、`/artist/album`、`/artist/mv`、`/artist/sub`、`/album`、`/album/detail/dynamic`、`/album/sub`、`/mv/all`，按资源类型调用 `/{mv,video}/{detail,url,detail/info}`。 |
| 播客 | `/dj/catelist`、`/dj/recommend`、`/dj/toplist`、`/dj/personalize/recommend`、`/dj/category/recommend`、`/dj/radio/hot`、`/dj/recommend/type`、`/dj/detail`、`/dj/program`、`/dj/program/detail`、`/dj/sub`。 |
| 评论 | `/comment/new` 传 `id,type,pageNo,pageSize,sortType,cursor`，时间排序需传上一页尾时间或服务响应游标。热门 `/comment/hot`，交互 `/resource/like`、`/hug/comment`、`/comment/hug/list`。类型 0 至 7 依次为歌曲、MV、歌单、专辑、播客节目、视频、动态、播客。 |
| 云盘 | `/user/cloud`、`/user/cloud/del`、`/cloud/match`（`uid,sid,asid`）、POST `/cloud/import`（`id,song,fileType,fileSize,bitrate,md5,artist,album`），浏览器文件上传可用 POST `/cloud` multipart 字段 `songFile`。 |
| 其他协议 | Last.fm 独立授权和 API（`auth.getToken`、`auth.getSession`、`track.updateNowPlaying`、`track.scrobble`）；流媒体用各服务器自有 HTTP 下载、播放和图像接口。 |

### 本项目网易云接口

浏览器通过 Axios 拦截器映射业务参数、编解码 XEAPI 并处理响应。下表中的路径是浏览器 Axios 客户端的调用路径。业务请求走同源 `/api/netease-proxy/xeapi/*`，密钥交换走固定的 `/api/netease-proxy/api/gorilla/anti/crawler/security/key/get` 路径。Next.js 通过原生 `fetch` 将请求中转到 `https://interface3.music.163.com`。浏览器与中转接口一起发布，确保协议路径与代理白名单匹配。[接口清单](netease-api-parity.md)

| 操作 | 本项目调用方式 |
| --- | --- |
| 加载歌单 | 每次加载调用一次 `/playlist/detail`，复用已返回的曲目。剩余 ID 每批最多 500 个，通过 `/song/detail` 查询，参数 `ids` 使用逗号分隔。每批对应一次 `/xeapi/v3/song/detail` 请求，浏览器按 `playlist.trackIds` 顺序组装曲目。通用歌曲详情复用该入口。 |
| 增删歌单曲目 | 调用 `/playlist/tracks` 时传 `pid`、`tracks` 和 `op`。首次响应被接受时保留 `{ status, body }`。首次收到上游数字 `code: 512` 时，浏览器在重试请求内重复曲目 ID 列表，只重试一次，并返回该次响应的状态和响应体。 |
| 导入云盘 | 读取 `/song/url/v1` 的文件元数据，调用 `/cloud/import/check` 时传 `md5`、`bitrate`（kbps）、`fileSize` 和可选的 `id`。校验成功后从 `data.songId` 取上游返回的歌曲 ID，再调用 `/cloud/import`，传 `songId`、`bitrate`、`song`、`fileType`，可选 `artist`、`album`。校验失败或缺少有效歌曲 ID 时停止导入。浏览器处理导入结果中的 `data.failed`。两次调用都要求会话包含非空的 `MUSIC_U`，缺失时浏览器按状态 401 处理。账号权限由网易云判断。目前仅通过测试桩验证写入流程。 |
| 网易云听歌打卡 | 达到播放阈值后依次调用 `/scrobble`，先传 `action=startplay`，成功后再传 `action=play`。两次都传 `id` 与 `sourceid`，`play` 另传整数秒 `time`。每次请求以 Android 设备信息发送一条 XEAPI 日志并返回上游结果。 |

## 本机持久化

上游将设置、搜索历史、主界面及播放状态、账号列表和当前歌曲保存于 localStorage，快捷键保存于独立状态。队列及原顺序、最近播放、云盘快照和收藏列表使用 IndexedDB/localForage，背景图片与媒体服务器也各有存储，临时列表请求可使用 sessionStorage。应用恢复应先加载持久状态再准备歌曲或自动重连。持久化配置需要可迁移，并隔离账号相关缓存与通用偏好。恢复后的播放按浏览器手势规则启动；临时错误和实际播放中的状态应重新计算。

## 验收场景

| 检查 | 通过条件 |
| --- | --- |
| 路由与小屏 | 每类路由可直达及刷新。搜索与详情回退时保持正确参数。访客进入私有页面可登录。桌面管理路由在 Web 无入口。手机宽度可操作搜索、队列、全屏播放器和设置。 |
| 登录 | QR 四种状态、关闭停止轮询、SMS 倒计时与错误、无效 Cookie、UID 只读可用、换号与退出后无残留账号可见。 |
| 主数据 | 公共和登录首页的推荐、搜索六类分页、发现筛选、歌单/专辑/歌手/视频/播客/百科详情、评论游标及空态以真实授权服务或明确的测试数据验证。 |
| 播放 | 普通音源、预览、播放错误、快速连续切歌、换音质及继续时间、切页不断歌、队列重排和去重、循环/随机、定时暂停、喜欢和 FM 模式切换、刷新恢复均可操作。用可播放音频检查进度和真实媒体事件。 |
| 歌词和媒体 | LRC/YRC/TTML 时间轴、翻译/音译切换、偏移、点击跳转、歌词获取失败、重载和快速换歌、视频播放与浏览器媒体键。 |
| 写操作 | 在专用测试账号验证新建/编辑/公开/删除歌单、批量增删/排序、收藏订阅、歌曲云盘导入/纠正/删除，读取服务端验证最终状态。 |
| 流媒体与外部服务 | 至少覆盖三种服务器协议的连接测试或明确契约桩，检查自动重连、服务器切换、浏览/播放和错误态；有授权时验证 Last.fm 授权、正在播放和播放上报。 |
| 浏览器下载和存储 | 下载返回可用文件名、扩展名与内容。移动菜单和批量入口都能操作。刷新后设置、队列、历史及服务器仍在；重置和清空分别产生预期结果。 |
