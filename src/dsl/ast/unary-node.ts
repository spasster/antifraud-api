import { BaseNode } from './base-node';
import { EvaluationContext } from '../types/evaluation-context.interface';

export class UnaryNode extends BaseNode {
  constructor(
    public operator: 'NOT',
    public operand: BaseNode,
  ) {
    super();
  }

  evaluate(context: EvaluationContext): boolean {
    const operandValue = this.operand.evaluate(context);
    return !operandValue;
  }

  getComplexity(): number {
    return 1 + this.operand.getComplexity();
  }

  toString(): string {
    return `NOT ${this.operand.toString()}`;
  }
}
