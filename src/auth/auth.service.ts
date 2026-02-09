import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { AuthJwtService } from './jwt/jwt.service';
import { UserRole } from './types/jwt-payload.interface';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    private authJwtService: AuthJwtService,
  ) {}

  async hashPassword(password: string): Promise<string> {
    const saltRounds = 10;
    return bcrypt.hash(password, saltRounds);
  }

  async comparePassword(
    plainPassword: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  async register(registerDto: RegisterDto) {
    const { email, password, ...rest } = registerDto;

    const existingUser = await this.userRepository.findOne({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    const hashedPassword = await this.hashPassword(password);

    const user = this.userRepository.create({
      email,
      password: hashedPassword,
      role: UserRole.USER,
      isActive: true,
      ...rest,
    });

    const savedUser = await this.userRepository.save(user);

    const now = new Date();
    await this.userRepository.update(savedUser.id, {
      lastSeenAt: now,
    });

    const accessToken = this.authJwtService.generateToken(
      savedUser.id,
      savedUser.role,
    );

    return {
      accessToken,
      user: this.formatUserResponse(savedUser),
    };
  }

  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;

    const user = await this.userRepository.findOne({
      where: { email },
    });

    if (!user) {
      throw new UnauthorizedException('Неверный email или пароль');
    }

    const isPasswordValid = await this.comparePassword(password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Неверный email или пароль');
    }

    if (!user.isActive) {
      throw new HttpException('Пользователь деактивирован', HttpStatus.LOCKED);
    }

    const now = new Date();
    await this.userRepository.update(user.id, {
      lastSeenAt: now,
    });

    const accessToken = this.authJwtService.generateToken(user.id, user.role);

    return {
      accessToken,
      expiresIn: 3600,
      user: this.formatUserResponse(user),
    };
  }

  async createAdmin(
    email: string,
    password: string,
    fullName: string,
  ): Promise<User | null> {
    const existingAdmin = await this.userRepository.findOne({
      where: { email },
    });

    if (existingAdmin) {
      return null;
    }

    const hashedPassword = await this.hashPassword(password);

    const admin = this.userRepository.create({
      email,
      password: hashedPassword,
      fullName,
      role: UserRole.ADMIN,
      isActive: true,
    });

    return this.userRepository.save(admin);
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
