# SPlayer Web

SPlayer Web 是基于 Next.js App Router、TypeScript、TanStack Query 和 shadcn/ui Base UI 的浏览器音乐播放器。网页和同源 `/api/netease` 接口由同一个 Next.js Node.js 服务提供。接口处理器直接请求网易云音乐上游，接口行为基线见 [网易云 API 对照](docs/netease-api-parity.md)，页面功能范围见 [网页功能规格](docs/web-parity.md)。

## 本地启动

使用 Node.js 24 和 pnpm 12。运行以下命令，然后打开终端显示的地址。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

默认使用 3000 端口。可用 `pnpm dev --port 16815` 指定其他端口。需要登录的功能使用页面中的网易云登录入口。真实播放依赖上游返回浏览器可访问的音源地址，并受曲目权限、地区和账号状态影响。配置自建流媒体服务器时，服务器需要允许播放器站点跨域访问音源。

## 部署

在部署环境使用 Node.js 24 运行 Next.js 服务。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start --hostname 0.0.0.0 --port 3000
```

反向代理应将网页及 `/api/netease/*` 转发至同一个 Next.js 监听端口，保留路径和查询参数。Node.js 服务需要能访问网易云音乐上游，浏览器需要能访问上游返回的音源地址。部署目录需包含 `.next/`、`public/`、项目配置和运行依赖。生产环境使用 HTTPS 站点时，音源也须支持 HTTPS。

## 可选的 FFmpeg 音频转换

播放器默认使用浏览器原生音频。开启 FFmpeg 后，浏览器先下载整首歌曲并转为 FLAC，再交给原生播放器。首次启用时会从应用站点加载约 31 MB 的 WASM。音源必须可被浏览器通过 Fetch 读取。文件转换最多使用 20 秒，输入和输出分别限制在 24 MiB，超过限制或转换失败时直接尝试原始音源。

上游 FFmpeg 引擎支持一边下载一边解码，本项目使用单线程的完整文件转换。随构建提供的 `@ffmpeg/core@0.12.10` 使用 GPL-2.0-or-later，可在对应版本查看源代码和构建脚本。[ffmpeg.wasm v0.12.10](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v0.12.10)

## 验证

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

本机安装 Google Chrome 时，可直接运行浏览器验收。

```sh
PLAYWRIGHT_CHANNEL=chrome pnpm exec playwright test
```

也可执行 `pnpm exec playwright install chromium` 后运行 `pnpm exec playwright test`。浏览器测试会在 4179 端口启动独立的 Next.js 开发实例，在 HTTP 请求层提供固定的搜索结果、音源地址和测试音频，并由浏览器实际解码和播放。首次启动测试从空白浏览器状态开始，其他场景预先确认首次使用说明。可以用 `PLAYWRIGHT_BASE_URL` 指向已启动的开发或生产实例。验证真实服务时，打开播放器，搜索有权限的曲目并确认可播放。

## 对照上游

需要核对上游行为时，可在项目根目录执行以下命令。参考目录已加入 Git 忽略规则。

```sh
git clone --filter=blob:none --no-checkout https://github.com/ITManCHINA/SPlayer-Server.git .reference/SPlayer-Server
git -C .reference/SPlayer-Server checkout --detach 46dfcef46f78a8849323543e5b58ab1cdb96f645
```

网易云接口参考 SPlayer-Server 锁定的 Enhanced 4.40.1。发布源归档、校验值和各端点出处见 [网易云 API 对照](docs/netease-api-parity.md)。
