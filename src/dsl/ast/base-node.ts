import { EvaluationContext } from '../types/evaluation-context.interface';

export abstract class BaseNode {
  abstract evaluate(context: EvaluationContext): boolean;
  abstract getComplexity(): number;
  abstract toString(): string;
}
