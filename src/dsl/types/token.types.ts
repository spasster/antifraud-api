export enum TokenType {
  FIELD = 'FIELD',
  OPERATOR = 'OPERATOR',
  NUMBER = 'NUMBER',
  STRING = 'STRING',
  AND = 'AND',
  OR = 'OR',
  NOT = 'NOT',
  LPAREN = 'LPAREN',
  RPAREN = 'RPAREN',
  EOF = 'EOF',
}

export interface Token {
  type: TokenType;
  value: string | number;
  position: number;
}
