import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../auth/entities/user.entity';

@Injectable()
export class LastSeenAtInterceptor implements NestInterceptor {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const user = request.user;
    const userId = user?.sub ?? user?.id;

    return next.handle().pipe(
      finalize(async () => {
        if (userId && response.statusCode >= 200 && response.statusCode < 300) {
          try {
            const now = new Date();
            await this.userRepository
              .createQueryBuilder()
              .update(User)
              .set({ lastSeenAt: now })
              .where('id = :userId', { userId })
              .andWhere('(lastSeenAt IS NULL OR lastSeenAt < :now)', { now })
              .execute();
          } catch (error) {
          }
        }
      }),
    );
  }
}
