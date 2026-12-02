# SPlayer Web

SPlayer Web 是基于 Next.js App Router、TypeScript、TanStack Query 和 shadcn/ui Base UI 的浏览器音乐播放器。浏览器通过 Axios 拦截器映射网易云音乐接口，并以 XEAPI 编解码业务请求与响应。同源 `/api/netease-proxy` 通过 Next.js 原生 `fetch` 将白名单内的 `/xeapi/*` 请求和固定密钥交换请求中转到 `https://interface3.music.163.com`。接口行为和页面范围分别见 [网易云 API 对照](docs/netease-api-parity.md) 和 [网页功能规格](docs/web-parity.md)。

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

反向代理应将网页及 `/api/netease-proxy/*` 转发至同一个 Next.js 监听端口，保留中转请求的路径、POST 请求体及请求和响应头。服务需要能访问 `https://interface3.music.163.com`，浏览器需要能访问上游返回的音源地址。部署目录需包含 `.next/`、项目配置和运行依赖。生产环境使用 HTTPS 站点时，音源也须支持 HTTPS。

## Cloudflare Workers 本地预览

使用同一份 Next.js 应用构建 OpenNext 产物，并在 Wrangler 的本地 Workers 运行时启动。安装依赖后执行以下命令，打开 [http://127.0.0.1:16818](http://127.0.0.1:16818)。

```sh
pnpm build:workers
pnpm preview:workers
```

修改代码后重新构建，再启动预览。运行所需的网页和静态资源位于 `.open-next/`。本地预览无需 Cloudflare 账号，网易云接口仍需能访问上游。[OpenNext Cloudflare 文档](https://opennext.js.org/cloudflare/get-started)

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

也可执行 `pnpm exec playwright install chromium` 后运行 `pnpm exec playwright test`。浏览器测试会在 4179 端口启动独立的 Next.js 开发实例，在 HTTP 请求层验证 XEAPI 加密请求，并提供固定的搜索结果、音源地址和测试音频。浏览器会实际解码和播放测试音频。首次启动测试从空白浏览器状态开始，其他场景预先确认首次使用说明。可以用 `PLAYWRIGHT_BASE_URL` 指向已启动的开发或生产实例。验证真实服务时，打开播放器，搜索有权限的曲目并确认可播放。

## 对照上游

需要核对上游行为时，可在项目根目录执行以下命令。参考目录已加入 Git 忽略规则。

```sh
git clone --filter=blob:none --no-checkout https://github.com/ITManCHINA/SPlayer-Server.git .reference/SPlayer-Server
git -C .reference/SPlayer-Server checkout --detach 46dfcef46f78a8849323543e5b58ab1cdb96f645
```

网易云接口参考 SPlayer-Server 锁定的 Enhanced 4.40.1。发布源归档、校验值和各端点出处见 [网易云 API 对照](docs/netease-api-parity.md)。

## 歌词格式依赖

LRC、YRC 解析及 LRC 导出使用 `@applemusic-like-lyrics/lyric`，TTML 解析使用 `@applemusic-like-lyrics/ttml`。两个依赖按 AGPL-3.0-only 发布。源码和许可证见 [Apple Music-like Lyrics](https://github.com/amll-dev/applemusic-like-lyrics)。
