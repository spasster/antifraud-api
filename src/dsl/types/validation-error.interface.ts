export enum DslErrorCode {
  DSL_PARSE_ERROR = 'DSL_PARSE_ERROR',
  DSL_INVALID_FIELD = 'DSL_INVALID_FIELD',
  DSL_INVALID_OPERATOR = 'DSL_INVALID_OPERATOR',
  DSL_UNSUPPORTED_TIER = 'DSL_UNSUPPORTED_TIER',
  DSL_TOO_COMPLEX = 'DSL_TOO_COMPLEX',
}

export interface ValidationError {
  code: DslErrorCode;
  message: string;
  position?: number;
  near?: string;
}
