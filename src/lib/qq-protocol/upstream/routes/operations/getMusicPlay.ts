import type { OperationHandler } from './types';

const loginRequired = { status: 401, headers: {}, body: { code: 401, message: 'Login required' } };

export const getMusicPlay: OperationHandler = async (request) => {
  const songmid = request.params.songmid;
  if (!songmid) return { status: 400, headers: {}, body: { data: { message: 'no songmid' } } };
  if (!request.token) return loginRequired;

  const quality = String(request.queryRaw('quality') ?? '128');
  const rawMediaId = request.queryRaw('mediaId');
  const mediaId = typeof rawMediaId === 'string' ? rawMediaId : undefined;
  const preview = ['1', 'true'].includes(String(request.queryRaw('preview') ?? ''));
  const service = await request.service();
  const playUrl = await service.getMusicPlay(request.token, songmid, quality, mediaId, preview ? { preview } : undefined);
  return playUrl ? { status: 200, headers: {}, body: { data: { playUrl } } } : loginRequired;
};
