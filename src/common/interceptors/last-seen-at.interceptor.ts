import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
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

    return next.handle().pipe(
      tap(async () => {
        // Обновляем lastSeenAt только для успешных ответов (2xx) и авторизованных пользователей
        if (user?.id && response.statusCode >= 200 && response.statusCode < 300) {
          try {
            await this.userRepository.update(user.id, {
              lastSeenAt: new Date(),
            });
          } catch (error) {
            // Игнорируем ошибки обновления lastSeenAt, чтобы не влиять на основной ответ
            console.error('Failed to update lastSeenAt:', error);
          }
        }
      }),
    );
  }
}
