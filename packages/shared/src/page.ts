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
