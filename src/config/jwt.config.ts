import { registerAs } from '@nestjs/config';

export default registerAs('jwt', () => ({
  secret: process.env.RANDOM_SECRET || 'your-secret-key-change-in-production',
  expiresIn: '1h' as const,
}));
