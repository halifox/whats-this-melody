<div align="center">

# 这是什么旋律？

一个开源 Web 音乐播放器。打开浏览器即可使用网易云音乐、QQ 音乐，或连接自己的音乐服务器。

[![Next.js](https://img.shields.io/badge/Next.js-000000)](#技术栈)
[![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-18181B)](#技术栈)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-lightgrey)](LICENSE)

[在线体验](https://whats-this-melody.halifox.workers.dev/) · [功能](#功能概览) · [界面预览](#界面预览) · [本地运行](#本地运行) · [自行部署](#自行部署) · [参与贡献](#参与贡献)

</div>

> [!IMPORTANT]
> 本项目面向希望免装官方客户端、直接在线听歌的用户，是一个独立的第三方播放器。VIP 曲目、会员音质和其他受限内容均按对应平台的账号权限与版权规则提供。项目的功能范围不包括绕过或破解 VIP 曲目、解锁会员音质或规避平台访问限制的方法。

## 快速体验

打开 [云朵（网易云音乐）](https://whats-this-melody.halifox.workers.dev/wyy) 或 [企鹅（QQ 音乐）](https://whats-this-melody.halifox.workers.dev/qq)。左上角可以切换平台，两边共用播放器、播放队列和界面设置，各自使用自己的账号和曲库。直接打开站点根路径 `/` 时，浏览器会回到上次使用的平台，首次默认进入云朵。

1. 游客可以浏览公开推荐、歌单、排行榜和搜索结果。点击空白搜索框可查看当前平台的前 20 条热搜，输入关键词可获取搜索建议。
2. 点击左下角的「登录」可访问当前平台的每日推荐、私人漫游、收藏、歌单和云盘，也可从需要登录的页面打开登录窗口。企鹅歌曲取播放地址需要有效的 QQ 音乐会话。
3. 点击底栏曲目信息可展开播放器，查看歌词、切换音质或调整播放选项。点击播放队列可打开当前平台的队列页面。

## 功能概览

### 两个平台分别提供什么

| 功能 | 云朵 · 网易云音乐 | 企鹅 · QQ 音乐 |
| --- | --- | --- |
| 发现音乐 | 为我推荐、雷达歌单、歌单广场、排行榜、最新音乐、歌手、MV、播客电台 | 为我推荐、歌单广场、排行榜、新歌新碟、歌手、MV |
| 搜索与详情 | 搜索歌曲、专辑、歌手、歌单、MV 和播客。可查看歌曲百科和可用乐谱 | 搜索歌曲、专辑、歌手和歌单。可查看歌曲、专辑、歌手、歌单、排行榜和 MV 详情 |
| 登录 | 扫码、手机号验证码、Cookie。UID 可用于浏览公开歌单。支持添加和切换账号 | 手机 QQ 或微信扫码。可在「设置 → 管理企鹅账号」查看会员状态、续期凭证和设置默认播放音质 |
| 个人推荐 | 每日推荐、私人漫游、心动模式 | 每日推荐、私人漫游 |
| 喜欢与收藏 | 喜欢歌曲，收藏歌单、专辑、歌手、MV 和播客 | 喜欢歌曲，收藏歌单和专辑 |
| 自建歌单 | 创建、编辑、删除歌单，调整曲目顺序，单首或批量增删曲目 | 创建、改名、删除歌单，单首或批量增删曲目 |
| 我的云盘 | 浏览和播放曲目，导入可匹配的平台曲目，纠正匹配或移除曲目 | 浏览云盘，播放可用曲目，查看仅可读取的文件 |
| 评论 | 浏览评论，按可用方式筛选、排序和互动 | 浏览支持资源的评论 |

平台提供的具体曲目、试听片段和可选音质会随账号权限、地区及上游响应而变化。移动端和桌面端使用相同的站点和账号流程。

### 播放器与歌词

- **队列与播放控制**　支持顺序、随机、列表循环和单曲循环。队列可拖动排序、移除曲目并定位当前歌曲。支持最近播放、刷新后恢复队列和进度、定时暂停及播完当前歌曲再暂停。
- **音质与声音**　播放时可切换上游实际提供的音质。支持变速、A–B 段落循环、均衡器、ReplayGain 和曲目淡入淡出。可用选项取决于音源和浏览器。
- **滚动歌词**　展开播放器可查看同步歌词并点击歌词跳转。网易云音源可使用 LRC、YRC 和在线 TTML，QQ 音源使用 QQ 音乐返回的歌词。逐字、翻译和音译取决于歌词数据。支持逐曲调整时间偏移和设置歌词外观。
- **曲目操作**　歌曲和歌单可分享链接。支持在适用列表批量加入队列、添加到歌单、导出 CSV，以及通过浏览器保存上游提供的可下载音频。
- **界面与快捷键**　支持深色、浅色和跟随系统，侧栏、封面、播放器背景和歌词样式可配置。按 `/` 聚焦搜索，`P` 展开播放器，`L` 打开队列。浏览器支持时可用系统媒体控件。

### 自建音乐库与播放记录同步

- **自建音乐库**　在「设置 → 网络」连接 Navidrome、Subsonic、OpenSubsonic、Jellyfin 或 Emby。连接后可在云朵的「流媒体」入口浏览服务器曲库，并使用站内播放器播放。浏览器需要能够访问服务器，服务器需允许本网站跨域访问。
- **播放记录**　可选择启用网易云听歌打卡。Last.fm 集成可在授权后同步正在播放的曲目和播放记录。

## 界面预览

<div align="center">
  <img src="screenshots/desktop-home.webp" alt="云朵桌面首页，深色主题" width="73%" />
  <img src="screenshots/mobile-toplists.webp" alt="企鹅手机排行榜，深色主题" width="23%" />
</div>

## 本地运行

建议使用 Node.js 24。pnpm 版本以 `package.json` 的 `packageManager` 为准，当前为 `12.18.0`。默认配置包含两个平台的同源转发，运行环境需能够访问对应的上游服务。[项目清单](package.json) · [环境变量示例](.env.example)

```bash
git clone https://github.com/halifox/whats-this-melody.git
cd whats-this-melody
pnpm install --frozen-lockfile
pnpm dev
```

打开 [http://localhost:3000/](http://localhost:3000/)。如需更改开发端口，可运行 `pnpm dev --port 16815`。

## 自行部署

### Node.js

安装依赖后，在仓库根目录构建并启动 Next.js 生产服务。

```bash
pnpm build --webpack
pnpm start --hostname 0.0.0.0 --port 3000
```

使用反向代理时，把页面、静态资源以及 `/api/netease-proxy/*`、`/api/qq-proxy/*` 转发到同一个 Next.js 服务，并保留请求路径、请求体和相关请求响应头。站点使用 HTTPS 时，浏览器访问的音源和自建音乐服务器也应支持 HTTPS。

### Cloudflare Workers

用 OpenNext 构建，再在 Wrangler 的本地 Workers 环境中预览。

```bash
NEXT_PRIVATE_STANDALONE=true pnpm build --webpack
pnpm build:workers --skipNextBuild
pnpm preview:workers
```

打开 [http://127.0.0.1:8080/](http://127.0.0.1:8080/)。Workers 预览从 `.open-next/` 读取构建产物，更新代码后需重新构建。

部署到自己的 Cloudflare 账号时，在 Wrangler 配置中设置 Worker 名称，然后执行部署命令。[Wrangler 配置](wrangler.jsonc) · [OpenNext Cloudflare 文档](https://opennext.js.org/cloudflare/get-started)

```bash
pnpm exec wrangler login
pnpm exec wrangler deploy --keep-vars
```

## 数据与隐私

- 平台选择、主题、搜索历史、播放队列、最近播放、账号会话和自建服务器设置保存在当前浏览器中。自定义背景文件存储在浏览器的 IndexedDB。账号中的歌单、收藏和云盘由相应音乐平台管理。
- 搜索、推荐和账号操作经站点同源代理发送到对应平台。浏览器直接访问音源、封面、自建服务器和已启用的在线歌词源。开启 Last.fm 后，播放信息也会发送给 Last.fm。
- 可在「设置 → 常规 → 清除数据」删除浏览器保存的账号、设置和历史记录。分享截图、日志或 Issue 前，请移除 Cookie、令牌和私有服务器凭据。

## 技术栈

| 层次 | 实现 |
| --- | --- |
| Web 与界面 | Next.js App Router、React、TypeScript、shadcn/ui、Base UI、Tailwind CSS |
| 请求与状态 | Axios、TanStack Query、Zustand，浏览器组装协议请求，Next.js 路由校验目标并转发 |
| 音频与歌词 | 浏览器音频和 Web Audio、可选 FFmpeg.wasm 解码、Apple Music-like Lyrics |
| 构建与测试 | Next.js、OpenNext、Wrangler、Vitest、Playwright |

主要入口见 [页面与代理路由](src/app)、[按功能组织的应用代码](src/features) 和 [浏览器回归测试](tests/e2e)。技术资料包括 [网页功能规格](docs/web-parity.md)、[网易云 API 对照](docs/netease-api-parity.md) 和 [QQ 音乐社区 API 调研](docs/qq-music-api-coverage.md)。

## 参与贡献

欢迎提交问题、功能建议和 Pull Request。反馈时请附上平台、页面地址、浏览器版本、复现步骤和实际结果。[提交 Issue](https://github.com/halifox/whats-this-melody/issues)

提交前可运行以下检查。

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build --webpack
```

可安装 Playwright Chromium，或使用本机 Chrome。若要完整验证 Workers 路由，先按上文启动 Workers 预览，然后运行浏览器测试。

```bash
pnpm exec playwright install chromium
PLAYWRIGHT_BASE_URL=http://127.0.0.1:8080 pnpm exec playwright test
```

使用已安装的 Google Chrome 时，在测试命令前加上 `PLAYWRIGHT_CHANNEL=chrome`。

## 许可证与致谢

项目源码采用 GNU Affero General Public License v3.0（`AGPL-3.0-only`）。第三方代码与依赖适用各自的许可证。音乐、歌词、封面和品牌的权利归各自权利人所有。[项目许可证](LICENSE) · [依赖清单](package.json)

- 本项目起源于我想在浏览器里使用网易云音乐的日常需求。感谢 SPlayer 的开发者、维护者和贡献者为界面与播放交互提供灵感，也感谢 SPlayer-Server 提供网页端参考。[SPlayer](https://github.com/SPlayer-Dev/SPlayer) · [SPlayer-Server](https://github.com/ITManCHINA/SPlayer-Server)
- 网易云协议适配参考 NeteaseCloudMusicApiEnhanced，相关源码保留 MIT 许可证。[上游项目](https://github.com/NeteaseCloudMusicApiEnhanced/api-enhanced) · [协议源码许可证](src/features/netease/protocol/LICENSE)
- QQ 音乐协议适配源自 Rain120 发起的 QQ Music API 和 yakult-green-tea 维护的版本。适配源码与上游致谢一同保存在仓库中。[QQ Music API](https://github.com/yakult-green-tea/qq-music-api) · [Rain120 原始项目](https://github.com/Rain120/qq-music-api) · [源码来源与贡献](src/features/qq/protocol/upstream/ATTRIBUTION.md) · [协议源码许可证](src/features/qq/protocol/upstream/LICENSE)
- 感谢 Apple Music-like Lyrics、shadcn/ui 和 Base UI 等项目的贡献者。可通过应用「设置 → 关于」查看开源库及许可信息。[Apple Music-like Lyrics](https://github.com/amll-dev/applemusic-like-lyrics) · [shadcn/ui](https://ui.shadcn.com/) · [Base UI](https://base-ui.com/)
