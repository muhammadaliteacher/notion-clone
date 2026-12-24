import { PAGE_TITLE_MAX_LENGTH, type CreatePageRequest } from '@notion/shared';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreatePageDto implements CreatePageRequest {
  /** Omitted or null: a root page. */
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(PAGE_TITLE_MAX_LENGTH)
  title?: string;
}
