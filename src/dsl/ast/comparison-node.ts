import { BaseNode } from './base-node';
import { EvaluationContext } from '../types/evaluation-context.interface';

export class ComparisonNode extends BaseNode {
  constructor(
    public field: string,
    public operator: string,
    public value: number | string,
  ) {
    super();
  }

  evaluate(context: EvaluationContext): boolean {
    const fieldValue = this.getFieldValue(context);

    if (fieldValue === null || fieldValue === undefined) {
      return false;
    }

    return this.compare(fieldValue, this.value, this.operator);
  }

  getComplexity(): number {
    return 1;
  }

  toString(): string {
    return `${this.field} ${this.operator} ${this.formatValue(this.value)}`;
  }

  private getFieldValue(context: EvaluationContext): any {
    if (this.field === 'amount') {
      return context.transaction.amount;
    }
    if (this.field === 'currency') {
      return context.transaction.currency;
    }
    if (this.field === 'merchantId') {
      return context.transaction.merchantId;
    }
    if (this.field === 'ipAddress') {
      return context.transaction.ipAddress;
    }
    if (this.field === 'deviceId') {
      return context.transaction.deviceId;
    }

    if (this.field === 'user.age') {
      return context.user.age;
    }
    if (this.field === 'user.region') {
      return context.user.region;
    }

    return undefined;
  }

  private compare(
    left: any,
    right: any,
    operator: string,
  ): boolean {
    switch (operator) {
      case '>':
        return Number(left) > Number(right);
      case '>=':
        return Number(left) >= Number(right);
      case '<':
        return Number(left) < Number(right);
      case '<=':
        return Number(left) <= Number(right);
      case '=':
        return String(left) === String(right);
      case '!=':
        return String(left) !== String(right);
      default:
        throw new Error(`Unknown operator: ${operator}`);
    }
  }

  private formatValue(value: number | string): string {
    if (typeof value === 'string') {
      return `'${value}'`;
    }
    return String(value);
  }
}
