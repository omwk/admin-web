export function integrationErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'businessMessage' in error) {
    const message = error.businessMessage;
    if (typeof message === 'string' && message) return message;
  }
  return error instanceof Error ? error.message : '请求失败，请稍后重试';
}
