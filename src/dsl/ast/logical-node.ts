import { BaseNode } from './base-node';
import { EvaluationContext } from '../types/evaluation-context.interface';

export class LogicalNode extends BaseNode {
  constructor(
    public operator: 'AND' | 'OR',
    public left: BaseNode,
    public right: BaseNode,
  ) {
    super();
  }

  evaluate(context: EvaluationContext): boolean {
    const leftValue = this.left.evaluate(context);
    const rightValue = this.right.evaluate(context);

    if (this.operator === 'AND') {
      return leftValue && rightValue;
    } else {
      return leftValue || rightValue;
    }
  }

  getComplexity(): number {
    return 1 + this.left.getComplexity() + this.right.getComplexity();
  }

  toString(): string {
    return `(${this.left.toString()} ${this.operator} ${this.right.toString()})`;
  }
}
