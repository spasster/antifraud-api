import { BaseNode } from './ast/base-node';
import { EvaluationContext } from './types/evaluation-context.interface';

export interface EvaluationResult {
  matched: boolean;
  description: string;
  error?: string;
}

export class Evaluator {
  evaluate(ast: BaseNode, context: EvaluationContext): EvaluationResult {
    try {
      const matched = ast.evaluate(context);
      return {
        matched,
        description: this.generateDescription(ast, matched, context),
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      return {
        matched: false,
        description: `Ошибка вычисления правила: ${errorMessage}`,
        error: errorMessage,
      };
    }
  }

  private generateDescription(
    ast: BaseNode,
    matched: boolean,
    context: EvaluationContext,
  ): string {
    const expression = ast.toString();
    if (matched) {
      return `Правило сработало: ${expression}`;
    }
    return `Правило не сработало: ${expression}`;
  }
}
