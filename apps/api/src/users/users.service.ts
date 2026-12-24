import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { PublicUser } from '@notion/shared';
import { QueryFailedError, Repository } from 'typeorm';
import { normalizeEmail, User } from './user.entity.js';

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  name: string;
}

const UNIQUE_VIOLATION = '23505';

function isEmailUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as { code?: string; constraint?: string };
  return driverError.code === UNIQUE_VIOLATION && driverError.constraint === 'uq_users_email';
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  /** Throws 409 when the email is taken. Relies on the unique constraint, not a pre-check, to avoid races. */
  async create(input: CreateUserInput): Promise<User> {
    try {
      return await this.users.save(
        this.users.create({ ...input, email: normalizeEmail(input.email) }),
      );
    } catch (error) {
      if (isEmailUniqueViolation(error)) {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
  }

  findByEmail(email: string): Promise<User | null> {
    return this.users.findOneBy({ email: normalizeEmail(email) });
  }

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }
}
