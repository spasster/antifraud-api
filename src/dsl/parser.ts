import { Token, TokenType } from './types/token.types';
import { BaseNode } from './ast/base-node';
import { ComparisonNode } from './ast/comparison-node';
import { LogicalNode } from './ast/logical-node';
import { UnaryNode } from './ast/unary-node';

export class Parser {
  private tokens: Token[];
  private currentIndex: number = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parse(): BaseNode {
    if (this.tokens.length === 0 || this.peek().type === TokenType.EOF) {
      throw new Error('Empty expression');
    }

    const ast = this.parseExpression();

    if (this.peek().type !== TokenType.EOF) {
      throw new Error(
        `Unexpected token '${this.peek().value}' at position ${this.peek().position}`,
      );
    }

    return ast;
  }

  private parseExpression(): BaseNode {
    let result = this.parseTerm();

    while (this.match(TokenType.OR)) {
      const right = this.parseTerm();
      result = new LogicalNode('OR', result, right);
    }

    return result;
  }

  private parseTerm(): BaseNode {
    let result = this.parseFactor();

    while (this.match(TokenType.AND)) {
      const right = this.parseFactor();
      result = new LogicalNode('AND', result, right);
    }

    return result;
  }

  private parseFactor(): BaseNode {
    if (this.match(TokenType.NOT)) {
      const operand = this.parseFactor();
      return new UnaryNode('NOT', operand);
    }

    if (this.match(TokenType.LPAREN)) {
      const expression = this.parseExpression();
      if (!this.match(TokenType.RPAREN)) {
        throw new Error(
          `Expected ')' at position ${this.peek().position}`,
        );
      }
      return expression;
    }

    return this.parseComparison();
  }

  private parseComparison(): BaseNode {
    const fieldToken = this.consume(TokenType.FIELD);
    const field = fieldToken.value as string;

    const operatorToken = this.consume(TokenType.OPERATOR);
    const operator = operatorToken.value as string;

    let value: number | string;
    if (this.match(TokenType.NUMBER)) {
      value = this.previous().value as number;
    } else if (this.match(TokenType.STRING)) {
      value = this.previous().value as string;
    } else {
      throw new Error(
        `Expected number or string at position ${this.peek().position}`,
      );
    }

    return new ComparisonNode(field, operator, value);
  }

  private peek(): Token {
    if (this.currentIndex >= this.tokens.length) {
      return this.tokens[this.tokens.length - 1];
    }
    return this.tokens[this.currentIndex];
  }

  private previous(): Token {
    return this.tokens[this.currentIndex - 1];
  }

  private match(type: TokenType): boolean {
    if (this.peek().type === type) {
      this.currentIndex++;
      return true;
    }
    return false;
  }

  private consume(type: TokenType): Token {
    if (this.peek().type === type) {
      return this.tokens[this.currentIndex++];
    }
    throw new Error(
      `Expected ${type} but got ${this.peek().type} at position ${this.peek().position}`,
    );
  }
}
