import type { Readable } from 'stream';

export type AlbumStatus = 'IMPORTING' | 'READY' | 'FAILED';
export type ImportJobStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'REVIEWER';
export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
export type ApprovalStatus =
  'PENDING' | 'IN_REVIEW' | 'CHANGES_REQUESTED' | 'APPROVED' | 'REJECTED';
export type ReviewerStatus = 'PENDING' | 'APPROVED' | 'CHANGES_REQUESTED';
export type StorageProviderType = 'google_drive';
export type IntegrationStatus = 'ACTIVE' | 'REVOKED' | 'ERROR';
export type ImageVariant = 'thumbnail' | 'grid' | 'preview' | 'original';

export interface StorageFile {
  fileId: string;
  filename: string;
  mimeType: string;
  fileSize: number;
  width?: number;
  height?: number;
  checksum?: string;
  metadata?: Record<string, unknown>;
}

export interface StorageProvider {
  validateSource(input: { folderUrl: string }): Promise<{ folderId: string }>;
  listFiles(
    sourceId: string,
    cursor?: string,
  ): Promise<{
    items: StorageFile[];
    nextCursor?: string;
  }>;
  getFileMetadata(fileId: string): Promise<StorageFile>;
  getFileStream(fileId: string): Promise<Readable>;
}

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ApiErrorResponse {
  statusCode: number;
  error: string;
  message: string | string[];
  details?: unknown;
}

export interface WorkspaceBrandingDto {
  brandName: string | null;
  brandLogoUrl: string | null;
  brandPrimaryColor: string | null;
}

export interface AlbumSummaryDto {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  status: AlbumStatus;
  totalPhotos: number;
  isPublic: boolean;
  hasPassword: boolean;
  expiresAt: string | null;
  publicToken?: string;
  branding?: WorkspaceBrandingDto | null;
  importJob?: {
    id: string;
    status: ImportJobStatus;
    totalFiles: number;
    processedFiles: number;
    failedFiles: number;
    errorDetails?: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface UnlockAlbumResponse {
  unlockToken: string;
  expiresIn: number;
}

export interface PhotoDto {
  id: string;
  albumId: string;
  filename: string;
  mimeType: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  urls: {
    thumbnail: string;
    grid: string;
    preview: string;
    original: string;
  };
  createdAt: string;
}

export interface AuthUserDto {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export interface WorkspaceDto {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  branding?: WorkspaceBrandingDto;
  createdAt: string;
}

export interface WorkspaceStatsDto {
  totalAlbums: number;
  readyAlbums: number;
  importingAlbums: number;
  failedAlbums: number;
  publicAlbums: number;
  expiredAlbums: number;
  protectedAlbums: number;
  totalPhotos: number;
  totalSelectionSessions: number;
  submittedSessions: number;
  totalSelectedPhotos: number;
  totalComments: number;
}

export interface IntegrationDto {
  id: string;
  workspaceId: string;
  provider: string;
  status: IntegrationStatus;
  accountEmail: string | null;
  accountName: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GoogleDriveAuthUrlDto {
  url: string;
  state: string;
}

export type SelectionSessionStatus = 'DRAFT' | 'SUBMITTED';

export interface SelectionDto {
  id: string;
  sessionId: string;
  photoId: string;
  status: 'SELECTED' | 'REJECTED';
  createdAt: string;
}

export interface SelectionSessionDto {
  sessionId: string;
  albumId: string;
  clientName: string | null;
  clientEmail: string | null;
  status: SelectionSessionStatus;
  totalSelected: number;
  submittedAt: string | null;
  createdAt: string;
}

export interface SelectionStateDto {
  sessionId: string;
  status: SelectionSessionStatus;
  totalSelected: number;
  items: SelectionDto[];
}

export interface CommentDto {
  id: string;
  albumId: string;
  photoId: string | null;
  sessionId: string | null;
  authorType: string;
  content: string;
  createdAt: string;
}

export const IMPORT_QUEUE_NAME = 'album-imports';
export const IMPORT_JOB_NAME = 'import-drive-folder';

export interface ImportAlbumJobPayload {
  albumId: string;
  importJobId: string;
  workspaceId: string;
  provider: StorageProviderType;
  sourceFolderId: string;
}

export type BillingInterval = 'MONTHLY' | 'YEARLY';
export type SubscriptionStatus =
  'ACTIVE' | 'TRIALING' | 'PAST_DUE' | 'CANCELED' | 'INCOMPLETE';

export interface PlanDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  interval: BillingInterval;
  maxAlbums: number;
  maxPhotosPerAlbum: number;
  maxTotalPhotos: number;
  stripePriceId: string | null;
  features: string[];
  isActive: boolean;
}

export interface SubscriptionDto {
  id: string;
  workspaceId: string;
  planId: string;
  planCode: string;
  status: SubscriptionStatus;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface UsageDto {
  workspaceId: string;
  periodStart: string;
  periodEnd: string;
  albumsCount: number;
  photosCount: number;
  storageBytes: number;
  maxAlbums: number;
  maxPhotosPerAlbum: number;
  maxTotalPhotos: number;
}

export interface BillingRecordDto {
  id: string;
  workspaceId: string;
  type: string;
  amountCents: number;
  currency: string;
  status: string;
  description: string | null;
  hostedInvoiceUrl: string | null;
  createdAt: string;
}

export interface BillingOverviewDto {
  subscription: SubscriptionDto;
  plan: PlanDto;
  usage: UsageDto;
  availablePlans: PlanDto[];
  history: BillingRecordDto[];
}

export interface CreateCheckoutSessionResponse {
  url: string;
  sessionId: string;
  mode: 'stripe' | 'mock';
}

export interface CreatePortalSessionResponse {
  url: string;
  mode: 'stripe' | 'mock';
}

// Release 5: Team Members, Custom Domains, Notifications, Approval & Revisions

export interface WorkspaceMemberDto {
  id: string;
  workspaceId: string;
  userId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: WorkspaceRole;
  createdAt: string;
}

export interface WorkspaceInvitationDto {
  id: string;
  workspaceId: string;
  email: string;
  role: WorkspaceRole;
  status: InvitationStatus;
  invitedById: string;
  expiresAt: string;
  createdAt: string;
}

export interface CustomDomainDto {
  customDomain: string | null;
  verified: boolean;
  verificationToken: string | null;
  dnsRecordName: string | null;
  dnsRecordValue: string | null;
}

export interface NotificationDto {
  id: string;
  workspaceId: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  readAt: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface NotificationListResponse {
  items: NotificationDto[];
  unreadCount: number;
}

export interface AlbumReviewerDto {
  id: string;
  albumId: string;
  userId: string | null;
  email: string;
  name: string | null;
  status: ReviewerStatus;
  comment: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface AlbumRevisionDto {
  id: string;
  albumId: string;
  revisionNumber: number;
  title: string;
  notes: string | null;
  status: ApprovalStatus;
  createdById: string;
  createdAt: string;
}

export interface ApprovalHistoryDto {
  id: string;
  albumId: string;
  revisionId: string | null;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  comment: string | null;
  createdAt: string;
}

export interface AlbumApprovalOverviewDto {
  albumId: string;
  approvalStatus: ApprovalStatus;
  currentRevision: number;
  reviewers: AlbumReviewerDto[];
  revisions: AlbumRevisionDto[];
  history: ApprovalHistoryDto[];
}
