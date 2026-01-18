import { Token, TokenType } from './types/token.types';

export class Tokenizer {
  private input: string;
  private position: number = 0;
  private currentChar: string | null = null;

  constructor(input: string) {
    this.input = input.trim();
    this.currentChar = this.input.length > 0 ? this.input[0] : null;
  }

  tokenize(): Token[] {
    const tokens: Token[] = [];

    while (this.currentChar !== null) {
      if (this.isWhitespace(this.currentChar)) {
        this.skipWhitespace();
        continue;
      }

      if (this.currentChar === '(') {
        tokens.push(this.createToken(TokenType.LPAREN, '('));
        this.advance();
        continue;
      }

      if (this.currentChar === ')') {
        tokens.push(this.createToken(TokenType.RPAREN, ')'));
        this.advance();
        continue;
      }

      if (this.isOperatorStart(this.currentChar)) {
        const operator = this.readOperator();
        tokens.push(this.createToken(TokenType.OPERATOR, operator));
        continue;
      }

      if (this.isDigit(this.currentChar)) {
        const number = this.readNumber();
        tokens.push(this.createToken(TokenType.NUMBER, number));
        continue;
      }

      if (this.currentChar === "'") {
        const string = this.readString();
        tokens.push(this.createToken(TokenType.STRING, string));
        continue;
      }

      if (this.isLetter(this.currentChar)) {
        const word = this.readWord();
        const tokenType = this.getKeywordOrField(word);
        tokens.push(this.createToken(tokenType, word));
        continue;
      }

      throw new Error(
        `Unexpected character '${this.currentChar}' at position ${this.position}`,
      );
    }

    tokens.push(this.createToken(TokenType.EOF, ''));
    return tokens;
  }

  private advance(): void {
    this.position++;
    if (this.position >= this.input.length) {
      this.currentChar = null;
    } else {
      this.currentChar = this.input[this.position];
    }
  }

  private createToken(type: TokenType, value: string | number): Token {
    return {
      type,
      value,
      position: this.position,
    };
  }

  private isWhitespace(char: string): boolean {
    return /\s/.test(char);
  }

  private skipWhitespace(): void {
    while (
      this.currentChar !== null &&
      this.isWhitespace(this.currentChar)
    ) {
      this.advance();
    }
  }

  private isDigit(char: string): boolean {
    return /[0-9]/.test(char);
  }

  private isLetter(char: string): boolean {
    return /[a-zA-Z_]/.test(char);
  }

  private isOperatorStart(char: string): boolean {
    return ['>', '<', '=', '!'].includes(char);
  }

  private readNumber(): number {
    let numStr = '';
    let hasDot = false;

    while (
      this.currentChar !== null &&
      (this.isDigit(this.currentChar) || this.currentChar === '.')
    ) {
      if (this.currentChar === '.') {
        if (hasDot) {
          throw new Error(`Unexpected second dot at position ${this.position}`);
        }
        hasDot = true;
      }
      numStr += this.currentChar;
      this.advance();
    }

    return parseFloat(numStr);
  }

  private readString(): string {
    this.advance();
    let str = '';

    while (this.currentChar !== null && this.currentChar !== "'") {
      const char = this.currentChar;
      if (char === '\\') {
        this.advance();
        if (this.currentChar === null) {
          throw new Error(`Unterminated string at position ${this.position}`);
        }
        const escapedChar = this.currentChar;
        if (escapedChar === "'") {
          str += "'";
        } else if (escapedChar === '\\') {
          str += '\\';
        } else {
          str += '\\' + escapedChar;
        }
        this.advance();
      } else {
        str += char;
        this.advance();
      }
    }

    if (this.currentChar === null) {
      throw new Error(`Unterminated string at position ${this.position}`);
    }

    this.advance();
    return str;
  }

  private readWord(): string {
    let word = '';
    while (
      this.currentChar !== null &&
      (this.isLetter(this.currentChar) ||
        this.isDigit(this.currentChar) ||
        this.currentChar === '.')
    ) {
      word += this.currentChar;
      this.advance();
    }
    return word;
  }

  private readOperator(): string {
    if (this.currentChar === null) {
      throw new Error(`Unexpected end of input at position ${this.position}`);
    }

    const start = this.currentChar;
    this.advance();

    if (start === '>' && this.currentChar === '=') {
      this.advance();
      return '>=';
    }
    if (start === '<' && this.currentChar === '=') {
      this.advance();
      return '<=';
    }
    if (start === '!' && this.currentChar === '=') {
      this.advance();
      return '!=';
    }

    if (start === '>' || start === '<' || start === '=') {
      return start;
    }

    throw new Error(`Invalid operator starting with '${start}'`);
  }

  private getKeywordOrField(word: string): TokenType {
    const upperWord = word.toUpperCase();

    if (upperWord === 'AND') {
      return TokenType.AND;
    }
    if (upperWord === 'OR') {
      return TokenType.OR;
    }
    if (upperWord === 'NOT') {
      return TokenType.NOT;
    }

    const validFields = [
      'amount',
      'currency',
      'merchantId',
      'ipAddress',
      'deviceId',
      'user.age',
      'user.region',
    ];

    if (validFields.includes(word)) {
      return TokenType.FIELD;
    }

    return TokenType.FIELD;
  }
}
