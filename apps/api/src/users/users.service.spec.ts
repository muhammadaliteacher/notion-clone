import { ConflictException } from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import { User } from './user.entity.js';
import { UsersService } from './users.service.js';

function makeRepo(saveError?: unknown) {
  return {
    create: vi.fn((input: Partial<User>) => Object.assign(new User(), input)),
    save: vi.fn(async (user: User) => {
      if (saveError) throw saveError;
      return user;
    }),
    findOneBy: vi.fn(async () => null),
  };
}

function uniqueError(constraint: string): QueryFailedError {
  return new QueryFailedError(
    'INSERT',
    [],
    Object.assign(new Error('duplicate'), { code: '23505', constraint }),
  );
}

describe('UsersService', () => {
  const input = { email: '  Ann@Example.COM ', passwordHash: 'hash', name: 'Ann' };

  it('normalizes the email before saving', async () => {
    const repo = makeRepo();
    const service = new UsersService(repo as unknown as Repository<User>);
    const user = await service.create(input);
    expect(user.email).toBe('ann@example.com');
  });

  it('maps the email unique violation to 409', async () => {
    const repo = makeRepo(uniqueError('uq_users_email'));
    const service = new UsersService(repo as unknown as Repository<User>);
    await expect(service.create(input)).rejects.toBeInstanceOf(ConflictException);
  });

  it('rethrows other database errors', async () => {
    const repo = makeRepo(uniqueError('some_other_constraint'));
    const service = new UsersService(repo as unknown as Repository<User>);
    await expect(service.create(input)).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('looks users up by normalized email', async () => {
    const repo = makeRepo();
    const service = new UsersService(repo as unknown as Repository<User>);
    await service.findByEmail(' Ann@Example.com');
    expect(repo.findOneBy).toHaveBeenCalledWith({ email: 'ann@example.com' });
  });
});
