import { PAGE_POSITION_MAX, type MovePageRequest } from '@notion/shared';
import { IsInt, IsUUID, Max, Min, ValidateIf } from 'class-validator';

export class MovePageDto implements MovePageRequest {
  /** Required: `null` moves to the root; a missing key is a 400. */
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  parentId!: string | null;

  /** Final index among the target siblings; values past the end mean "last". */
  @IsInt()
  @Min(0)
  @Max(PAGE_POSITION_MAX)
  position!: number;
}
