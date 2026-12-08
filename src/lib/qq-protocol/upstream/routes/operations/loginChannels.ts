import type { OperationHandler } from './types';

export const loginChannels: OperationHandler = async (request) => ({
  status: 200,
  headers: {},
  body: {
    code: 200,
    data: { channels: request.capabilities?.channels ?? [], configured: Boolean(request.sessionConfigured) },
  },
});
