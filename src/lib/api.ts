import { isHangPost, validHangPosts } from '@shared/api/hang.ts';
import { AVAILABILITY_CAPABILITY, type AvailabilityResponse } from '@shared/domain/availability.ts';
import type { Birthday } from '@shared/api/birthdays.ts';
import type { PersonIdentity } from '@shared/api/people.ts';
import type { PastMovesResult } from '@shared/api/pastMoves.ts';
import type { DirectConversation, DirectMessage, DirectHistory } from '@shared/api/directChat.ts';
import type { GroupMessage, GroupMessageInput } from '@shared/api/groupChat.ts';
import type { UserProfile, ProfileDetailsInput } from '@shared/api/userProfiles.ts';
import type { GroupInvitation } from '@shared/api/groupInvitations.ts';
import type { GroupIdea, GroupIdeaInput } from '@shared/api/groupIdeas.ts';
import type {
  DiscoverLocationSuggestion,
  ResolvedDiscoverLocation,
} from '@shared/api/discoverLocation.ts';
import { withTimeout } from '@shared/places/timeout.ts';
// Typed client for our Edge Function (`${EXPO_PUBLIC_SUPABASE_URL}/functions/v1/api`).
// Every write goes through here with the user's access token; reads use Supabase + RLS.
import { auth, getAccessToken, refreshPhotoSession, type AuthSession } from './auth';
import { AVATAR_MAX_BYTES, type AvatarChange, type AvatarRef } from '@shared/api/avatars.ts';
import { photoBase64 } from './photoBytes';
import { photoChanged } from './photoEvents';
import { API_BASE_URL, USE_MOCK } from './config';
import { MOCK_API_BASE_URL, mockFetch } from './mock/api';
import type { ActivityPage, NotificationRow } from '@shared/api/notify.ts';
import type { HistoryItem, PlanSummary, RsvpStatus } from '@shared/api/plans.ts';
import type { CreatePickInput } from '@shared/domain/createPick.ts';
import type { FriendsList } from '@shared/api/friends.ts';
import type { MeResponse } from '@shared/api/profile.ts';
import type { Preferences } from '@shared/domain/preferences.ts';
import type { GroupSummary as CreatedGroup } from '@shared/api/groups.ts';

import { candidateFromApi } from './places';
import type {
  PickDetail,
  PickProgress,
  PickState,
  PreferenceValue,
  RankDecision,
  RankPosition,
} from './types';

/** Error codes the app itself produces; server codes pass through as-is. */

/** A Google card's live taste type with its proof, only when both are present. */
function tasteBody(taste?: { tasteType?: string; tasteProof?: string }) {
  return taste?.tasteType && taste.tasteProof
    ? { tasteType: taste.tasteType, tasteProof: taste.tasteProof }
    : {};
}
export type ClientErrorCode = 'network_error' | 'not_signed_in' | `http_${number}`;

export class ApiError extends Error {
  override readonly name = 'ApiError';
  constructor(
    /** Server `error.code`, or a ClientErrorCode. */
    readonly code: string,
    message: string,
    /** HTTP status; 0 when the request never got a response. */
    readonly status: number,
  ) {
    super(message);
  }
}

/** Reads the API's `{ error: { code, message } }` body. Returns null for any other shape. */
export function parseErrorBody(body: unknown): { code: string; message: string } | null {
  if (typeof body !== 'object' || body === null || !('error' in body)) return null;
  const { error } = body;
  if (typeof error !== 'object' || error === null) return null;
  const code = 'code' in error ? error.code : undefined;
  const message = 'message' in error ? error.message : undefined;
  if (typeof code !== 'string' || typeof message !== 'string') return null;
  return { code, message };
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  fetch: FetchLike;
  getSession?: () => Promise<AuthSession | null>;
  refreshSession?: () => Promise<AuthSession | null>;
}

export type InviteKind = 'pick' | 'group';

/** POST /invites. `url` is the wtw://i/TOKEN deep link. */
export interface InviteLinkResponse {
  token: string;
  url: string;
  kind: InviteKind;
  targetId: string;
  expiresAt: string;
  maxUses: number | null;
}

/** GET /health and POST /picks/:id/swipes. */
export interface StatusResponse {
  status: 'ok';
}

/** POST /picks/:id/rank (host only). Rank positions only; scores stay server-side. */
export interface RankResponse {
  /** Top three, in order. */
  results: RankPosition[];
  decision: RankDecision;
}

/**
 * POST /picks (proposed, see docs/api-integration.md). The caller becomes host and
 * first participant; the server fills the candidate pool. 201 on success.
 */
export interface CreatePickResponse {
  pickId: string;
  state: PickState;
}

/** POST /picks/:id/close: what closePick decided. */
export interface CloseResponse {
  state: 'completed' | 'final_vote';
  winnerPlaceId: string | null;
  finalists: string[];
}

/** Opening hours the server refreshes at reveal (Josh's `candidateHours` on GET /picks/:id). */
export interface CandidateHours {
  placeId: string;
  openNow: boolean | null;
  closesAt: string | null;
}

type RawPickDetail = Omit<PickDetail, 'candidates'> & {
  candidates: unknown[];
  /** Only in final_vote / completed, and only once the hours route is deployed. */
  candidateHours?: CandidateHours[];
};

/** Normalize GET /picks/:id: candidate snapshots -> Candidate, hours merged onto each place. */
export function pickDetailFromApi(raw: RawPickDetail): PickDetail {
  const { candidateHours = [], ...rest } = raw;
  const hours = new Map(candidateHours.map((h) => [h.placeId, h]));
  return {
    ...rest,
    candidates: (raw.candidates ?? []).map((snapshot) => {
      const c = candidateFromApi(snapshot);
      const h = hours.get(c.placeId);
      return h ? { ...c, openNow: h.openNow, closesAt: h.closesAt } : c;
    }),
  };
}

export function createApiClient({
  baseUrl,
  getAccessToken,
  fetch,
  getSession,
  refreshSession,
}: ApiClientOptions) {
  async function photoRequest<T>(
    viewer: string,
    path: string,
    method: 'GET' | 'POST' | 'DELETE',
    read: (response: Response) => Promise<T>,
    body?: BodyInit,
    signal?: AbortSignal,
    jsonBody = false,
  ): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort);
    if (signal?.aborted) controller.abort();
    const aborted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener(
        'abort',
        () =>
          reject(new ApiError('network_error', 'Photo request interrupted. Please try again.', 0)),
        { once: true },
      );
      timer = setTimeout(abort, 10_000);
    });
    async function execute() {
      if (controller.signal.aborted)
        throw new ApiError('network_error', 'Photo request interrupted.', 0);
      const session = await getSession?.();
      if (!session || session.user.id !== viewer)
        throw new ApiError('account_changed', 'Please reopen your profile and try again.', 401);
      const sameAccount = (value: AuthSession | null | undefined) =>
        value?.user.id === viewer && value.user.email === session.user.email;
      let current = session;
      let response: Response;
      for (let attempt = 0; ; attempt++) {
        if (controller.signal.aborted)
          throw new ApiError('network_error', 'Photo request interrupted.', 0);
        if (!sameAccount(await getSession?.()))
          throw new ApiError('account_changed', 'Account changed.', 401);
        try {
          response = await fetch(`${baseUrl}${path}`, {
            method,
            signal: controller.signal,
            cache: 'no-store',
            redirect: 'error',
            headers: {
              Authorization: `Bearer ${current.accessToken}`,
              Accept: method === 'GET' && !jsonBody ? 'image/jpeg' : 'application/json',
              ...(body === undefined
                ? {}
                : { 'Content-Type': jsonBody ? 'application/json' : 'image/jpeg' }),
            },
            body,
          });
        } catch {
          throw new ApiError('network_error', 'Can’t reach WTW. Check your connection.', 0);
        }
        if (response.status !== 401 || attempt > 0 || !refreshSession) break;
        await response.text();
        if (!sameAccount(await getSession?.()))
          throw new ApiError('account_changed', 'Please reopen your profile and try again.', 401);
        const refreshed = await refreshSession();
        if (!sameAccount(refreshed))
          throw new ApiError('not_signed_in', 'Please sign in again.', 401);
        current = refreshed!;
      }
      if (!sameAccount(await getSession?.()))
        throw new ApiError('account_changed', 'Please reopen your profile and try again.', 401);
      if (!response.ok) {
        let error = null;
        try {
          error = parseErrorBody(await response.json());
        } catch {
          /* non-JSON gateway error */
        }
        throw new ApiError(
          error?.code ?? `http_${response.status}`,
          error?.message ?? 'Photo unavailable. Please try again.',
          response.status,
        );
      }
      const value = await read(response);
      if (controller.signal.aborted)
        throw new ApiError('network_error', 'Photo request interrupted.', 0);
      if (!sameAccount(await getSession?.()))
        throw new ApiError('account_changed', 'Account changed.', 401);
      return value;
    }
    try {
      return await Promise.race([execute(), aborted]);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError('network_error', 'Can’t reach WTW. Check your connection.', 0);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
  async function request<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    {
      body,
      auth = true,
      viewer,
      signal,
    }: {
      body?: unknown;
      auth?: boolean;
      viewer?: string;
      signal?: AbortSignal;
    } = {},
  ): Promise<T> {
    const checkCanceled = () => {
      if (signal?.aborted) throw new ApiError('request_canceled', 'Request canceled', 0);
    };
    checkCanceled();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Client-Info': AVAILABILITY_CAPABILITY,
    };
    if (auth) {
      // Scoped reversible queues must never borrow a replacement account's token.
      const session = viewer === undefined ? undefined : await getSession?.();
      if (viewer !== undefined && session?.user.id !== viewer)
        throw new ApiError('account_changed', 'Account changed. Please try again.', 401);
      const token = viewer === undefined ? await getAccessToken() : session?.accessToken;
      if (!token) throw new ApiError('not_signed_in', 'Please sign in again.', 401);
      headers.Authorization = `Bearer ${token}`;
    }
    checkCanceled();
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        ...(signal ? { signal } : {}),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      checkCanceled();
      throw new ApiError('network_error', 'Can’t reach WTW. Check your connection.', 0);
    }

    const text = await res.text();
    let json: unknown = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }

    if (!res.ok) {
      const err = parseErrorBody(json);
      throw new ApiError(
        err?.code ?? `http_${res.status}`,
        err?.message ?? `Something went wrong (${res.status}).`,
        res.status,
      );
    }
    return json as T;
  }

  async function getPickCapabilities(
    viewer?: string,
  ): Promise<{ availabilityFirst: boolean; availabilityMode?: string; timeSuggestions?: boolean }> {
    const value = await request<{
      availabilityFirst?: unknown;
      availabilityMode?: string;
      timeSuggestions?: unknown;
    } | null>('GET', '/picks/capabilities', { viewer });
    return {
      availabilityFirst: value?.availabilityFirst === true,
      availabilityMode: value?.availabilityMode,
      timeSuggestions: value?.timeSuggestions === true,
    };
  }

  async function requireAvailabilitySupport(input: CreatePickInput, viewer?: string) {
    if (!input.proposedAt) return;
    const capabilities = await getPickCapabilities(viewer);
    if (!capabilities.availabilityFirst || capabilities.availabilityMode !== 'immediate')
      throw new ApiError(
        'availability_not_enabled',
        'Availability Picks are not enabled on this server yet.',
        409,
      );
  }
  const pickPath = (pickId: string) => `/picks/${encodeURIComponent(pickId)}`;
  const groupPath = (groupId: string) => `/groups/${encodeURIComponent(groupId)}`;

  return {
    getPickCapabilities,
    async getAvatarCapabilities(
      viewer: string,
      signal?: AbortSignal,
    ): Promise<import('@shared/api/avatars.ts').AvatarCapabilities> {
      return photoRequest(
        viewer,
        '/avatars/capabilities',
        'GET',
        (res) => res.json(),
        undefined,
        signal,
        true,
      );
    },
    async uploadAvatar(viewer: string, revision: number, bytes: Uint8Array): Promise<AvatarChange> {
      if (!bytes.length || bytes.length > AVATAR_MAX_BYTES || bytes[0] !== 255 || bytes[1] !== 216)
        throw new ApiError('INVALID_IMAGE', 'Choose a JPEG photo under 1 MiB.', 400);
      const state = await photoRequest<AvatarChange>(
        viewer,
        `/me/avatar?revision=${revision}`,
        'POST',
        (response) => response.json(),
        new Uint8Array(bytes).buffer,
      );
      photoChanged(viewer, state);
      return state;
    },
    async removeAvatar(viewer: string, revision: number): Promise<AvatarChange> {
      const state = await photoRequest<AvatarChange>(
        viewer,
        `/me/avatar?revision=${revision}`,
        'DELETE',
        (response) => response.json(),
      );
      photoChanged(viewer, state);
      return state;
    },
    async getAvatar(viewer: string, ref: AvatarRef, signal?: AbortSignal): Promise<string> {
      return photoRequest(
        viewer,
        `/users/${encodeURIComponent(ref.userId)}/avatar?revision=${ref.revision}`,
        'GET',
        async (response) => {
          if (response.headers.get('Content-Type')?.split(';')[0] !== 'image/jpeg')
            throw new ApiError('INVALID_IMAGE', 'Photo unavailable.', 400);
          const bytes = new Uint8Array(await response.arrayBuffer());
          if (
            !bytes.length ||
            bytes.length > AVATAR_MAX_BYTES ||
            bytes[0] !== 255 ||
            bytes[1] !== 216
          )
            throw new ApiError('INVALID_IMAGE', 'Photo unavailable.', 400);
          return `data:image/jpeg;base64,${photoBase64(bytes)}`;
        },
        undefined,
        signal,
      );
    },
    async resolveAvatarRefs(
      viewer: string,
      ids: string[],
      signal?: AbortSignal,
    ): Promise<Record<string, AvatarChange>> {
      return photoRequest(
        viewer,
        '/avatars/resolve',
        'POST',
        (response) => response.json(),
        JSON.stringify({ userIds: ids }),
        signal,
        true,
      );
    },
    getUserProfile: (id: string) =>
      request<UserProfile>('GET', `/users/${encodeURIComponent(id)}/profile`),
    getMyUserProfile: () => request<UserProfile>('GET', '/me/details'),
    updateProfileDetails: (input: ProfileDetailsInput) =>
      request<UserProfile>('POST', '/me/details', { body: input }),
    listGroupInvitations: () =>
      request<{ invitations: GroupInvitation[] }>('GET', '/group-invitations'),
    listPendingGroupInvitations: (groupId: string) =>
      request<{ invitations: GroupInvitation[] }>('GET', `${groupPath(groupId)}/invitations`),
    respondGroupInvitation: (id: string, decision: 'accepted' | 'declined') =>
      request<GroupInvitation>('POST', `/group-invitations/${encodeURIComponent(id)}/respond`, {
        body: { decision },
      }),
    openDirectConversation: (userId: string) =>
      request<DirectConversation>('POST', '/conversations', { body: { userId } }),
    listDirectMessages: (id: string) =>
      request<DirectHistory>('GET', `/conversations/${encodeURIComponent(id)}/messages`),
    sendDirectMessage: (id: string, input: GroupMessageInput) =>
      request<DirectMessage>('POST', `/conversations/${encodeURIComponent(id)}/messages`, {
        body: input,
      }),
    listGroupMessages: (groupId: string) =>
      request<{ messages: GroupMessage[] }>('GET', `${groupPath(groupId)}/messages`),
    sendGroupMessage: (groupId: string, input: GroupMessageInput) =>
      request<GroupMessage>('POST', `${groupPath(groupId)}/messages`, { body: input }),
    listGroupIdeas: (groupId: string) =>
      request<{ ideas: GroupIdea[] }>('GET', `/groups/${encodeURIComponent(groupId)}/ideas`),
    getGroupIdea: (groupId: string, id: string) =>
      request<GroupIdea>(
        'GET',
        `/groups/${encodeURIComponent(groupId)}/ideas/${encodeURIComponent(id)}`,
      ),
    createGroupIdea: (groupId: string, input: GroupIdeaInput) =>
      request<GroupIdea>('POST', `/groups/${encodeURIComponent(groupId)}/ideas`, { body: input }),
    updateGroupIdea: (groupId: string, id: string, input: GroupIdeaInput) =>
      request<GroupIdea>(
        'POST',
        `/groups/${encodeURIComponent(groupId)}/ideas/${encodeURIComponent(id)}`,
        { body: input },
      ),
    deleteGroupIdea: (groupId: string, id: string) =>
      request<StatusResponse>(
        'DELETE',
        `/groups/${encodeURIComponent(groupId)}/ideas/${encodeURIComponent(id)}`,
      ),
    suggestDiscoverLocations: (
      query: string,
      viewer: string,
      signal: AbortSignal,
      sessionToken?: string,
    ) =>
      withTimeout(
        (bounded) =>
          request<{ suggestions: DiscoverLocationSuggestion[] }>('POST', '/discover/locations', {
            body: { query, sessionToken },
            viewer,
            signal: bounded,
          }),
        8000,
        signal,
      ),
    resolveDiscoverLocation: (
      id: string,
      viewer: string,
      signal: AbortSignal,
      sessionToken?: string,
    ) =>
      withTimeout(
        (bounded) =>
          request<{ location: ResolvedDiscoverLocation }>(
            'GET',
            `/discover/locations/${encodeURIComponent(id)}${sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : ''}`,
            { viewer, signal: bounded },
          ),
        8000,
        signal,
      ),
    discover: (
      params: {
        cuisines?: readonly string[];
        foodTypes?: readonly string[];
        activityTypes?: readonly string[];
        minRating?: number;
        sort?: import('@shared/domain/discoverFilters.ts').DiscoverSort;
        lat: number;
        lng: number;
        radiusM?: number;
        category?: string;
        /** Exact price levels, food only; sent as "1,2". */
        prices?: readonly number[];
        openNow?: boolean;
        centerMode?: 'manual';
      },
      viewer?: string,
      signal?: AbortSignal,
    ) => {
      const query = new URLSearchParams(
        Object.entries(params)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => [k, String(v)]),
      );
      return request<{
        places: import('@shared/places/types.ts').Candidate[];
        fallback: boolean;
        notice: string | null;
        /** Which filters removed every place. Missing from older servers. */
        emptyBecause?: import('@shared/domain/discoverFilters.ts').DiscoverFilterKey[];
        hoursUnknown?: number;
        hoursUnverified?: boolean;
      }>('GET', `/discover?${query}&photos=lazy`, { viewer, signal });
    },
    /** One Discover cover, fetched only once its card is on screen. */
    discoverPhoto: (name: string, viewer?: string) =>
      request<{ photoUrl: string }>('GET', `/discover/photo?${new URLSearchParams({ name })}`, {
        viewer,
      }),
    getSaved: (viewer?: string) =>
      request<{ places: { placeId: string; createdAt: string }[] }>('GET', '/saved', { viewer }),
    savePlace: (placeId: string, viewer?: string) =>
      request<StatusResponse>('POST', `/saved/${encodeURIComponent(placeId)}`, { viewer }),
    removeSaved: (placeId: string, viewer?: string) =>
      request<StatusResponse>('DELETE', `/saved/${encodeURIComponent(placeId)}`, { viewer }),
    async getHang(viewer?: string) {
      const response = await request<{ posts: unknown; sharedAvailable: boolean; notice: string }>(
        'GET',
        '/hang',
        { viewer },
      );
      return { ...response, posts: validHangPosts(response?.posts) };
    },
    async getHangPost(id: string, viewer?: string) {
      const post = await request<unknown>('GET', `/hang/${encodeURIComponent(id)}`, { viewer });
      if (!isHangPost(post)) throw new ApiError('HANG_NOT_FOUND', 'Hang post not found', 404);
      return post;
    },
    async createHang(input: import('@shared/api/hang.ts').HangInput, viewer?: string) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        return await request<import('@shared/api/hang.ts').HangPost>('POST', '/hang', {
          body: input,
          viewer,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    },
    respondHang: (id: string, status: import('@shared/api/hang.ts').HangStatus, viewer?: string) =>
      request<StatusResponse>('POST', `/hang/${encodeURIComponent(id)}/respond`, {
        body: { status },
        viewer,
      }),
    hangPick: (id: string, input: CreatePickInput) =>
      request<{ pickId: string; isParticipant: boolean }>(
        'POST',
        `/hang/${encodeURIComponent(id)}/pick`,
        { body: input },
      ),
    health: () => request<StatusResponse>('GET', '/health', { auth: false }),
    /** Validate with validateCreatePick first; the server rejects bad input with 400 INVALID_INPUT. */
    createPick: async (input: CreatePickInput, viewer?: string) => {
      if (input.proposedAt) await requireAvailabilitySupport(input, viewer);
      return request<CreatePickResponse>('POST', '/picks', { body: input, viewer });
    },
    /**
     * Join by code (any case, spaces ignored). 404 JOIN_CODE_NOT_FOUND for an unknown or expired
     * code, 409 PICK_CLOSED once the Pick is past swiping. Already in it: same { pickId }.
     */
    joinPick: (code: string) =>
      request<{ pickId: string }>('POST', '/picks/join', { body: { code } }),
    /** My display name (trimmed, 1–50 characters; 400 INVALID_INPUT otherwise). Only ever mine. */
    updateMe: (displayName: string) =>
      request<{ displayName: string }>('POST', '/me', { body: { displayName } }),
    /** My name, survey answers and whether onboarding is done (survey answers are API-only). */
    completeIdentity: (displayName: string, username: string, birthday?: Birthday | null) =>
      request<UserProfile>('POST', '/me/identity', {
        body: { displayName, username, ...(birthday !== undefined ? { birthday } : {}) },
      }),
    finishOptionalSetup: () =>
      request<{ optionalSetupPending: false }>('POST', '/me/optional-setup', { body: {} }),
    getMe: () => request<MeResponse>('GET', '/me'),
    /** While choosing a username: free or not, and an alternative when it's taken. */
    usernameAvailable: (username: string) =>
      request<{
        available: boolean;
        username: string | null;
        reason?: string;
        suggestion?: string;
      }>('GET', `/usernames/available?username=${encodeURIComponent(username)}`),
    /** Saves the survey (FR-02); even all-empty answers mark onboarding done. */
    savePreferences: (preferences: Preferences) =>
      request<{ preferences: Preferences; onboarded: true }>('POST', '/me/preferences', {
        body: { preferences },
      }),
    /** What WTW learned from my swipes, votes and winners; strongest first. */
    getLearnedTaste: () =>
      request<{ learned: import('@shared/api/profile.ts').LearnedTaste[] }>(
        'GET',
        '/me/learned-taste',
      ),
    /** "Reset what WTW learned": clears learning only, never my saved answers. */
    resetLearnedTaste: () => request<StatusResponse>('DELETE', '/me/learned-taste'),
    /** Alan's POST /push-tokens: this device's Expo push token, so Pick events reach it. */
    registerPushToken: (token: string, platform: 'ios' | 'android') =>
      request<StatusResponse>('POST', '/push-tokens', { body: { token, platform } }),
    /** Stop this device getting my pushes (call before signing out). Only ever my own token. */
    removePushToken: (token: string) =>
      request<StatusResponse>('POST', '/push-tokens/remove', { body: { token } }),
    /** Razin's DELETE /me: deletes my account and its data. Sign out afterwards. */
    deleteMe: () => request<StatusResponse>('DELETE', '/me'),

    // Groups (0012_groups.sql). Reads are RLS queries (queries.listMyGroups / getGroup).
    /** A draft Pick with everyone in the group already in it. 404 GROUP_NOT_FOUND if I'm not in it. */
    createGroupPick: async (input: CreatePickInput, groupId: string, viewer?: string) => {
      if (input.proposedAt) await requireAvailabilitySupport(input, viewer);
      return request<CreatePickResponse & { groupId: string; added: number }>('POST', '/picks', {
        body: { ...input, groupId },
        viewer,
      });
    },
    /** Host only: add friends to a draft or swiping Pick. 403 NOT_FRIENDS for anyone else. */
    inviteToPick: (pickId: string, userIds: string[]) =>
      request<{ added: number }>('POST', `${pickPath(pickId)}/invite`, { body: { userIds } }),
    createGroup: (name: string) => request<CreatedGroup>('POST', '/groups', { body: { name } }),
    /** Owner only. */
    renameGroup: (groupId: string, name: string) =>
      request<StatusResponse>('POST', `${groupPath(groupId)}/rename`, { body: { name } }),
    /** Owner only. Past Picks and their results stay. */
    deleteGroup: (groupId: string) =>
      request<StatusResponse>('POST', `${groupPath(groupId)}/delete`),
    /** Owner only; accepted friends only (403 NOT_FRIENDS). Already-members are skipped. */
    addGroupMembers: (groupId: string, userIds: string[]) =>
      request<{ invited: number; added: 0 }>('POST', `${groupPath(groupId)}/members`, {
        body: { userIds },
      }),
    /** Owner only. They keep past Picks; new group Picks won't include them. */
    removeGroupMember: (groupId: string, userId: string) =>
      request<StatusResponse>(
        'POST',
        `${groupPath(groupId)}/members/${encodeURIComponent(userId)}/remove`,
      ),
    /** Anyone but the owner (409 OWNER_CANNOT_LEAVE). */
    leaveGroup: (groupId: string) => request<StatusResponse>('POST', `${groupPath(groupId)}/leave`),
    /** Host only: a wtw://i/TOKEN link to share (7 days, unlimited uses unless maxUses). */
    createInvite: (input: { kind: InviteKind; targetId: string; maxUses?: number | null }) =>
      request<InviteLinkResponse>('POST', '/invites', { body: input }),
    /** Every unusable link is 404 INVITE_NOT_FOUND; too many failed joins is 429 RATE_LIMITED. */
    acceptInvite: (token: string) =>
      request<{ kind: InviteKind; targetId: string }>(
        'POST',
        `/invites/${encodeURIComponent(token)}/accept`,
      ),
    revokeInvite: (token: string) =>
      request<StatusResponse>('DELETE', `/invites/${encodeURIComponent(token)}`),
    /** Host only: stop (or allow) new people joining by code or link. */
    setLobbyLocked: (pickId: string, locked: boolean) =>
      request<{ locked: boolean }>('POST', `${pickPath(pickId)}/lock`, { body: { locked } }),
    listBlockedUsers: () =>
      request<{ users: import('@shared/api/safety.ts').BlockedUser[] }>('GET', '/blocks'),
    blockUser: async (userId: string) => {
      const result = await request<StatusResponse>('POST', `/blocks/${encodeURIComponent(userId)}`);
      photoChanged(userId);
      return result;
    },
    unblockUser: (userId: string) =>
      request<StatusResponse>('POST', `/blocks/${encodeURIComponent(userId)}/remove`),
    /** 10 a day; 404 for anything I can't see. */
    report: (input: import('@shared/api/safety.ts').ReportInput) =>
      request<StatusResponse>('POST', '/reports', { body: input }),
    /** The card's live taste type and its proof let Google places teach my taste (0056). */
    submitSwipe: (
      pickId: string,
      placeId: string,
      value: PreferenceValue,
      taste?: { tasteType?: string; tasteProof?: string },
    ) =>
      request<StatusResponse>('POST', `${pickPath(pickId)}/swipes`, {
        body: { placeId, value, ...tasteBody(taste) },
      }),
    /** Host only: closes swiping and ranks. Others get 403 FORBIDDEN. */
    rankPick: (pickId: string) => request<RankResponse>('POST', `${pickPath(pickId)}/rank`),

    /** Request-only Google names for at most five displayed, participant-authorized winners. */
    resolveRecentWinners: async (pickIds: string[]) => {
      const response = await request<{
        winners: import('@shared/api/recentWinners.ts').WinnerDisplay[];
      }>('POST', '/picks/recent-winners', { body: { pickIds } });
      return response.winners.map(({ pickId, ...place }) => ({
        pickId,
        place: candidateFromApi(place),
      }));
    },

    /** The Pick, my candidates in my own shuffled order, and my answers. */
    getPick: async (pickId: string): Promise<PickDetail> => {
      return pickDetailFromApi(await request<RawPickDetail>('GET', pickPath(pickId)));
    },
    /** Who's in and who's done (never what anyone answered). The Realtime fallback polls this. */
    getProgress: (pickId: string) => request<PickProgress>('GET', `${pickPath(pickId)}/progress`),
    /** Host only: draft -> swiping. Needs at least 2 participants. */
    respondAvailability: (
      pickId: string,
      revision: number,
      response: AvailabilityResponse,
      viewer: string,
    ) =>
      request<StatusResponse>('POST', `${pickPath(pickId)}/availability`, {
        body: { revision, response },
        viewer,
      }),
    changeProposedTime: (pickId: string, revision: number, proposedAt: string, viewer: string) =>
      request<StatusResponse>('POST', `${pickPath(pickId)}/proposed-time`, {
        body: { revision, proposedAt },
        viewer,
      }),
    startPick: (pickId: string) =>
      request<{ state: PickState; candidateCount: number }>('POST', `${pickPath(pickId)}/start`),
    /**
     * Host only: a new pool. After anyone has swiped the server answers 409 CONFIRM_REQUIRED
     * unless `confirm` is true, because it clears everyone's answers.
     */
    refreshPick: (pickId: string, confirm = false) =>
      request<{ candidateCount: number }>('POST', `${pickPath(pickId)}/refresh`, {
        body: { confirm },
      }),
    /** Host only. The reason (optional, up to 200 characters) shows in everyone's inbox. */
    cancelPick: (pickId: string, reason?: string) =>
      request<{ state: PickState }>('POST', `${pickPath(pickId)}/cancel`, {
        body: reason?.trim() ? { reason: reason.trim() } : undefined,
      }),
    /** Guests only: leave a Pick that hasn't finished. The host cancels instead. */
    leavePick: (pickId: string) => request<{ state: 'left' }>('POST', `${pickPath(pickId)}/leave`),
    /** Host only: close swiping now (rank -> clear winner or final vote). */
    closePick: (pickId: string) => request<CloseResponse>('POST', `${pickPath(pickId)}/close`),
    /** One changeable ballot among the finalists, while the Pick is in final_vote. */
    vote: (pickId: string, placeId: string, taste?: { tasteType?: string; tasteProof?: string }) =>
      request<StatusResponse>('POST', `${pickPath(pickId)}/vote`, {
        body: { placeId, ...tasteBody(taste) },
      }),
    /** Host only: tally now, before everyone has voted. */
    closeVote: (pickId: string) =>
      request<StatusResponse>('POST', `${pickPath(pickId)}/close-vote`),

    /** My friends, requests to me, and requests I sent (names only, never emails). */
    searchPeople: (query: string) =>
      request<{ people: PersonIdentity[] }>(
        'GET',
        `/friends/search?q=${encodeURIComponent(query)}`,
      ),
    getPerson: (id: string) => request<PersonIdentity>('GET', `/people/${encodeURIComponent(id)}`),
    addFriendByUsername: (username: string, targetId: string) =>
      request<{ status: 'sent'; relationship?: 'requested' | 'friends' }>(
        'POST',
        '/friends/username-requests',
        {
          body: { username, targetId },
        },
      ),
    listFriends: (viewer?: string) => request<FriendsList>('GET', '/friends', { viewer }),
    /** @deprecated Retired HTTP route: always rejects with 410 EMAIL_REQUESTS_RETIRED. */
    addFriend: (email: string) =>
      request<{ status: 'sent' }>('POST', '/friends/requests', { body: { email } }),
    /** Accept their request. 404 REQUEST_NOT_FOUND if it was withdrawn. */
    acceptFriend: (userId: string) =>
      request<{ status: 'accepted' }>('POST', `/friends/${encodeURIComponent(userId)}/accept`),
    /** Decline their request, cancel mine, or unfriend. Idempotent. */
    removeFriend: async (userId: string) => {
      const result = await request<StatusResponse>(
        'POST',
        `/friends/${encodeURIComponent(userId)}/remove`,
      );
      photoChanged(userId);
      return result;
    },
    /** A page of notifications, newest first.  */
    listNotifications: (before?: string, viewer?: string) =>
      request<ActivityPage>(
        'GET',
        `/notifications${before ? `?before=${encodeURIComponent(before)}` : ''}`,
        { viewer },
      ),
    revalidateNotifications(ids: string[], viewer: string, before?: string, includePage?: boolean) {
      return request<{ notifications: NotificationRow[]; page?: ActivityPage }>(
        'POST',
        '/notifications/revalidate',
        { viewer, body: { ids, before, includePage } },
      );
    },
    markNotificationRead: (id: string, viewer?: string) =>
      request<StatusResponse>('POST', `/notifications/${encodeURIComponent(id)}/read`, { viewer }),

    // After the winner (Alan): plan time, RSVP, "Did you go?", reasons, history, Pick again.
    getTimeSuggestions: (id: string, viewer: string) =>
      request<import('@shared/api/timeSuggestions.ts').TimeSuggestions>(
        'GET',
        `${pickPath(id)}/time-suggestions`,
        { viewer },
      ),
    suggestTime: (id: string, planAt: string, revision: number, viewer: string) =>
      request<{ id: string }>('POST', `${pickPath(id)}/time-suggestions`, {
        viewer,
        body: { planAt, revision },
      }),
    actOnTimeSuggestion: (
      id: string,
      suggestion: string,
      action: 'accept' | 'withdraw',
      revision: number,
      viewer: string,
    ) =>
      request<{ id: string }>(
        'POST',
        `${pickPath(id)}/time-suggestions/${encodeURIComponent(suggestion)}/${action}`,
        { viewer, body: { revision } },
      ),
    /** Plan time, RSVP and outcome counts (never who said what), plus my own answers. */
    getPlan: (pickId: string, viewer?: string) =>
      request<PlanSummary>('GET', `${pickPath(pickId)}/plan`, { viewer }),
    /** One plain-language sentence per finalist, once the Pick has closed. No numbers. */
    getReasons: (pickId: string) =>
      request<{ reasons: { placeId: string; rank: number; reason: string }[] }>(
        'GET',
        `${pickPath(pickId)}/reasons`,
      ),
    /** Host only, completed Picks: when the group is going. Must be within 30 days. */
    setPlanTime: (pickId: string, planAt: string) =>
      request<{ planAt: string }>('POST', `${pickPath(pickId)}/plan-time`, { body: { planAt } }),
    rsvp: (pickId: string, status: RsvpStatus, viewer?: string, revision?: number) =>
      request<StatusResponse>('POST', `${pickPath(pickId)}/rsvp`, {
        body: { status, ...(revision === undefined ? {} : { revision }) },
        viewer,
      }),
    /** "Did you go?" (and optionally "would you go again?"). Changeable. */
    recordOutcome: (pickId: string, went: boolean, again: boolean | null = null) =>
      request<StatusResponse>('POST', `${pickPath(pickId)}/outcome`, { body: { went, again } }),
    /** A new draft with the same people and settings; I host it. */
    pickAgain: (pickId: string) => request<CreatePickResponse>('POST', `${pickPath(pickId)}/again`),
    /** Completed Picks I was in, newest first; with a group id, that group's. */
    getMyPastMoves: (groupId?: string) =>
      request<PastMovesResult>(
        'GET',
        `/me/past-moves${groupId ? `?groupId=${encodeURIComponent(groupId)}` : ''}`,
      ),
    getUserPastMoves: (userId: string) =>
      request<PastMovesResult>('GET', `/users/${encodeURIComponent(userId)}/past-moves`),
    getHistory: (groupId?: string) =>
      request<{ picks: HistoryItem[] }>(
        'GET',
        groupId ? `/groups/${encodeURIComponent(groupId)}/history` : '/history',
      ),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

export const api: ApiClient = createApiClient(
  USE_MOCK
    ? {
        baseUrl: MOCK_API_BASE_URL,
        getAccessToken,
        getSession: () => auth.getSession(),
        refreshSession: refreshPhotoSession,
        fetch: mockFetch,
      }
    : {
        baseUrl: API_BASE_URL,
        getAccessToken,
        getSession: () => auth.getSession(),
        refreshSession: refreshPhotoSession,
        fetch: (url, init) => fetch(url, init),
      },
);
