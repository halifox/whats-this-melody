<div align="center">

# 这是什么旋律?

一款参考 SPlayer 的网易云音乐与 QQ 音乐第三方播放器，使用 shadcn/ui 构建，在浏览器中运行。

[![Built with Next.js](https://img.shields.io/badge/built%20with-Next.js-000000)](#从源码运行与构建)
[![UI: shadcn/ui](https://img.shields.io/badge/UI-shadcn%2Fui-18181B)](#技术栈)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-lightgrey)](LICENSE)

[功能](#功能概览) · [预览](#界面预览) · [运行](#从源码运行与构建) · [部署](#部署) · [数据与隐私](#数据与隐私)

</div>

---

> [!IMPORTANT]
> 本项目为第三方播放器，与网易云音乐、QQ 音乐及其运营方无隶属、合作或授权关系。

## 项目缘起

我想在浏览器里听网易云音乐，省去安装官方客户端的步骤。试过官方网页版后，我发现它的功能删减太多，基本没法当作日常播放器用。

找替代方案时，我发现了 SPlayer，也很喜欢它的布局和播放交互，但原仓库后来归档了。于是我参考 SPlayer 的网页端体验，用 shadcn/ui 实现了这个纯 Web 播放器。

SPlayer 原仓库 [https://github.com/SPlayer-Dev/SPlayer](https://github.com/SPlayer-Dev/SPlayer)

## 功能概览

- 浏览推荐歌单、排行榜、歌手、新碟和播客，搜索单曲、歌单、歌手、专辑、MV 和播客。
- 查看歌单、专辑和歌手详情，将曲目加入播放队列，切换随机或循环播放，查看最近播放记录。
- 展开播放器查看随进度滚动的歌词，支持逐行、逐字、翻译和音译，并可调整歌词时间偏移。支持 LRC、YRC 和 TTML 格式。
- 登录网易云音乐后，访问每日推荐、个人 FM、喜欢的音乐、收藏歌单和云盘，并管理自己创建的歌单。
- 在左上角切换至 QQ 音乐，浏览音乐馆、搜索、看 MV，并访问每日 30 首、私人 FM 和账号收藏。
- 连接 Navidrome 等兼容 Subsonic 的媒体服务器，或 Jellyfin、Emby，浏览和播放自建音乐库。
- 适配桌面和移动浏览器，支持浅色、深色及跟随系统外观。

## 界面预览

<div align="center">
  <img src="screenshots/desktop-home.webp" alt="桌面浏览器中的播放器首页" width="73%" />
  <img src="screenshots/mobile-toplists.webp" alt="移动浏览器中的音乐排行榜" width="23%" />
</div>

## 使用说明与限制

- 未登录时可浏览公开推荐、榜单和搜索结果。访问个人歌单、收藏和云盘等账号数据时，可在页面内登录网易云音乐。
- 音源由网易云音乐或配置的媒体服务器提供。可播放的曲目和音质受账号权限、地区、上游服务和浏览器支持的音频格式影响。
- 播放网易云音乐时，站点服务端需要能访问网易云音乐接口，浏览器需要能访问返回的音源地址。使用自建媒体库时，媒体服务器需要允许播放器站点跨域访问。

## 从源码运行与构建

### 环境要求

- Node.js 24
- pnpm 12.18.0，以 [package.json](package.json) 的 `packageManager` 为准
- 访问音乐服务和音源所需的网络连接

### 本地运行

在仓库根目录执行以下命令。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

启动后打开 [云朵](http://localhost:3000/wyy) 或 [企鹅](http://localhost:3000/qq)。可通过 `pnpm dev --port 16815` 指定其他端口。

### QQ 音乐

左上角可切换平台。云朵（网易云音乐）的页面位于 `/wyy/*`，企鹅（QQ 音乐）的页面位于 `/qq/*`。打开 `/` 会进入此浏览器上次使用的平台，首次访问默认进入云朵。

- 网页用 Axios 组装并发送 QQ 音乐请求，Next.js 的 `/api/qq-proxy/*` 校验目标后转发请求和响应。公开曲库支持匿名浏览。
- 取歌曲播放地址需要登录。手机 QQ 和微信扫码可直接使用，QQ 会话保存在当前浏览器中。

查看 [QQ 音乐 API 调研与功能范围](docs/qq-music-api-coverage.md)。

### 技术栈

- **Web 框架** — Next.js App Router、React、TypeScript
- **界面组件** — shadcn/ui、Base UI、Tailwind CSS
- **数据请求与状态管理** — Axios、TanStack Query、Zustand
- **歌词处理** — Apple Music-like Lyrics
- **构建与部署** — Next.js、OpenNext、Wrangler

## 部署

### Node.js 服务

安装依赖后，在仓库根目录构建并启动生产服务。

```bash
pnpm build
pnpm start --hostname 0.0.0.0 --port 3000
```

配置反向代理时，将页面和 `/api/netease-proxy/*` 转发到同一个 Next.js 服务，保留请求路径、POST 请求体和相关请求及响应头。通过 HTTPS 提供播放器时，音源也应支持 HTTPS。

### Cloudflare Workers 本地预览

用 OpenNext 构建应用，再在 Wrangler 的本地 Workers 环境中运行。

```bash
pnpm build:workers
pnpm preview:workers
```

构建产物位于 `.open-next/`，可预览 [云朵](http://127.0.0.1:8080/wyy) 或 [企鹅](http://127.0.0.1:8080/qq)。修改代码后需重新构建。[OpenNext Cloudflare 文档](https://opennext.js.org/cloudflare/get-started)

## 数据与隐私

### 浏览器存储

播放器偏好、播放队列、最近播放、搜索历史、网易云音乐和 QQ 音乐登录会话以及已配置的媒体服务器信息保存在当前浏览器中。自定义背景文件也保存在本地。音乐账号中的歌单、收藏和云盘由对应的平台管理，通过对应的服务读取或更新。

可通过 **设置 → 通用 → 清除数据** 删除当前站点保存在浏览器中的账号信息、设置和历史，并重新加载页面。

### 网络请求

搜索、推荐和账号操作通过本站的同源代理发送到对应的音乐平台。相关请求会携带搜索词、资源标识或会话凭据。浏览器直接访问音源、封面和已配置的媒体服务器。使用在线 TTML 歌词时，浏览器会向对应歌词服务请求曲目歌词。

启用并授权 Last.fm 后，播放器可根据设置向 Last.fm 发送曲名、艺人和播放记录。提交 Issue 或分享日志前，请移除 Cookie、访问令牌、私有服务器地址及其他个人信息。

## 许可证与第三方内容

本项目源代码遵循 GNU Affero General Public License v3.0，SPDX 标识为 `AGPL-3.0-only`。第三方依赖适用各自的许可证，完整依赖见项目清单。[项目许可证](LICENSE) · [package.json](package.json)

### 协议源码

- 网易云音乐的协议适配代码源自 NeteaseCloudMusicApiEnhanced。[上游项目](https://github.com/NeteaseCloudMusicApiEnhanced/api-enhanced) · [仓库内 MIT 许可证](src/features/netease/protocol/LICENSE)
- QQ 音乐的协议代码源自 yakult-green-tea 维护的 QQ Music API，上游发布包名为 `@yakult-green-tea/qq-music-api`，原始项目由 Rain120 开发。本应用从仓库内 `src/features/qq/protocol/upstream/` 的适配源码构建这部分代码。[上游项目](https://github.com/yakult-green-tea/qq-music-api) · [Rain120 原始项目](https://github.com/Rain120/qq-music-api) · [来源与贡献记录](src/features/qq/protocol/upstream/ATTRIBUTION.md) · [仓库内 MIT 许可证](src/features/qq/protocol/upstream/LICENSE)

### 相关开源依赖

| 开源库 | 用途 | 许可证 |
| --- | --- | --- |
| [Axios](https://github.com/axios/axios) | 发起网易云音乐和 QQ 音乐的 HTTP 请求 | MIT |
| [TanStack Query](https://tanstack.com/query) | 查询和缓存曲库与账号数据 | MIT |
| [Zod](https://zod.dev/) | 校验本地数据，包括 QQ 音乐会话 | MIT |
| [qrcode.react](https://github.com/zpao/qrcode.react) | 渲染网易云音乐登录二维码 | ISC |
| [Fuse.js](https://github.com/krisk/Fuse) | 按歌名、别名、歌手和专辑在曲目列表中模糊搜索 | Apache-2.0 |

项目许可证仅适用于相应代码。音乐、歌词、封面以及相关品牌的权利归各自权利人所有。

## 致谢

- 感谢 SPlayer 的开发者、维护者和贡献者。是你们的作品让我找到了一种喜欢的听歌方式，也给了这个 Web 播放器明确的设计起点。[SPlayer](https://github.com/SPlayer-Dev/SPlayer)
- 感谢 SPlayer-Server 和 NeteaseCloudMusicApiEnhanced 的贡献者。网页端行为和网易云音乐接口实现参考了这两个项目。[SPlayer-Server](https://github.com/ITManCHINA/SPlayer-Server) · [NeteaseCloudMusicApiEnhanced](https://github.com/NeteaseCloudMusicApiEnhanced/api-enhanced)
- 感谢 Rain120、yakult-green-tea 和 QQ Music API 的贡献者提供 QQ 音乐协议实现与文档。[QQ Music API](https://github.com/yakult-green-tea/qq-music-api)
- 感谢 Apple Music-like Lyrics 的贡献者提供歌词解析与格式处理库。[Apple Music-like Lyrics](https://github.com/amll-dev/applemusic-like-lyrics)

## 参与贡献

欢迎提交 Issue、改进建议和 Pull Request。反馈问题时，请提供浏览器版本、操作系统、复现步骤和实际结果。

提交代码前可运行以下检查。

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

浏览器测试可用 `pnpm exec playwright install chromium` 安装 Chromium，再执行 `pnpm exec playwright test`。已安装 Google Chrome 时，也可运行 `PLAYWRIGHT_CHANNEL=chrome pnpm exec playwright test`。

涉及页面交互或网易云音乐接口的改动，可查阅仓库内的对照资料。[网页功能规格](docs/web-parity.md) · [网易云 API 对照](docs/netease-api-parity.md)
