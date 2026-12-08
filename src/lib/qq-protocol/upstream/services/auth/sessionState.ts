import { logger } from '../../util/logger';
import { isDictionary } from '../../util/values';
import { Buffer } from './bytes';
import { isSupportedLoginChannel, type QrSessionRecord, type QrSessionRepository, type QrState } from './qrTypes';

export const randomBytesNeutral = (size: number): Buffer =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(size)));

export const QR_STATES: readonly QrState[] = [
  'created',
  'creating',
  'waiting',
  'scanned',
  'exchanging',
  'confirmed',
  'expired',
  'failed',
];

/** A restored QR record is untrusted input, exactly like a restored auth session. */
export const isQrSessionRecord = (value: unknown): value is QrSessionRecord => {
  if (!isDictionary(value)) return false;
  const optionalText = (key: string): boolean =>
    value[key] === undefined ||
    (typeof value[key] === 'string' && (value[key] as string).length > 0);
  return (
    typeof value.key === 'string' &&
    value.key.length > 0 &&
    isSupportedLoginChannel(value.channel) &&
    QR_STATES.includes(value.state as QrState) &&
    Number.isFinite(value.createdAt) &&
    Number.isFinite(value.expiresAt) &&
    ['identifier', 'qrcodeId', 'imageUrl', 'authToken'].every(optionalText)
  );
};

export const cloneQrSessionRecord = (session: QrSessionRecord): QrSessionRecord => ({ ...session });

/** Backwards-compatible default: the process-local map the service has always used. */
export const createMemoryQrSessionRepository = (
  seed: readonly QrSessionRecord[] = [],
): QrSessionRepository => {
  let stored = seed.filter(isQrSessionRecord).map(cloneQrSessionRecord);
  return {
    kind: 'memory',
    load: () => stored.map(cloneQrSessionRecord),
    save: (sessions) => {
      stored = sessions.map(cloneQrSessionRecord);
    },
  };
};

export interface QrSessionStore {
  get(key: string): QrSessionRecord | null;
  set(session: QrSessionRecord): void;
  /** The service mutates records in place; this mirrors the current map into the repository. */
  persist(): void;
  delete(key: string): boolean;
  keys(): string[];
  values(): QrSessionRecord[];
}

/**
 * The map stays authoritative for the current request and every mutation is
 * mirrored into the repository, whose failures never reach the login protocol.
 */
export const createQrSessionStore = (repository: QrSessionRepository): QrSessionStore => {
  const sessions = new Map<string, QrSessionRecord>();

  const persist = (): void => {
    try {
      repository.save(Array.from(sessions.values(), cloneQrSessionRecord));
    } catch (error) {
      logger.warn('qq-auth.qr-session.save-failed', {
        kind: repository.kind,
        name: error instanceof Error ? error.name : 'Error',
      });
    }
  };

  let loaded: unknown;
  try {
    loaded = repository.load();
  } catch (error) {
    logger.warn('qq-auth.qr-session.load-failed', {
      kind: repository.kind,
      name: error instanceof Error ? error.name : 'Error',
    });
  }
  for (const value of Array.isArray(loaded) ? loaded : []) {
    if (isQrSessionRecord(value)) sessions.set(value.key, cloneQrSessionRecord(value));
  }

  return {
    get: (key) => sessions.get(key) ?? null,
    set: (session) => {
      // Stored by reference on purpose: the service mutates the live record through the same
      // object it has always used, and only the repository ever receives a copy.
      sessions.set(session.key, session);
      persist();
    },
    persist,
    delete: (key) => {
      const removed = sessions.delete(key);
      if (removed) persist();
      return removed;
    },
    keys: () => Array.from(sessions.keys()),
    values: () => Array.from(sessions.values()),
  };
};
