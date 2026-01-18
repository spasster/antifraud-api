import { BaseNode } from './ast/base-node';
import { ComparisonNode } from './ast/comparison-node';
import { LogicalNode } from './ast/logical-node';
import { UnaryNode } from './ast/unary-node';
import { ValidationError, DslErrorCode } from './types/validation-error.interface';

export enum SupportedTier {
  TIER_0 = 0,
  TIER_1 = 1,
  TIER_2 = 2,
  TIER_3 = 3,
  TIER_4 = 4,
  TIER_5 = 5,
}

export class Validator {
  private readonly MAX_COMPLEXITY = 100;
  private readonly supportedTier: SupportedTier;

  constructor(supportedTier: SupportedTier = SupportedTier.TIER_5) {
    this.supportedTier = supportedTier;
  }

  validate(ast: BaseNode): ValidationError[] {
    const errors: ValidationError[] = [];

    const complexity = ast.getComplexity();
    if (complexity > this.MAX_COMPLEXITY) {
      errors.push({
        code: DslErrorCode.DSL_TOO_COMPLEX,
        message: `Expression complexity (${complexity}) exceeds maximum (${this.MAX_COMPLEXITY})`,
      });
      return errors;
    }

    this.validateTier(ast, errors);

    return errors;
  }

  private validateTier(node: BaseNode, errors: ValidationError[]): void {
    if (node instanceof ComparisonNode) {
      this.validateComparisonTier(node, errors);
    } else if (node instanceof LogicalNode) {
      this.validateLogicalTier(node, errors);
    } else if (node instanceof UnaryNode) {
      this.validateUnaryTier(node, errors);
    }
  }

  private validateComparisonTier(
    node: ComparisonNode,
    errors: ValidationError[],
  ): void {
    const field = node.field;
    const operator = node.operator;
    const valueType = typeof node.value;

    if (this.supportedTier < SupportedTier.TIER_1) {
      errors.push({
        code: DslErrorCode.DSL_UNSUPPORTED_TIER,
        message: 'Comparison operations require Tier 1+',
      });
      return;
    }

    if (field === 'amount') {
      if (valueType !== 'number') {
        errors.push({
          code: DslErrorCode.DSL_INVALID_OPERATOR,
          message: "Field 'amount' requires numeric value",
        });
      }
    } else if (['currency', 'merchantId', 'ipAddress', 'deviceId'].includes(field)) {
      if (this.supportedTier < SupportedTier.TIER_2) {
        errors.push({
          code: DslErrorCode.DSL_UNSUPPORTED_TIER,
          message: `Field '${field}' requires Tier 2+`,
        });
        return;
      }

      if (valueType !== 'string') {
        errors.push({
          code: DslErrorCode.DSL_INVALID_OPERATOR,
          message: `Field '${field}' requires string value`,
        });
      }

      if (!['=', '!='].includes(operator)) {
        errors.push({
          code: DslErrorCode.DSL_INVALID_OPERATOR,
          message: `String field '${field}' only supports = and != operators`,
        });
      }
    } else if (['user.age', 'user.region'].includes(field)) {
      if (this.supportedTier < SupportedTier.TIER_5) {
        errors.push({
          code: DslErrorCode.DSL_UNSUPPORTED_TIER,
          message: `Field '${field}' requires Tier 5+`,
        });
        return;
      }

      if (field === 'user.age' && valueType !== 'number') {
        errors.push({
          code: DslErrorCode.DSL_INVALID_OPERATOR,
          message: "Field 'user.age' requires numeric value",
        });
      }

      if (field === 'user.region' && valueType !== 'string') {
        errors.push({
          code: DslErrorCode.DSL_INVALID_OPERATOR,
          message: "Field 'user.region' requires string value",
        });
      }

      if (field === 'user.region' && !['=', '!='].includes(operator)) {
        errors.push({
          code: DslErrorCode.DSL_INVALID_OPERATOR,
          message: "String field 'user.region' only supports = and != operators",
        });
      }
    } else {
      errors.push({
        code: DslErrorCode.DSL_INVALID_FIELD,
        message: `Unknown field '${field}'`,
      });
    }
  }

  private validateLogicalTier(
    node: LogicalNode,
    errors: ValidationError[],
  ): void {
    if (this.supportedTier < SupportedTier.TIER_3) {
      errors.push({
        code: DslErrorCode.DSL_UNSUPPORTED_TIER,
        message: `Logical operator '${node.operator}' requires Tier 3+`,
      });
    }

    this.validateTier(node.left, errors);
    this.validateTier(node.right, errors);
  }

  private validateUnaryTier(node: UnaryNode, errors: ValidationError[]): void {
    if (this.supportedTier < SupportedTier.TIER_4) {
      errors.push({
        code: DslErrorCode.DSL_UNSUPPORTED_TIER,
        message: "Unary operator 'NOT' requires Tier 4+",
      });
    }

    this.validateTier(node.operand, errors);
  }
}
