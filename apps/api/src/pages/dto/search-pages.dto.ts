import { PAGE_SEARCH_QUERY_MAX_LENGTH } from '@notion/shared';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { IsStorableText } from '../../common/is-storable-text.js';

export class SearchPagesDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsStorableText()
  @Length(1, PAGE_SEARCH_QUERY_MAX_LENGTH)
  q!: string;
}
