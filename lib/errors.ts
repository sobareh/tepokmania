export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly data?: { tariff?: number; retryAfter?: number },
  ) { super(message); }
}
