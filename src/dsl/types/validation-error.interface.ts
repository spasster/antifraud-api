export enum DslErrorCode {
  DSL_PARSE_ERROR = 'DSL_PARSE_ERROR',
  DSL_INVALID_FIELD = 'DSL_INVALID_FIELD',
  DSL_INVALID_OPERATOR = 'DSL_INVALID_OPERATOR',
}

export interface ValidationError {
  code: DslErrorCode;
  message: string;
  position?: number;
  near?: string;
}
