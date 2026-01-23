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
  private readonly supportedTier: SupportedTier;

  constructor(supportedTier: SupportedTier = SupportedTier.TIER_5) {
    this.supportedTier = supportedTier;
  }

  validate(ast: BaseNode): ValidationError[] {
    const errors: ValidationError[] = [];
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

    if (field === 'amount') {
      if (valueType !== 'number') {
        errors.push({
          code: DslErrorCode.DSL_INVALID_OPERATOR,
          message: "Field 'amount' requires numeric value",
        });
      }
    } else if (['currency', 'merchantId', 'ipAddress', 'deviceId'].includes(field)) {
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
    this.validateTier(node.left, errors);
    this.validateTier(node.right, errors);
  }

  private validateUnaryTier(node: UnaryNode, errors: ValidationError[]): void {
    this.validateTier(node.operand, errors);
  }
}
