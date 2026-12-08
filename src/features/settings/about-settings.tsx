import packageJson from '../../../package.json'
import { AgreementText, agreementVersion } from './user-agreement'
import { ExternalLink } from 'lucide-react'
import { useId } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { settingTitle } from './settings-tabs'

type AboutLink = [name: string, href: string, detail?: string]

const referenceProjects: AboutLink[] = [
  ['SPlayer-Server', 'https://github.com/ITManCHINA/SPlayer-Server', '网页功能与交互的对照项目'],
  ['SPlayer-Next', 'https://github.com/SPlayer-Dev/SPlayer-Next', 'SPlayer 后续项目'],
  ['SPlayer', 'https://github.com/SPlayer-Dev/SPlayer', 'SPlayer-Server 的上游项目'],
  ['NeteaseCloudMusicApiEnhanced', 'https://github.com/NeteaseCloudMusicApiEnhanced/api-enhanced', '网易云 API 与请求协议参考 · MIT'],
  ['QQ Music API', 'https://github.com/yakult-green-tea/qq-music-api', 'QQ 音乐协议源码，纳入本仓库并适配 · MIT'],
  ['Rain120/qq-music-api', 'https://github.com/Rain120/qq-music-api', 'QQ Music API 的原始项目 · MIT'],
]

const openSourceLibraries: AboutLink[] = [
  ['Apple Music-like Lyrics（Lyric / TTML）', 'https://github.com/amll-dev/applemusic-like-lyrics', 'AGPL-3.0-only'],
  ['Axios', 'https://github.com/axios/axios', '网易云音乐和 QQ 音乐的 HTTP 请求 · MIT'],
  ['Base UI', 'https://base-ui.com/', 'MIT'],
  ['Class Variance Authority', 'https://github.com/joe-bell/cva', 'Apache-2.0'],
  ['cn', 'https://github.com/shadcn-ui/cn', 'MIT'],
  ['FFmpeg.wasm Core', 'https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v0.12.10', 'FFmpeg 单线程 WASM Core · GPL-2.0-or-later'],
  ['FFmpeg.wasm Worker', 'https://github.com/ffmpegwasm/ffmpeg.wasm', 'MIT'],
  ['Fuse.js', 'https://github.com/krisk/Fuse', '曲目列表的本地模糊搜索 · Apache-2.0'],
  ['Inter 字体', 'https://fontsource.org/fonts/inter', 'OFL-1.1'],
  ['js-md5', 'https://github.com/emn178/js-md5', 'MIT'],
  ['Lucide React', 'https://lucide.dev/', 'ISC · 部分图标为 MIT'],
  ['Next.js', 'https://nextjs.org/', 'MIT'],
  ['noble-ciphers', 'https://github.com/paulmillr/noble-ciphers', 'MIT'],
  ['nuqs', 'https://nuqs.dev/', 'MIT'],
  ['OpenCC JS', 'https://github.com/nk2028/opencc-js', 'MIT AND Apache-2.0'],
  ['OpenNext for Cloudflare', 'https://github.com/opennextjs/opennextjs-cloudflare', 'MIT'],
  ['qrcode.react', 'https://github.com/zpao/qrcode.react', '网易云音乐登录二维码渲染 · ISC'],
  ['React / React DOM', 'https://react.dev/', 'MIT'],
  ['shadcn/ui', 'https://ui.shadcn.com/', 'MIT'],
  ['Tailwind CSS', 'https://tailwindcss.com/', 'MIT'],
  ['TanStack Form', 'https://tanstack.com/form', 'MIT'],
  ['TanStack Query', 'https://tanstack.com/query', '曲库与账号数据的查询和缓存 · MIT'],
  ['tw-animate-css', 'https://github.com/Wombosvideo/tw-animate-css', 'MIT'],
  ['Zod', 'https://zod.dev/', '本地数据校验，包含 QQ 音乐会话 · MIT'],
  ['Zustand', 'https://github.com/pmndrs/zustand', 'MIT'],
]

function AboutLinkCard({ title, links }: { title: string; links: AboutLink[] }) {
  const headingId = useId()

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle id={headingId} role="heading" aria-level={2}>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ItemGroup aria-labelledby={headingId} className={links.length > 1 ? 'md:grid md:grid-cols-2' : undefined}>
          {links.map(([name, href, detail]) => (
            <div key={href} role="listitem">
              <Item size="sm" variant="outline" className="h-full" render={<a href={href} target="_blank" rel="noopener noreferrer" />}>
                <ItemContent className="min-w-0">
                  <ItemTitle className="max-w-full wrap-anywhere">{name}</ItemTitle>
                  {detail && <ItemDescription>{detail}</ItemDescription>}
                </ItemContent>
                <ItemActions><ExternalLink size={16} aria-hidden="true" /></ItemActions>
              </Item>
            </div>
          ))}
        </ItemGroup>
      </CardContent>
    </Card>
  )
}

export function AboutSettings() {
  return (
    <>
      <Card size="sm">
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>版本与运行环境</CardTitle>
          <CardDescription>版本 {packageJson.version} · Web</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt>运行环境</dt><dd className="text-muted-foreground">浏览器</dd>
            <dt>Next.js</dt><dd className="text-muted-foreground">{packageJson.dependencies.next}</dd>
            <dt>React</dt><dd className="text-muted-foreground">{packageJson.dependencies.react}</dd>
          </dl>
        </CardContent>
      </Card>
      <AboutLinkCard title={settingTitle('about-app')} links={[
        ['网易云音乐', 'https://music.163.com/'],
        ['QQ 音乐', 'https://y.qq.com/'],
      ]} />
      <AboutLinkCard title="贡献者与项目" links={[
        ['SPlayer-Server 贡献者', 'https://github.com/ITManCHINA/SPlayer-Server/graphs/contributors'],
        ['SPlayer 贡献者', 'https://github.com/SPlayer-Dev/SPlayer/graphs/contributors'],
      ]} />
      <AboutLinkCard title="参考项目与协议来源" links={referenceProjects} />
      <AboutLinkCard title="开源库" links={openSourceLibraries} />
      <Card size="sm">
        <CardHeader><CardTitle role="heading" aria-level={2}>使用协议 {agreementVersion}</CardTitle></CardHeader>
        <CardContent><AgreementText /></CardContent>
      </Card>
    </>
  )
}
