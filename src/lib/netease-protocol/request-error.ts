export class NeteaseRequestError extends Error {
  constructor(readonly status: number, readonly body: unknown) {
    super("NetEase Music request failed")
  }
}
