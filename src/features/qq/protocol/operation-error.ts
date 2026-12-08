import { AuthCredentialRejectedError } from './upstream/util/authError';
import { GatewayCredentialConflictError } from './upstream/util/gatewayCredentialConflictError';
import { RequestRejectedError } from './upstream/util/requestError';
import { toLegacyErrorMessage } from './upstream/util/safeError';

export function qqOperationFailure(error: unknown) {
  if (error instanceof AuthCredentialRejectedError || error instanceof RequestRejectedError) {
    return { status: error.httpStatus, body: { code: error.httpStatus, message: error.message } };
  }
  return {
    status: error instanceof GatewayCredentialConflictError ? error.responseStatus : 500,
    body: { error: toLegacyErrorMessage(error) },
  };
}
