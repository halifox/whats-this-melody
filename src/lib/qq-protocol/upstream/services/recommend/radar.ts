import { QqApiError } from '../../protocol/errors';
import type { MusicuDescriptor } from '../../protocol/musicu';
import { type Dictionary, dictionaryOf, isDictionary } from '../../util/values';
import type { AuthSession } from '../auth/qrLogin';
import { diagnose, failureResult, type NewRouteResult, okResult } from './newRouteResult';
import { createSessionMusicuClient, type SessionMusicuOptions } from './sessionMusicu';

interface RadarData {
  entries: unknown[];
  hasMore: boolean;
}

const decode = (data: unknown): RadarData => {
  if (!isDictionary(data)) throw new QqApiError('invalid-response');
  const { VecSongs: entries, HasMore: hasMore } = data;
  if (entries !== null && entries !== undefined && !Array.isArray(entries))
    throw new QqApiError('invalid-response');
  return { entries: Array.isArray(entries) ? entries : [], hasMore: hasMore === true };
};

const radarSongs = (page: number): MusicuDescriptor<RadarData> => ({
  module: 'music.recommend.TrackRelationServer',
  method: 'GetRadarSong',
  param: { Page: page, ReqType: 0, FavSongs: [], EntranceSongs: [] },
  readOnly: true,
  operation: 'recommend.radar',
  decode,
});

/** 只交出有 mid 的完整曲目，原样不动；推荐理由的形状还没验过，先不给。 */
const toTrack = (entry: unknown): Dictionary | null => {
  const track = dictionaryOf(entry).Track;
  if (!isDictionary(track)) return null;
  return typeof track.mid === 'string' && track.mid.length > 0 ? track : null;
};

/**
 * 会话解不开时由宿主传 `null`，这里就匿名读；解得开但上游拒绝凭证时回 401，让前端清掉坏会话。
 * 上游给空列表回 422；给了条目却一首都读不出来回 502；`more` 只在上游明说 `HasMore: true` 时才是 true。
 */
export const radarResult = async (
  session: AuthSession | null,
  page: number,
  options: SessionMusicuOptions = {},
): Promise<NewRouteResult> => {
  try {
    const data = await createSessionMusicuClient(session, options).execute(radarSongs(page));
    if (!data.entries.length) throw new QqApiError('not-found');
    const songs = data.entries.map(toTrack).filter((item) => item !== null);
    if (!songs.length) throw new QqApiError('invalid-response');
    if (songs.length < data.entries.length)
      diagnose('get-radar', {
        status: 200,
        receivedEntries: data.entries.length,
        skippedEntries: data.entries.length - songs.length,
      });
    return okResult({ page, songs, more: data.hasMore });
  } catch (error) {
    return failureResult('get-radar', error);
  }
};
