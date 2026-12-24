/**
 * BlockNote document: an array of blocks. Kept as `unknown[]` so this package
 * does not depend on BlockNote; the web app casts it to `Block[]`.
 */
export type PageContent = unknown[];

/** Lightweight page shape for the sidebar and trash (no content). Dates are ISO strings. */
export interface PageSummary {
  id: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  position: number;
  isArchived: boolean;
  archivedAt: string | null;
  updatedAt: string;
}

export interface Page extends PageSummary {
  ownerId: string;
  coverUrl: string | null;
  content: PageContent | null;
  createdAt: string;
}

/** Limits shared by the API validation and the web client. */
export const PAGE_TITLE_MAX_LENGTH = 500;
export const PAGE_ICON_MAX_LENGTH = 2048;
export const PAGE_COVER_URL_MAX_LENGTH = 2048;
/** Max size of `content` as UTF-8 JSON. The API body limit (2 MB) is above it, so this gives a 400. */
export const PAGE_CONTENT_MAX_BYTES = 1_000_000;
export const PAGE_CONTENT_MAX_BLOCKS = 10_000;
/** Upper bound for `MovePageRequest.position`; larger values would be clamped anyway. */
export const PAGE_POSITION_MAX = 100_000;
export const PAGE_SEARCH_QUERY_MAX_LENGTH = 200;
export const PAGE_SEARCH_LIMIT = 20;

/** GET /pages/tree: live (non-archived) pages, children ordered by position. */
export interface PageTreeNode {
  id: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  position: number;
  children: PageTreeNode[];
}

/** One ancestor of a page, root first. */
export interface Breadcrumb {
  id: string;
  title: string;
  icon: string | null;
}

/** GET /pages/:id. Archived pages are returned too (trash preview). */
export interface PageDetail extends Page {
  breadcrumbs: Breadcrumb[];
}

/** POST /pages. Omitted or null `parentId` creates a root page. The page goes after its siblings. */
export interface CreatePageRequest {
  parentId?: string | null;
  title?: string;
}

/**
 * PATCH /pages/:id. Omitted fields are kept; `null` clears `icon`, `coverUrl` and `content`.
 * Returns 409 when the page is archived.
 */
export interface UpdatePageRequest {
  title?: string;
  icon?: string | null;
  coverUrl?: string | null;
  content?: PageContent | null;
}

/**
 * PATCH /pages/:id/move. `parentId` is required (`null` = root). `position` is the page's index
 * in the target sibling list after the move (like dnd-kit `arrayMove`); larger values mean "last".
 */
export interface MovePageRequest {
  parentId: string | null;
  position: number;
}

/** GET /pages/search?q= (live pages only, title matches first). */
export interface PageSearchResult {
  id: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  updatedAt: string;
}
