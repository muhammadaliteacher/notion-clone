import {
  PAGE_COVER_URL_MAX_LENGTH,
  PAGE_ICON_MAX_LENGTH,
  PAGE_TITLE_MAX_LENGTH,
  type PageContent,
  type UpdatePageRequest,
} from '@notion/shared';
import { IsOptional, IsString, IsUrl, MaxLength, ValidateIf } from 'class-validator';
import { IsBlockNoteContent } from '../validators/is-block-note-content.js';

export class UpdatePageDto implements UpdatePageRequest {
  // Not @IsOptional: that would let `null` through to a NOT NULL column.
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(PAGE_TITLE_MAX_LENGTH)
  title?: string;

  /** null clears it. */
  @IsOptional()
  @IsString()
  @MaxLength(PAGE_ICON_MAX_LENGTH)
  icon?: string | null;

  /** null clears it. http(s) only for now; Phase 6 decides between object keys and URLs. */
  @IsOptional()
  @IsString()
  @MaxLength(PAGE_COVER_URL_MAX_LENGTH)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  coverUrl?: string | null;

  /** null clears it. */
  @IsOptional()
  @IsBlockNoteContent()
  content?: PageContent | null;
}
