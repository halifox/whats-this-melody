import { dictionaryOf, isAbortError } from '../../util/values';
import type { AuthHttpClient } from './httpClient';
import { createPtloginQr, exchangePtloginCredential, type PtloginFetch, pollPtloginQr } from './ptlogin';
import { logWechatQr } from './qrDiagnostics';
import { qrFailureDetailsOf } from './qrFailures';
import { type QrChannelDriver, type QrSessionRecord } from './qrTypes';
import { createWechatQr, eventForWechatStatus, fetchWechatQrImage, pollWechatQr, WECHAT_STATUS } from './wechatLogin';

export const createWechatQrDriver = (options: {
  http: (session: QrSessionRecord) => AuthHttpClient;
}): QrChannelDriver => ({
  mode: 'pull',
  createQr: async (session, signal) => {
    // A session reconstructed from a sealed `unikey` already carries the `uuid` a previous
    // invocation obtained — sealing the image itself would have meant sealing tens of KB of
    // base64 PNG into every `unikey`. Reusing it here, rather than calling `createWechatQr`
    // again, is what keeps this call from minting a second, different WeChat QR under the same
    // `unikey`; only the image is re-fetched.
    if (session.identifier) {
      return {
        identifier: session.identifier,
        imageUrl: await fetchWechatQrImage(options.http(session), session.identifier, { signal }),
      };
    }
    const qr = await createWechatQr(options.http(session), { signal });
    return { identifier: qr.identifier, imageUrl: qr.imageUrl };
  },
  advance: async (session, budgetMs, signal) => {
    if (!session.identifier) return [];
    const startedAt = Date.now();
    try {
      // A serverless check rebuilds the session as `waiting`, so only a runtime that kept the
      // scan sends the cursor; without it the request is exactly what it was before.
      const status = await pollWechatQr(options.http(session), session.identifier, {
        budgetMs,
        signal,
        last: session.state === 'scanned' ? WECHAT_STATUS.scanned : undefined,
      });
      const event = eventForWechatStatus(status);
      logWechatQr(session, 'poll', {
        outcome: 'status',
        upstreamCode: status.upstreamCode,
        durationMs: Math.max(0, Date.now() - startedAt),
        budgetMs,
      });
      return [event];
    } catch (error) {
      // The budget elapsing is the normal outcome of a long poll that saw no state change, so it
      // reports "nothing happened" rather than an upstream failure. A caller-driven abort is a
      // real cancellation and stays an error.
      if (isAbortError(error) && signal?.aborted !== true) {
        logWechatQr(session, 'poll', {
          outcome: 'budget-expired',
          durationMs: Math.max(0, Date.now() - startedAt),
          budgetMs,
        });
        return [];
      }
      const failure = qrFailureDetailsOf(error, 'qr-poll', 'wechat');
      logWechatQr(session, 'poll', {
        outcome: 'error',
        durationMs: Math.max(0, Date.now() - startedAt),
        budgetMs,
        failureReason: failure.failureReason,
        upstreamCode: failure.upstreamCode,
        upstreamHttpStatus: failure.upstreamHttpStatus,
      });
      throw error;
    }
  },
  close: () => undefined,
});

/**
 * `qq` 在没有 relay 的 Serverless 上改走纯 HTTP 扫码（QQ 互联网页登录，见 `ptlogin.ts`）。
 * 每次 `advance()` 只查一次 ptqrlogin；确认之后由服务调 `exchange()` 一路换到凭证，
 * 时限是这次 check 剩下的时间。中间拿到的 QQ 全局 Cookie 不出 `exchangePtloginCredential`。
 */
export const createPtloginQrDriver = (options: { fetch?: PtloginFetch } = {}): QrChannelDriver => ({
  mode: 'pull',
  createQr: async (session, signal) => {
    // 封存的 unikey 自己带着图片（见 qrRuntime 的 replayedRecord），服务不会为同一张码再来要图；
    // 再调一次 ptqrshow 会换掉 qrsig，手机上那张码就永远登不进来了。
    if (session.identifier) throw new Error('Ptlogin QR cannot be redrawn');
    const qr = await createPtloginQr({ fetch: options.fetch, signal });
    return { identifier: qr.qrsig, imageUrl: qr.imageUrl, expiresIn: qr.expiresIn };
  },
  advance: async (session, budgetMs, signal) => {
    if (!session.identifier) return [];
    const poll = await pollPtloginQr(session.identifier, {
      fetch: options.fetch,
      signal: signal ?? AbortSignal.timeout(Math.max(1, Math.min(budgetMs, 10_000))),
    });
    if (poll.status === 'waiting') return [{ type: 'waiting', payload: null }];
    if (poll.status === 'scanned') return [{ type: 'scanned', payload: null }];
    if (poll.status === 'expired') return [{ type: 'timeout', payload: null }];
    return [{ type: 'authorized', payload: { checkSigUrl: poll.checkSigUrl } }];
  },
  exchange: async (_session, payload, signal) => {
    const checkSigUrl = dictionaryOf(payload).checkSigUrl;
    if (typeof checkSigUrl !== 'string') throw new Error('Ptlogin check_sig URL is missing');
    return exchangePtloginCredential(checkSigUrl, { fetch: options.fetch, signal });
  },
  close: () => undefined,
});
