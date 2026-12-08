import { guessYouLikeResult } from '../../services/recommend/guessYouLike';
import { personalFmResult } from '../../services/recommend/personalFm';
import { recommendPlaylistsLimitOf, recommendPlaylistsResult } from '../../services/recommend/recommendPlaylists';
import { optionalSession, rawQuery, requiredSession } from './requestValues';
import type { OperationHandler } from './types';

export const getGuessYouLike: OperationHandler = async (request) =>
  guessYouLikeResult(await requiredSession(request));

export const getPersonalFm: OperationHandler = async (request) =>
  personalFmResult(await requiredSession(request), rawQuery(request, 'page'));

export const getRecommendPlaylists: OperationHandler = async (request) =>
  recommendPlaylistsResult(
    await optionalSession(request),
    recommendPlaylistsLimitOf(rawQuery(request, 'limit')),
  );
