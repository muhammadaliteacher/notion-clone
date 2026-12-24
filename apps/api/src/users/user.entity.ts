import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

@Entity({ name: 'users' })
@Unique('uq_users_email', ['email'])
@Check('chk_users_email_lower', `"email" = lower("email")`)
export class User {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'pk_users' })
  id!: string;

  @Column({
    name: 'email',
    type: 'varchar',
    length: 320,
    transformer: {
      to: (value: string | null | undefined) =>
        typeof value === 'string' ? normalizeEmail(value) : value,
      from: (value: string) => value,
    },
  })
  email!: string;

  @Column({ name: 'password_hash', type: 'text' })
  passwordHash!: string;

  @Column({ name: 'name', type: 'varchar', length: 100 })
  name!: string;

  @Column({ name: 'avatar_url', type: 'text', nullable: true })
  avatarUrl!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
