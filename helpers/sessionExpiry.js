/** A refresh response that means the saved login can no longer be renewed. */
export function refreshRejected(status) {
  return status === 400 || status === 401;
}

/** End the session when refresh was rejected, or when there is no refresh token left. */
export function shouldEndSession({ status, refreshToken }) {
  return refreshRejected(status) || !refreshToken;
}
