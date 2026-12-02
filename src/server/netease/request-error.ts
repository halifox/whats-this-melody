export class NeteaseRequestError extends Error {
  constructor(readonly status: number, readonly body: unknown, readonly allow?: string) {
    super("NetEase Music proxy request failed")
  }
}
