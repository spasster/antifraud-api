import { Injectable } from '@nestjs/common';
import { Tokenizer } from './tokenizer';
import { Parser } from './parser';
import { Validator, SupportedTier } from './validator';
import { Evaluator, EvaluationResult } from './evaluator';
import { BaseNode } from './ast/base-node';
import { ValidationError, DslErrorCode } from './types/validation-error.interface';
import { EvaluationContext } from './types/evaluation-context.interface';
import { Token } from './types/token.types';

export interface ValidationResult {
  isValid: boolean;
  normalizedExpression: string | null;
  errors: Array<{
    code: string;
    message: string;
    position?: number;
    near?: string;
  }>;
}

@Injectable()
export class DslService {
  private readonly validator: Validator;

  constructor() {
    this.validator = new Validator(SupportedTier.TIER_5);
  }

  validate(dslExpression: string): ValidationResult {
    try {
      const tokenizer = new Tokenizer(dslExpression);
      const tokens = tokenizer.tokenize();

      const parser = new Parser(tokens);
      const ast = parser.parse();

      const validationErrors = this.validator.validate(ast);

      if (validationErrors.length > 0) {
        return {
          isValid: false,
          normalizedExpression: null,
          errors: this.formatValidationErrors(validationErrors, dslExpression),
        };
      }

      const normalized = this.normalizeExpression(ast);

      return {
        isValid: true,
        normalizedExpression: normalized,
        errors: [],
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const position = this.extractPosition(error);
      const near = this.extractNear(dslExpression, position);

      return {
        isValid: false,
        normalizedExpression: null,
        errors: [
          {
            code: DslErrorCode.DSL_PARSE_ERROR,
            message: errorMessage,
            position,
            near,
          },
        ],
      };
    }
  }

  evaluate(
    dslExpression: string,
    context: EvaluationContext,
  ): EvaluationResult {
    try {
      const tokenizer = new Tokenizer(dslExpression);
      const tokens = tokenizer.tokenize();
      const parser = new Parser(tokens);
      const ast = parser.parse();

      const evaluator = new Evaluator();
      return evaluator.evaluate(ast, context);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      return {
        matched: false,
        description: `Evaluation error: ${errorMessage}`,
        error: errorMessage,
      };
    }
  }

  private normalizeExpression(ast: BaseNode): string {
    let normalized = ast.toString();

    normalized = normalized.replace(/\band\b/gi, 'AND');
    normalized = normalized.replace(/\bor\b/gi, 'OR');
    normalized = normalized.replace(/\bnot\b/gi, 'NOT');

    normalized = normalized.replace(/([a-zA-Z0-9_\.]+)([><=!]+)([a-zA-Z0-9_\.']+)/g, '$1 $2 $3');

    normalized = normalized.replace(/[()]/g, '');

    return normalized.trim();
  }

  private formatValidationErrors(
    errors: ValidationError[],
    originalExpression: string,
  ): Array<{
    code: string;
    message: string;
    position?: number;
    near?: string;
  }> {
    return errors.map((error) => ({
      code: error.code,
      message: error.message,
      position: error.position,
      near: error.near || this.extractNear(originalExpression, error.position),
    }));
  }

  private extractPosition(error: any): number | undefined {
    if (error && typeof error.position === 'number') {
      return error.position;
    }
    const message = error?.message || String(error);
    const match = message.match(/position (\d+)/i);
    return match ? parseInt(match[1], 10) : undefined;
  }

  private extractNear(expression: string, position?: number): string | undefined {
    if (position === undefined) {
      return undefined;
    }

    const start = Math.max(0, position - 2);
    const end = Math.min(expression.length, position + 2);
    return expression.substring(start, end);
  }
}
