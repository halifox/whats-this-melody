# SPlayer Web

SPlayer Web 是基于 React、TypeScript、Vite、TanStack Query 和 shadcn/ui Base UI 的浏览器音乐播放器。网易云音乐接口由独立 API 服务提供。上游行为基线和功能范围见 [网页功能规格](docs/web-parity.md)。

## 本地启动

使用 Node.js 24 和 pnpm 12。先安装锁定的依赖。

```sh
pnpm install --frozen-lockfile
cp .env.example .env.local
```

启动已有的网易云音乐 API 服务，或在单独的终端启动基线使用的独立 API。

```sh
PORT=3000 pnpm dlx @neteasecloudmusicapienhanced/api@4.40.1
```

在 `.env.local` 中将 `VITE_NETEASE_PROXY_TARGET` 指向该服务。

```dotenv
VITE_API_URL=/api/netease
VITE_NETEASE_PROXY_TARGET=http://127.0.0.1:3000
```

```sh
pnpm dev
```

按终端输出打开 Vite 地址。代理会在转发时去掉 `/api/netease` 前缀。真实播放依赖上游返回浏览器可访问的音源地址。曲目权限、地区、账号状态和 API 服务配置都会影响可用音源。需要登录的功能通过页面提供的登录入口使用账号会话。流媒体服务器需要浏览器可直接访问，并允许播放器站点跨域请求。

## 部署

```sh
pnpm build
```

将 `dist/` 发布到静态服务器。对前端页面路径回退到 `index.html`，使直接访问及刷新详情页时仍可进入应用。生产环境的 API 路由由部署平台负责。默认情况下，将 `/api/netease/*` 反向代理到网易云 API 服务的 `/*`，保留请求参数。下面是 Nginx 配置片段。

```nginx
location ^~ /api/netease/ {
    proxy_pass http://127.0.0.1:3000/;
}

location / {
    try_files $uri $uri/ /index.html;
}
```

也可以在构建前设置 `VITE_API_URL=https://api.example.com`，由浏览器直接请求 API。跨域部署需要在 API 服务配置播放器站点的 CORS 来源及凭据支持。HTTPS 页面使用 HTTPS API 和音源。以 `VITE_` 开头的值会暴露给浏览器，应只填公开配置。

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

也可执行 `pnpm exec playwright install chromium` 后运行 `pnpm exec playwright test`。浏览器测试会启动独立的 Vite 实例，在 HTTP 请求层提供固定的搜索结果、音源地址和测试音频，并由浏览器实际解码和播放。首次启动测试从空白浏览器状态开始，其他场景预先确认首次使用说明。验证真实服务时，按本地启动步骤连接 API，搜索有权限的曲目并确认可播放。

## 对照上游

需要核对上游行为时，可在项目根目录执行以下命令。参考目录已加入 Git 忽略规则。

```sh
git clone --filter=blob:none --no-checkout https://github.com/ITManCHINA/SPlayer-Server.git .reference/SPlayer-Server
git -C .reference/SPlayer-Server checkout --detach 46dfcef46f78a8849323543e5b58ab1cdb96f645
```
