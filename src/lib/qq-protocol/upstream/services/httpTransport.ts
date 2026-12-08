import { createFetchLegacyTransport } from '../transport/fetchLegacyTransport';

const catalogTransport = createFetchLegacyTransport();

export function getLegacyHttpTransport() {
  return catalogTransport;
}
