import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../auth/entities/user.entity';
import { UpdateUserDto } from '../auth/dto/update-user.dto';
import { CreateUserDto } from '../auth/dto/create-user.dto';
import { PaginationDto } from './dto/pagination.dto';
import { UserRole } from '../auth/types/jwt-payload.interface';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
  ) {}

  async findById(id: string): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async getMe(userId: string) {
    const user = await this.findById(userId);
    return this.formatUserResponse(user);
  }

  async updateMe(
    userId: string,
    userRole: UserRole,
    updateUserDto: UpdateUserDto,
  ) {
    const user = await this.findById(userId);

    if (userRole === UserRole.USER) {
      if (updateUserDto.role !== undefined) {
        throw new ForbiddenException(
          'Недостаточно прав для изменения роли',
        );
      }
      if (updateUserDto.isActive !== undefined) {
        throw new ForbiddenException(
          'Недостаточно прав для изменения статуса активности',
        );
      }
    }

    Object.assign(user, {
      fullName: updateUserDto.fullName,
      age: updateUserDto.age,
      region: updateUserDto.region,
      gender: updateUserDto.gender,
      maritalStatus: updateUserDto.maritalStatus,
    });

    if (userRole === UserRole.ADMIN) {
      const nextRole = updateUserDto.role;
      if (nextRole !== undefined) {
        if (nextRole === null) {
          throw new UnprocessableEntityException({
            message: 'Validation failed',
            code: 'VALIDATION_FAILED',
            fieldErrors: [
              {
                field: 'role',
                issue: 'role cannot be null',
                rejectedValue: null,
              },
            ],
          });
        }
        user.role = nextRole;
      }

      const nextIsActive = updateUserDto.isActive;
      if (nextIsActive !== undefined) {
        if (nextIsActive === null) {
          throw new UnprocessableEntityException({
            message: 'Validation failed',
            code: 'VALIDATION_FAILED',
            fieldErrors: [
              {
                field: 'isActive',
                issue: 'isActive cannot be null',
                rejectedValue: null,
              },
            ],
          });
        }
        user.isActive = nextIsActive;
      }
    }

    const updatedUser = await this.userRepository.save(user);
    return this.formatUserResponse(updatedUser);
  }

  async getAllUsers(paginationDto: PaginationDto) {
    const { page = 0, size = 20 } = paginationDto;
    const skip = page * size;

    const [users, total] = await this.userRepository.findAndCount({
      skip,
      take: size,
      order: {
        createdAt: 'ASC',
      },
    });

    return {
      items: users.map((user) => this.formatUserResponse(user)),
      total,
      page,
      size,
    };
  }

  async getUserById(userId: string, currentUserId: string, userRole: UserRole) {
    if (userRole === UserRole.USER && userId !== currentUserId) {
      throw new ForbiddenException(
        'Недостаточно прав для доступа к этому ресурсу',
      );
    }

    const user = await this.findById(userId);
    return this.formatUserResponse(user);
  }

  async updateUserById(
    userId: string,
    currentUserId: string,
    userRole: UserRole,
    updateUserDto: UpdateUserDto,
  ) {
    if (userRole === UserRole.USER && userId !== currentUserId) {
      throw new ForbiddenException(
        'Недостаточно прав для обновления этого ресурса',
      );
    }

    const user = await this.findById(userId);

    if (userRole === UserRole.USER) {
      if (updateUserDto.role !== undefined) {
        throw new ForbiddenException(
          'Недостаточно прав для изменения роли',
        );
      }
      if (updateUserDto.isActive !== undefined) {
        throw new ForbiddenException(
          'Недостаточно прав для изменения статуса активности',
        );
      }
    }

    Object.assign(user, {
      fullName: updateUserDto.fullName,
      age: updateUserDto.age,
      region: updateUserDto.region,
      gender: updateUserDto.gender,
      maritalStatus: updateUserDto.maritalStatus,
    });

    if (userRole === UserRole.ADMIN) {
      if (updateUserDto.role !== undefined) {
        if (updateUserDto.role === null) {
          throw new UnprocessableEntityException({
            message: 'Validation failed',
            code: 'VALIDATION_FAILED',
            fieldErrors: [
              {
                field: 'role',
                issue: 'role cannot be null',
                rejectedValue: null,
              },
            ],
          });
        }
        user.role = updateUserDto.role;
      }
      if (updateUserDto.isActive !== undefined) {
        if (updateUserDto.isActive === null) {
          throw new UnprocessableEntityException({
            message: 'Validation failed',
            code: 'VALIDATION_FAILED',
            fieldErrors: [
              {
                field: 'isActive',
                issue: 'isActive cannot be null',
                rejectedValue: null,
              },
            ],
          });
        }
        user.isActive = updateUserDto.isActive;
      }
    }

    const updatedUser = await this.userRepository.save(user);
    return this.formatUserResponse(updatedUser);
  }

  async deactivateUser(userId: string) {
    const user = await this.findById(userId);

    if (!user.isActive) {
      return null;
    }

    user.isActive = false;
    await this.userRepository.save(user);
    return null;
  }

  async createUser(createUserDto: CreateUserDto) {
    const { email, password, role, ...rest } = createUserDto;

    const existingUser = await this.userRepository.findOne({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    const user = this.userRepository.create({
      email,
      password: hashedPassword,
      role,
      isActive: true,
      ...rest,
    });

    const savedUser = await this.userRepository.save(user);
    return this.formatUserResponse(savedUser);
  }

  formatUserResponse(user: User) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      age: user.age,
      region: user.region,
      gender: user.gender,
      maritalStatus: user.maritalStatus,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }
}
