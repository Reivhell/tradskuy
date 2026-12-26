export class ApiError extends Error {
  status: number
  code: string
  details?: unknown
  retryable?: boolean

  constructor(status: number, code: string, message: string, options?: { details?: unknown; retryable?: boolean }) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = options?.details
    this.retryable = options?.retryable
  }
}

export function toErrorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
          ...(error.retryable !== undefined ? { retryable: error.retryable } : {}),
        },
      },
    }
  }
  console.error(error)
  return {
    status: 500,
    body: { error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' } },
  }
}
