export const agreementVersion = 'v2.0'

export function AgreementText() {
  return <ul className="flex list-disc flex-col gap-2 pl-5 text-sm text-muted-foreground">
    <li>音乐空间是一款浏览器音乐播放器。音乐、歌词、封面及评论由所连接的服务提供，请遵守服务条款并尊重版权。</li>
    <li>设置和登录信息保存在当前浏览器。仅在可信设备上登录，退出后可在设置中清除本地数据。</li>
    <li>播放和搜索会向内容服务发出请求。流媒体服务器与 Last.fm 仅在配置并启用后使用。</li>
  </ul>
}
