import type {
  AlbumApprovalOverviewDto,
  AlbumReviewerDto,
  AlbumRevisionDto,
  AlbumSummaryDto,
  ApiErrorResponse,
  AuthUserDto,
  BillingOverviewDto,
  BillingRecordDto,
  CreateCheckoutSessionResponse,
  CreatePortalSessionResponse,
  CustomDomainDto,
  NotificationDto,
  NotificationListResponse,
  PaginatedResponse,
  PhotoDto,
  PlanDto,
  SubscriptionDto,
  UnlockAlbumResponse,
  UsageDto,
  WorkspaceBrandingDto,
  WorkspaceDto,
  WorkspaceInvitationDto,
  WorkspaceMemberDto,
  WorkspaceRole,
  WorkspaceStatsDto,
} from '@photopi/contracts';

const TOKEN_STORAGE_KEY = 'photopi_access_token';
const WORKSPACE_STORAGE_KEY = 'photopi_active_workspace_id';

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || '/api/v1'
).replace(/\/+$/, '');

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly error: string;
  readonly details?: unknown;
  readonly rawMessage: string | string[];

  constructor(payload: ApiErrorResponse) {
    const formatted = Array.isArray(payload.message)
      ? payload.message.join(', ')
      : payload.message || payload.error || 'Request failed';
    super(formatted);
    this.name = 'ApiClientError';
    this.statusCode = payload.statusCode;
    this.error = payload.error;
    this.details = payload.details;
    this.rawMessage = payload.message;
  }
}

export function getErrorMessage(
  err: unknown,
  fallback = 'Something went wrong',
): string {
  if (err instanceof ApiClientError) {
    return err.message;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function getSavedWorkspaceId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setSavedWorkspaceId(workspaceId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, workspaceId);
  } catch {
    // Ignore
  }
}

export function generateIdempotencyKey(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function resolveMediaUrl(url: string): string {
  if (!url) return '';
  let resolved = url;
  if (
    !url.startsWith('http://') &&
    !url.startsWith('https://') &&
    !url.startsWith('data:') &&
    !url.startsWith('blob:')
  ) {
    try {
      const apiUrl = new URL(API_BASE_URL);
      resolved = url.startsWith('/')
        ? `${apiUrl.origin}${url}`
        : `${API_BASE_URL}/${url}`;
    } catch {
      resolved = url;
    }
  }
  const isImageRoute = /\/api\/v1\/images(?:\/|\?|$)/.test(resolved);
  if (isImageRoute && !resolved.includes('token=')) {
    const token = getToken();
    if (token) {
      const sep = resolved.includes('?') ? '&' : '?';
      resolved = `${resolved}${sep}auth=${encodeURIComponent(token)}`;
    }
  }
  const imageProxyUrl = process.env.NEXT_PUBLIC_IMAGE_PROXY_URL?.trim();
  if (imageProxyUrl && isImageRoute) {
    try {
      const mediaUrl = new URL(
        resolved,
        typeof window === 'undefined'
          ? 'http://localhost'
          : window.location.origin,
      );
      const proxyUrl = new URL(imageProxyUrl);
      mediaUrl.protocol = proxyUrl.protocol;
      mediaUrl.host = proxyUrl.host;
      resolved = mediaUrl.toString();
    } catch {
      // Keep direct API delivery when the optional proxy URL is invalid.
    }
  }
  return resolved;
}

// ── Session ID helpers ────────────────────────────────────────────────────────

export function getSessionId(albumId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(`photopi_session_${albumId}`);
  } catch {
    return null;
  }
}

export function setSessionId(albumId: string, sessionId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`photopi_session_${albumId}`, sessionId);
  } catch {
    // Ignore storage errors
  }
}

// ── Unlock token helpers ──────────────────────────────────────────────────────

export function getUnlockToken(token: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(`photopi_unlock_${token}`);
  } catch {
    return null;
  }
}

export function setUnlockToken(token: string, unlockToken: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`photopi_unlock_${token}`, unlockToken);
  } catch {
    // Ignore storage errors
  }
}

export function clearUnlockToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(`photopi_unlock_${token}`);
  } catch {
    // Ignore storage errors
  }
}

// ── Selection & Comment DTOs ──────────────────────────────────────────────────

export type SelectionSessionStatus = 'DRAFT' | 'SUBMITTED';

export interface SelectionDto {
  id: string;
  sessionId: string;
  photoId: string;
  status: 'SELECTED' | 'REJECTED';
  createdAt: string;
}

export interface SelectionStateDto {
  sessionId: string;
  status: SelectionSessionStatus;
  totalSelected: number;
  items: SelectionDto[];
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

export interface CommentDto {
  id: string;
  albumId: string;
  photoId: string | null;
  sessionId: string | null;
  authorType: string;
  content: string;
  createdAt: string;
}

// ── Request helper ────────────────────────────────────────────────────────────

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  auth?: boolean;
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { body, auth = true, headers: customHeaders, ...rest } = options;

  const headers = new Headers(customHeaders as HeadersInit | undefined);
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (auth) {
    const token = getToken();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    ...rest,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    if (data && typeof data === 'object' && 'statusCode' in data) {
      throw new ApiClientError(data as ApiErrorResponse);
    }
    throw new ApiClientError({
      statusCode: response.status,
      error: response.statusText || 'Error',
      message:
        (data && typeof data === 'object' && 'message' in data
          ? (data as { message: string | string[] }).message
          : null) || `Request failed with status ${response.status}`,
    });
  }

  return data as T;
}

// ── Shared types ──────────────────────────────────────────────────────────────

export interface AuthResponse {
  accessToken: string;
  user: AuthUserDto;
}

export interface CreateAlbumInput {
  workspaceId: string;
  name: string;
  source: {
    provider: 'google_drive';
    folderUrl: string;
  };
}

// ── API client ────────────────────────────────────────────────────────────────

export const api = {
  auth: {
    register(input: {
      email: string;
      password: string;
      name: string;
    }): Promise<AuthResponse> {
      return request<AuthResponse>('/auth/register', {
        method: 'POST',
        body: input,
        auth: false,
      });
    },

    login(input: { email: string; password: string }): Promise<AuthResponse> {
      return request<AuthResponse>('/auth/login', {
        method: 'POST',
        body: input,
        auth: false,
      });
    },

    me(): Promise<AuthUserDto> {
      return request<AuthUserDto>('/auth/me');
    },
  },

  workspaces: {
    list(): Promise<WorkspaceDto[]> {
      return request<WorkspaceDto[]>('/workspaces');
    },

    create(input: { name: string }): Promise<WorkspaceDto> {
      return request<WorkspaceDto>('/workspaces', {
        method: 'POST',
        body: input,
      });
    },

    updateBranding(
      workspaceId: string,
      input: {
        brandName?: string | null;
        brandLogoUrl?: string | null;
        brandPrimaryColor?: string | null;
      },
    ): Promise<WorkspaceDto> {
      return request<WorkspaceDto>(
        `/workspaces/${encodeURIComponent(workspaceId)}/branding`,
        {
          method: 'PATCH',
          body: input,
        },
      );
    },

    getStats(workspaceId: string): Promise<WorkspaceStatsDto> {
      return request<WorkspaceStatsDto>(
        `/workspaces/${encodeURIComponent(workspaceId)}/stats`,
      );
    },
  },

  albums: {
    list(workspaceId: string): Promise<AlbumSummaryDto[]> {
      const qs = new URLSearchParams({ workspaceId }).toString();
      return request<AlbumSummaryDto[]>(`/albums?${qs}`);
    },

    create(
      input: CreateAlbumInput,
      idempotencyKey?: string,
    ): Promise<AlbumSummaryDto> {
      return request<AlbumSummaryDto>('/albums', {
        method: 'POST',
        body: input,
        headers: idempotencyKey
          ? { 'Idempotency-Key': idempotencyKey }
          : undefined,
      });
    },

    get(albumId: string): Promise<AlbumSummaryDto> {
      return request<AlbumSummaryDto>(`/albums/${encodeURIComponent(albumId)}`);
    },

    update(
      albumId: string,
      input: {
        isPublic?: boolean;
        name?: string;
        password?: string | null;
        expiresAt?: string | null;
      },
    ): Promise<AlbumSummaryDto> {
      return request<AlbumSummaryDto>(
        `/albums/${encodeURIComponent(albumId)}`,
        {
          method: 'PATCH',
          body: input,
        },
      );
    },

    listPhotos(
      albumId: string,
      params?: { cursor?: string | null; limit?: number },
    ): Promise<PaginatedResponse<PhotoDto>> {
      const search = new URLSearchParams();
      if (params?.cursor) search.set('cursor', params.cursor);
      if (params?.limit) search.set('limit', String(params.limit));
      const qs = search.toString();
      return request<PaginatedResponse<PhotoDto>>(
        `/albums/${encodeURIComponent(albumId)}/photos${qs ? `?${qs}` : ''}`,
      );
    },

    retryImport(albumId: string): Promise<AlbumSummaryDto> {
      return request<AlbumSummaryDto>(
        `/albums/${encodeURIComponent(albumId)}/import/retry`,
        {
          method: 'POST',
        },
      );
    },

    listSessions(albumId: string): Promise<SelectionSessionDto[]> {
      return request<SelectionSessionDto[]>(
        `/albums/${encodeURIComponent(albumId)}/selections`,
      );
    },

    async exportSelections(
      albumId: string,
      format: 'csv' | 'json',
    ): Promise<void> {
      const token = getToken();
      const headers = new Headers();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const response = await fetch(
        `${API_BASE_URL}/albums/${encodeURIComponent(albumId)}/selections/export?format=${format}`,
        { headers },
      );
      if (!response.ok) {
        throw new ApiClientError({
          statusCode: response.status,
          error: response.statusText || 'Export failed',
          message: `Export failed with status ${response.status}`,
        });
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `selections-${albumId}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
  },

  publicGallery: {
    unlock(token: string, password: string): Promise<UnlockAlbumResponse> {
      return request<UnlockAlbumResponse>(
        `/public/albums/${encodeURIComponent(token)}/unlock`,
        {
          method: 'POST',
          body: { password },
          auth: false,
        },
      );
    },

    getAlbum(token: string): Promise<AlbumSummaryDto> {
      const unlockToken = getUnlockToken(token);
      return request<AlbumSummaryDto>(
        `/public/albums/${encodeURIComponent(token)}`,
        {
          auth: false,
          headers: unlockToken
            ? { 'X-Album-Unlock-Token': unlockToken }
            : undefined,
        },
      );
    },

    listPhotos(
      token: string,
      params?: { cursor?: string | null; limit?: number },
    ): Promise<PaginatedResponse<PhotoDto>> {
      const search = new URLSearchParams();
      if (params?.cursor) search.set('cursor', params.cursor);
      if (params?.limit) search.set('limit', String(params.limit));
      const qs = search.toString();
      const unlockToken = getUnlockToken(token);
      return request<PaginatedResponse<PhotoDto>>(
        `/public/albums/${encodeURIComponent(token)}/photos${qs ? `?${qs}` : ''}`,
        {
          auth: false,
          headers: unlockToken
            ? { 'X-Album-Unlock-Token': unlockToken }
            : undefined,
        },
      );
    },

    getSelections(
      token: string,
      sessionId?: string | null,
    ): Promise<SelectionStateDto> {
      const headers: Record<string, string> = {};
      if (sessionId) headers['X-Session-Id'] = sessionId;
      const unlockToken = getUnlockToken(token);
      if (unlockToken) headers['X-Album-Unlock-Token'] = unlockToken;
      return request<SelectionStateDto>(
        `/public/albums/${encodeURIComponent(token)}/selections`,
        { auth: false, headers },
      );
    },

    async selectPhoto(
      token: string,
      photoId: string,
      sessionId?: string | null,
    ): Promise<{ selection: SelectionDto; sessionId: string }> {
      const headers = new Headers();
      if (sessionId) headers.set('X-Session-Id', sessionId);
      const unlockToken = getUnlockToken(token);
      if (unlockToken) headers.set('X-Album-Unlock-Token', unlockToken);

      const response = await fetch(
        `${API_BASE_URL}/public/albums/${encodeURIComponent(token)}/selections/${encodeURIComponent(photoId)}`,
        { method: 'PUT', headers },
      );

      const contentType = response.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await response.json().catch(() => null)
        : null;

      if (!response.ok) {
        if (data && typeof data === 'object' && 'statusCode' in data) {
          throw new ApiClientError(data as ApiErrorResponse);
        }
        throw new ApiClientError({
          statusCode: response.status,
          error: response.statusText || 'Error',
          message: `Request failed with status ${response.status}`,
        });
      }

      const returnedSessionId =
        response.headers.get('X-Session-Id') ||
        sessionId ||
        (data as SelectionDto).sessionId;

      return { selection: data as SelectionDto, sessionId: returnedSessionId };
    },

    async unselectPhoto(
      token: string,
      photoId: string,
      sessionId: string,
    ): Promise<void> {
      const headers = new Headers({ 'X-Session-Id': sessionId });
      const unlockToken = getUnlockToken(token);
      if (unlockToken) headers.set('X-Album-Unlock-Token', unlockToken);
      const response = await fetch(
        `${API_BASE_URL}/public/albums/${encodeURIComponent(token)}/selections/${encodeURIComponent(photoId)}`,
        { method: 'DELETE', headers },
      );
      if (!response.ok) {
        const contentType = response.headers.get('content-type') || '';
        const data = contentType.includes('application/json')
          ? await response.json().catch(() => null)
          : null;
        if (data && typeof data === 'object' && 'statusCode' in data) {
          throw new ApiClientError(data as ApiErrorResponse);
        }
        throw new ApiClientError({
          statusCode: response.status,
          error: response.statusText || 'Error',
          message: `Request failed with status ${response.status}`,
        });
      }
    },

    submitSelection(
      token: string,
      sessionId: string,
    ): Promise<SelectionStateDto> {
      const headers: Record<string, string> = { 'X-Session-Id': sessionId };
      const unlockToken = getUnlockToken(token);
      if (unlockToken) headers['X-Album-Unlock-Token'] = unlockToken;
      return request<SelectionStateDto>(
        `/public/albums/${encodeURIComponent(token)}/selections/submit`,
        {
          method: 'POST',
          auth: false,
          headers,
        },
      );
    },

    getPhotoComments(token: string, photoId: string): Promise<CommentDto[]> {
      const unlockToken = getUnlockToken(token);
      return request<CommentDto[]>(
        `/public/albums/${encodeURIComponent(token)}/photos/${encodeURIComponent(photoId)}/comments`,
        {
          auth: false,
          headers: unlockToken
            ? { 'X-Album-Unlock-Token': unlockToken }
            : undefined,
        },
      );
    },

    addComment(
      token: string,
      photoId: string,
      content: string,
      sessionId?: string | null,
    ): Promise<CommentDto> {
      const headers: Record<string, string> = {};
      if (sessionId) headers['X-Session-Id'] = sessionId;
      const unlockToken = getUnlockToken(token);
      if (unlockToken) headers['X-Album-Unlock-Token'] = unlockToken;
      return request<CommentDto>(
        `/public/albums/${encodeURIComponent(token)}/photos/${encodeURIComponent(photoId)}/comments`,
        {
          method: 'POST',
          auth: false,
          body: { content },
          headers,
        },
      );
    },
  },

  billing: {
    listPlans(): Promise<PlanDto[]> {
      return request<PlanDto[]>('/billing/plans', { auth: false });
    },

    getOverview(workspaceId: string): Promise<BillingOverviewDto> {
      return request<BillingOverviewDto>(
        `/billing/overview?workspaceId=${encodeURIComponent(workspaceId)}`,
      );
    },

    createCheckout(
      workspaceId: string,
      planCode: string,
    ): Promise<CreateCheckoutSessionResponse> {
      return request<CreateCheckoutSessionResponse>('/billing/checkout', {
        method: 'POST',
        body: { workspaceId, planCode },
      });
    },

    createPortal(workspaceId: string): Promise<CreatePortalSessionResponse> {
      return request<CreatePortalSessionResponse>('/billing/portal', {
        method: 'POST',
        body: { workspaceId },
      });
    },

    cancelSubscription(workspaceId: string): Promise<SubscriptionDto> {
      return request<SubscriptionDto>('/billing/cancel', {
        method: 'POST',
        body: { workspaceId },
      });
    },
  },

  team: {
    listMembers(workspaceId: string): Promise<WorkspaceMemberDto[]> {
      return request<WorkspaceMemberDto[]>(
        `/workspaces/${encodeURIComponent(workspaceId)}/members`,
      );
    },

    inviteMember(
      workspaceId: string,
      payload: { email: string; role?: WorkspaceRole },
    ): Promise<WorkspaceInvitationDto> {
      return request<WorkspaceInvitationDto>(
        `/workspaces/${encodeURIComponent(workspaceId)}/members/invite`,
        {
          method: 'POST',
          body: payload,
        },
      );
    },

    listInvitations(workspaceId: string): Promise<WorkspaceInvitationDto[]> {
      return request<WorkspaceInvitationDto[]>(
        `/workspaces/${encodeURIComponent(workspaceId)}/invitations`,
      );
    },

    acceptInvitation(token: string): Promise<WorkspaceMemberDto> {
      return request<WorkspaceMemberDto>(
        `/invitations/${encodeURIComponent(token)}/accept`,
        {
          method: 'POST',
        },
      );
    },

    revokeInvitation(workspaceId: string, invitationId: string): Promise<void> {
      return request<void>(
        `/workspaces/${encodeURIComponent(workspaceId)}/invitations/${encodeURIComponent(invitationId)}`,
        {
          method: 'DELETE',
        },
      );
    },

    updateMemberRole(
      workspaceId: string,
      memberId: string,
      role: WorkspaceRole,
    ): Promise<WorkspaceMemberDto> {
      return request<WorkspaceMemberDto>(
        `/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}/role`,
        {
          method: 'PATCH',
          body: { role },
        },
      );
    },

    removeMember(workspaceId: string, memberId: string): Promise<void> {
      return request<void>(
        `/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}`,
        {
          method: 'DELETE',
        },
      );
    },
  },

  domains: {
    getCustomDomain(workspaceId: string): Promise<CustomDomainDto> {
      return request<CustomDomainDto>(
        `/workspaces/${encodeURIComponent(workspaceId)}/domain`,
      );
    },

    setCustomDomain(
      workspaceId: string,
      customDomain: string,
    ): Promise<CustomDomainDto> {
      return request<CustomDomainDto>(
        `/workspaces/${encodeURIComponent(workspaceId)}/domain`,
        {
          method: 'PUT',
          body: { customDomain },
        },
      );
    },

    verifyCustomDomain(workspaceId: string): Promise<CustomDomainDto> {
      return request<CustomDomainDto>(
        `/workspaces/${encodeURIComponent(workspaceId)}/domain/verify`,
        {
          method: 'POST',
        },
      );
    },

    deleteCustomDomain(workspaceId: string): Promise<CustomDomainDto> {
      return request<CustomDomainDto>(
        `/workspaces/${encodeURIComponent(workspaceId)}/domain`,
        {
          method: 'DELETE',
        },
      );
    },
  },

  notifications: {
    list(options?: {
      workspaceId?: string;
      unreadOnly?: boolean;
    }): Promise<NotificationListResponse> {
      const search = new URLSearchParams();
      if (options?.workspaceId) search.set('workspaceId', options.workspaceId);
      if (options?.unreadOnly) search.set('unreadOnly', 'true');
      const qs = search.toString();
      return request<NotificationListResponse>(
        `/notifications${qs ? `?${qs}` : ''}`,
      );
    },

    markRead(notificationId: string): Promise<NotificationDto> {
      return request<NotificationDto>(
        `/notifications/${encodeURIComponent(notificationId)}/read`,
        {
          method: 'PATCH',
        },
      );
    },

    markAllRead(workspaceId?: string): Promise<{ updatedCount?: number }> {
      return request<{ updatedCount?: number }>('/notifications/read-all', {
        method: 'POST',
        body: workspaceId ? { workspaceId } : {},
      });
    },

    delete(notificationId: string): Promise<void> {
      return request<void>(
        `/notifications/${encodeURIComponent(notificationId)}`,
        {
          method: 'DELETE',
        },
      );
    },
  },

  approvals: {
    getAlbumApproval(albumId: string): Promise<AlbumApprovalOverviewDto> {
      return request<AlbumApprovalOverviewDto>(
        `/albums/${encodeURIComponent(albumId)}/approval`,
      );
    },

    addAlbumReviewer(
      albumId: string,
      payload: { email: string; name?: string },
    ): Promise<AlbumReviewerDto> {
      return request<AlbumReviewerDto>(
        `/albums/${encodeURIComponent(albumId)}/reviewers`,
        {
          method: 'POST',
          body: payload,
        },
      );
    },

    removeAlbumReviewer(albumId: string, reviewerId: string): Promise<void> {
      return request<void>(
        `/albums/${encodeURIComponent(albumId)}/reviewers/${encodeURIComponent(reviewerId)}`,
        {
          method: 'DELETE',
        },
      );
    },

    submitAlbumForReview(albumId: string): Promise<AlbumApprovalOverviewDto> {
      return request<AlbumApprovalOverviewDto>(
        `/albums/${encodeURIComponent(albumId)}/approval/submit`,
        {
          method: 'POST',
        },
      );
    },

    submitApprovalDecision(
      albumId: string,
      payload: { status: 'APPROVED' | 'CHANGES_REQUESTED'; comment?: string },
    ): Promise<AlbumApprovalOverviewDto> {
      return request<AlbumApprovalOverviewDto>(
        `/albums/${encodeURIComponent(albumId)}/approval/decision`,
        {
          method: 'POST',
          body: payload,
        },
      );
    },

    createAlbumRevision(
      albumId: string,
      payload: { title: string; notes?: string },
    ): Promise<AlbumRevisionDto> {
      return request<AlbumRevisionDto>(
        `/albums/${encodeURIComponent(albumId)}/revisions`,
        {
          method: 'POST',
          body: payload,
        },
      );
    },
  },
};

export const getMe = () => api.auth.me();
export const listWorkspaces = () => api.workspaces.list();

export const listMembers = (workspaceId: string) =>
  api.team.listMembers(workspaceId);
export const inviteMember = (
  workspaceId: string,
  payload: { email: string; role?: WorkspaceRole },
) => api.team.inviteMember(workspaceId, payload);
export const listInvitations = (workspaceId: string) =>
  api.team.listInvitations(workspaceId);
export const acceptInvitation = (token: string) =>
  api.team.acceptInvitation(token);
export const revokeInvitation = (workspaceId: string, invitationId: string) =>
  api.team.revokeInvitation(workspaceId, invitationId);
export const updateMemberRole = (
  workspaceId: string,
  memberId: string,
  role: WorkspaceRole,
) => api.team.updateMemberRole(workspaceId, memberId, role);
export const removeMember = (workspaceId: string, memberId: string) =>
  api.team.removeMember(workspaceId, memberId);

export const getCustomDomain = (workspaceId: string) =>
  api.domains.getCustomDomain(workspaceId);
export const setCustomDomain = (workspaceId: string, customDomain: string) =>
  api.domains.setCustomDomain(workspaceId, customDomain);
export const verifyCustomDomain = (workspaceId: string) =>
  api.domains.verifyCustomDomain(workspaceId);
export const deleteCustomDomain = (workspaceId: string) =>
  api.domains.deleteCustomDomain(workspaceId);

export const listNotifications = (options?: {
  workspaceId?: string;
  unreadOnly?: boolean;
}) => api.notifications.list(options);
export const markNotificationRead = (notificationId: string) =>
  api.notifications.markRead(notificationId);
export const markAllNotificationsRead = (workspaceId?: string) =>
  api.notifications.markAllRead(workspaceId);
export const deleteNotification = (notificationId: string) =>
  api.notifications.delete(notificationId);

export const getAlbumApproval = (albumId: string) =>
  api.approvals.getAlbumApproval(albumId);
export const addAlbumReviewer = (
  albumId: string,
  payload: { email: string; name?: string },
) => api.approvals.addAlbumReviewer(albumId, payload);
export const removeAlbumReviewer = (albumId: string, reviewerId: string) =>
  api.approvals.removeAlbumReviewer(albumId, reviewerId);
export const submitAlbumForReview = (albumId: string) =>
  api.approvals.submitAlbumForReview(albumId);
export const submitApprovalDecision = (
  albumId: string,
  payload: { status: 'APPROVED' | 'CHANGES_REQUESTED'; comment?: string },
) => api.approvals.submitApprovalDecision(albumId, payload);
export const createAlbumRevision = (
  albumId: string,
  payload: { title: string; notes?: string },
) => api.approvals.createAlbumRevision(albumId, payload);

export type {
  AlbumApprovalOverviewDto,
  AlbumReviewerDto,
  AlbumRevisionDto,
  AlbumSummaryDto,
  ApiErrorResponse,
  AuthUserDto,
  BillingOverviewDto,
  BillingRecordDto,
  CreateCheckoutSessionResponse,
  CreatePortalSessionResponse,
  CustomDomainDto,
  NotificationDto,
  NotificationListResponse,
  PaginatedResponse,
  PhotoDto,
  PlanDto,
  SubscriptionDto,
  UnlockAlbumResponse,
  UsageDto,
  WorkspaceBrandingDto,
  WorkspaceDto,
  WorkspaceInvitationDto,
  WorkspaceMemberDto,
  WorkspaceRole,
  WorkspaceStatsDto,
};
