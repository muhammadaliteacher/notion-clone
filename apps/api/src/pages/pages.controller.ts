import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { Page, PageDetail, PageSearchResult, PageSummary, PageTreeNode } from '@notion/shared';
import type { AuthUser } from '../auth/auth.constants.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CreatePageDto } from './dto/create-page.dto.js';
import { MovePageDto } from './dto/move-page.dto.js';
import { SearchPagesDto } from './dto/search-pages.dto.js';
import { UpdatePageDto } from './dto/update-page.dto.js';
import { PagesService } from './pages.service.js';

const PageId = () => Param('id', new ParseUUIDPipe());

/** All routes require auth (global JwtAuthGuard) and are scoped to the current user. */
@Controller('pages')
export class PagesController {
  constructor(private readonly pages: PagesService) {}

  // Static routes first so they are not captured by `:id`.
  @Get('tree')
  tree(@CurrentUser() user: AuthUser): Promise<PageTreeNode[]> {
    return this.pages.getTree(user.id);
  }

  @Get('trash')
  trash(@CurrentUser() user: AuthUser): Promise<PageSummary[]> {
    return this.pages.listTrash(user.id);
  }

  @Get('search')
  search(
    @CurrentUser() user: AuthUser,
    @Query() query: SearchPagesDto,
  ): Promise<PageSearchResult[]> {
    return this.pages.search(user.id, query.q);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @PageId() id: string): Promise<PageDetail> {
    return this.pages.getById(user.id, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePageDto): Promise<Page> {
    return this.pages.create(user.id, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @PageId() id: string,
    @Body() dto: UpdatePageDto,
  ): Promise<Page> {
    return this.pages.update(user.id, id, dto);
  }

  @Patch(':id/move')
  move(
    @CurrentUser() user: AuthUser,
    @PageId() id: string,
    @Body() dto: MovePageDto,
  ): Promise<PageSummary> {
    return this.pages.move(user.id, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  archive(@CurrentUser() user: AuthUser, @PageId() id: string): Promise<PageSummary> {
    return this.pages.archive(user.id, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(@CurrentUser() user: AuthUser, @PageId() id: string): Promise<PageSummary> {
    return this.pages.restore(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthUser, @PageId() id: string): Promise<void> {
    return this.pages.remove(user.id, id);
  }
}
