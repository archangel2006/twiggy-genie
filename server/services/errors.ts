import type {
  ApiErrorCode,
  ApiErrorPayload,
  UnsafeDishConflict,
} from '../../shared/types.ts';

export class ServiceError extends Error {
  public readonly status: number;
  public readonly error_code: ApiErrorCode;
  public readonly alternatives?: ApiErrorPayload['alternatives'];
  public readonly conflicts?: UnsafeDishConflict[];

  constructor(
    status: number,
    error_code: ApiErrorCode,
    message: string,
    options?: {
      alternatives?: ApiErrorPayload['alternatives'];
      conflicts?: UnsafeDishConflict[];
    },
  ) {
    super(message);
    this.name = 'ServiceError';
    this.status = status;
    this.error_code = error_code;
    this.alternatives = options?.alternatives;
    this.conflicts = options?.conflicts;
  }

  toPayload(): ApiErrorPayload {
    const payload: ApiErrorPayload = {
      error_code: this.error_code,
      message: this.message,
    };
    if (this.alternatives && this.alternatives.length > 0) {
      payload.alternatives = this.alternatives;
    }
    if (this.conflicts && this.conflicts.length > 0) {
      payload.conflicts = this.conflicts;
    }
    return payload;
  }
}
