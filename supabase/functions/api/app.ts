import { bodyLimit } from 'hono/body-limit';
import {
  parseLocationQuery,
  parseLocationSessionToken,
  validDiscoverLocationId,
  type DiscoverLocationSuggestion,
  type ResolvedDiscoverLocation,
} from '../_shared/api/discoverLocation.ts';
import {
  suggestTime,
  actOnTimeSuggestion,
  type TimeSuggestionsStore,
} from '../_shared/api/timeSuggestions.ts';
import { respondAvailability, changeProposedTime } from '../_shared/api/availability.ts';
import { AVAILABILITY_CAPABILITY } from '../_shared/domain/availability.ts';
import {
  parseRecentWinnerIds,
  resolveRecentWinners,
  type RecentWinnersStore,
} from '../_shared/api/recentWinners.ts';
import type { Candidate, Category } from '../_shared/places/types.ts';
import { normalizeUsername } from '../_shared/api/usernames.ts';
import {
  clientAddress,
  passwordLogin,
  usernameAvailability,
  type SignInStore,
} from '../_shared/api/signIn.ts';
import { parseFriendId } from '../_shared/api/friends.ts';
import type { PastMovesStore } from '../_shared/api/pastMoves.ts';
import { sendDirectMessage, type DirectChatStore } from '../_shared/api/directChat.ts';
import { sendGroupMessage, type GroupChatStore } from '../_shared/api/groupChat.ts';
import {
  parseIdentity,
  parseProfileDetails,
  type UserProfilesStore,
} from '../_shared/api/userProfiles.ts';
import {
  parseGroupInvitationDecision,
  type GroupInvitationsStore,
} from '../_shared/api/groupInvitations.ts';
import { parseGroupIdea, type GroupIdeasStore } from '../_shared/api/groupIdeas.ts';
import { parseId } from '../_shared/api/groups.ts';
import { cleanupCache, type CacheCleanupStore } from '../_shared/api/cacheCleanup.ts';
import {
  parseHang,
  respondHang,
  hangPick,
  isHangPost,
  validHangPosts,
  type HangStore,
} from '../_shared/api/hang.ts';
import {
  discover,
  DISCOVER_PHOTO_NAME,
  parseDiscover,
  withPhotos,
  type ResolvePhoto,
} from '../_shared/api/discover.ts';
import type { DiscoverPreferences } from '../_shared/domain/discoverScore.ts';
import { parseCreatePick } from '../_shared/api/lifecycle.ts';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { ApiError, errorResponse, parseSwipe } from '../_shared/api/errors.ts';
import { bodyTaste, recordGoogleTaste } from '../_shared/api/tasteSignals.ts';
import { swipe, type HeartbeatStore } from '../_shared/api/heartbeat.ts';
import { getProgress, type ProgressStore } from '../_shared/api/progress.ts';
import {
  cancelPick,
  leavePick,
  getPick,
  refreshPick,
  startPick,
  type LifecycleStore,
} from '../_shared/api/lifecycle.ts';
import { closePick, type ClosingStore } from '../_shared/api/closing.ts';
import {
  castVote,
  closeVote,
  parseVote,
  settleIfEveryoneVoted,
  type VotingStore,
} from '../_shared/api/voting.ts';
import type { PoolBuilder } from '../_shared/places/pool.ts';
import type { PickPlaces } from '../_shared/places/pickPlaces.ts';
import { joinPick, type JoinStore } from '../_shared/api/join.ts';
import { authorizeSweep, sweepDeadlines, type SweepStore } from '../_shared/api/sweep.ts';
import {
  acceptFriend,
  listFriends,
  removeFriend,
  type FriendsStore,
} from '../_shared/api/friends.ts';
import {
  listNotifications,
  markNotificationRead,
  registerPushToken,
  revalidateNotifications,
  unregisterPushToken,
  type NotifyStore,
} from '../_shared/api/notify.ts';
import {
  getLearnedTaste,
  getMe,
  resetLearnedTaste,
  updateMe,
  updatePreferences,
  type ProfileStore,
} from '../_shared/api/profile.ts';
import {
  addGroupMembers,
  createGroup,
  createPickMaybeForGroup,
  deleteGroup,
  inviteToPick,
  leaveGroup,
  removeGroupMember,
  renameGroup,
  type GroupsStore,
} from '../_shared/api/groups.ts';
import {
  getHistory,
  getPlan,
  getReasons,
  pickAgain,
  recordOutcome,
  rsvp,
  setPlanTime,
  type PlansStore,
} from '../_shared/api/plans.ts';
import {
  blockUser,
  createReport,
  setLobbyLocked,
  unblockUser,
  type SafetyStore,
} from '../_shared/api/safety.ts';
import {
  acceptInvite,
  createInvite,
  revokeInvite,
  type InviteStore,
} from '../_shared/api/invites.ts';
import { deleteAccount, type AccountStore } from '../_shared/api/account.ts';
import { parseAvatarRevision, readAvatarBody, type AvatarStore } from '../_shared/api/avatars.ts';

/** No JSON route needs more; caps parse cost on hostile bodies (avatars have their own 1 MiB cap). */
const MAX_JSON_BYTES = 64 * 1024;

async function readJsonBody(c: { req: { text(): Promise<string> } }): Promise<unknown> {
  const raw = await c.req.text();
  if (!raw) return undefined;
  if (raw.length > MAX_JSON_BYTES) {
    throw new ApiError(400, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON');
  }
}

export function createApp(
  deps: {
    getUser(req: Request): Promise<{ id: string }>;
    runInBackground?(work: Promise<void>): void;
    store: HeartbeatStore;
    progressStore?: ProgressStore;
    availabilityEnabled?: boolean;
    timeSuggestionsEnabled?: boolean;
    timeSuggestionsStore?: TimeSuggestionsStore;
    lifecycleStore: LifecycleStore;
    poolBuilder: PoolBuilder;
    pickPlaces?: PickPlaces;
    recentWinnersStore?: RecentWinnersStore;
    winnerDetails?: (placeId: string, category: Category) => Promise<Candidate | null>;
    closingStore: ClosingStore & VotingStore;
    joinStore?: JoinStore;
    friendsStore?: FriendsStore;
    profileStore?: ProfileStore;
    userProfilesStore?: UserProfilesStore;
    signInStore?: SignInStore;
    groupsStore?: GroupsStore;
    groupInvitationsStore?: GroupInvitationsStore;
    groupIdeasStore?: GroupIdeasStore;
    groupChatStore?: GroupChatStore;
    directChatStore?: DirectChatStore;
    safetyStore?: SafetyStore;
    inviteStore?: InviteStore;
    accountStore?: AccountStore;
    avatarStore?: AvatarStore;
    retryAccountDeletions?: () => Promise<{ attempted: number; failed: number }>;
    sweepStore?: SweepStore;
    notifyStore?: NotifyStore;
    plansStore?: PlansStore;
    pastMovesStore?: PastMovesStore;
    cacheCleanupStore?: CacheCleanupStore;
    hangStore?: HangStore;
    cronSecret?: string;
    discoverPool?: PoolBuilder;
    discoverPhoto?: ResolvePhoto;
    discoverLocations?: {
      suggest(query: string, signal?: AbortSignal, sessionToken?: string): Promise<DiscoverLocationSuggestion[]>;
      resolve(id: string, signal?: AbortSignal, sessionToken?: string): Promise<ResolvedDiscoverLocation | null>;
    };
    discoverStore?: {
      preferences(userId: string): Promise<DiscoverPreferences>;
      saved(userId: string): Promise<{ placeId: string; createdAt: string }[]>;
      save(userId: string, placeId: string): Promise<void>;
      remove(userId: string, placeId: string): Promise<void>;
    };
    checkLimit?: (
      scope: 'create' | 'start' | 'refresh' | 'discover' | 'discover_photo' | 'discover_location',
      userId: string,
      pickId?: string,
    ) => Promise<void>;
    refreshHours?: Parameters<typeof getPick>[3];
  },
  basePath = '',
) {
  const app = new Hono().basePath(basePath);
  app.use(
    '*',
    cors({
      origin: '*',
      allowHeaders: ['Authorization', 'Content-Type', 'apikey', 'x-client-info'],
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    }),
  );
  app.onError((error, c) => {
    const response = errorResponse(error);
    return c.json(response.body, response.status);
  });
  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }, 404));
  app.get('/health', (c) => c.json({ status: 'ok' }));
  app.get('/avatars/capabilities', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    if (!deps.avatarStore?.capabilities)
      throw new ApiError(503, 'PHOTO_UNAVAILABLE', 'Photo capabilities unavailable');
    return c.json(await deps.avatarStore.capabilities(user.id));
  });
  app.post('/avatars/resolve', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    const body = (await readJsonBody(c)) as { userIds?: unknown } | null;
    if (!body || !Array.isArray(body.userIds) || body.userIds.length > 100)
      throw new ApiError(400, 'INVALID_INPUT', 'Expected up to 100 user IDs');
    const ids = [...new Set(body.userIds.map((id) => parseId(id, 'user id')))];
    if (!deps.avatarStore?.resolve)
      throw new ApiError(503, 'PHOTO_UNAVAILABLE', 'Photos unavailable');
    return c.json(await deps.avatarStore.resolve(user.id, ids));
  });
  // No-store applies to errors as well as successful image responses.
  app.use('/me/avatar', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  app.use('/users/:id/avatar', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  app.post('/me/avatar', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.avatarStore) throw new ApiError(503, 'PHOTO_UNAVAILABLE', 'Photos unavailable');
    const revision = parseAvatarRevision(c.req.query('revision'));
    const bytes = await readAvatarBody(c.req.raw);
    return c.json(await deps.avatarStore.upload(user.id, revision, bytes));
  });
  app.delete('/me/avatar', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.avatarStore) throw new ApiError(503, 'PHOTO_UNAVAILABLE', 'Photos unavailable');
    return c.json(
      await deps.avatarStore.remove(user.id, parseAvatarRevision(c.req.query('revision'))),
    );
  });
  app.get('/users/:id/avatar', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.avatarStore) throw new ApiError(503, 'PHOTO_UNAVAILABLE', 'Photos unavailable');
    const bytes = await deps.avatarStore.read(
      user.id,
      parseId(c.req.param('id'), 'user id'),
      parseAvatarRevision(c.req.query('revision')),
    );
    return new Response(new Uint8Array(bytes).buffer, {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        Vary: 'Authorization',
      },
    });
  });
  app.post('/internal/sweep', async (c) => {
    authorizeSweep(c.req.header('x-cron-secret'), deps.cronSecret);
    if (!deps.sweepStore) {
      throw new ApiError(503, 'SERVER_NOT_CONFIGURED', 'Deadline automation is not configured');
    }
    const result = await sweepDeadlines(deps.sweepStore, deps.closingStore);
    const cacheCleanup = await cleanupCache(deps.cacheCleanupStore);
    let avatarCleanup: 'ok' | 'partial_failure' = 'ok';
    try {
      await deps.avatarStore?.cleanup();
    } catch {
      avatarCleanup = 'partial_failure';
    }
    let accountDeletionCleanup;
    try {
      accountDeletionCleanup = await deps.retryAccountDeletions?.();
    } catch {
      accountDeletionCleanup = { status: 'partial_failure' };
    }
    console.info(
      JSON.stringify({
        service: 'sweep',
        event: 'photo_maintenance',
        avatarCleanup,
        accountDeletionCleanup,
      }),
    );
    console.info(JSON.stringify({ service: 'sweep', event: 'cache_cleanup', ...cacheCleanup }));
    const status =
      result.status === 'ok' && cacheCleanup.status !== 'partial_failure'
        ? 'ok'
        : 'partial_failure';
    return c.json(
      { ...result, status, cacheCleanup, avatarCleanup, accountDeletionCleanup },
      status === 'ok' ? 200 : 503,
    );
  });
  app.get('/hang', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.hangStore) throw new ApiError(503, 'HANG_UNAVAILABLE', 'Hang posts unavailable');
    c.header('Cache-Control', 'private, no-store');
    return c.json({
      posts: validHangPosts(await deps.hangStore.listOwn(user.id, new Date().toISOString())),
      sharedAvailable: true,
      notice: '',
    });
  });
  app.get('/hang/:id', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.hangStore) throw new ApiError(503, 'HANG_UNAVAILABLE', 'Hang posts unavailable');
    c.header('Cache-Control', 'private, no-store');
    const post = await deps.hangStore.load(c.req.param('id'), user.id);
    if (!isHangPost(post)) throw new ApiError(404, 'HANG_NOT_FOUND', 'Hang post not found');
    return c.json(post);
  });
  app.post('/hang', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const input = parseHang(await readJsonBody(c));
    if (!deps.hangStore) throw new ApiError(503, 'HANG_UNAVAILABLE', 'Hang posts unavailable');
    const { recipientIds, ...post } = await deps.hangStore.create(user.id, input);
    if (recipientIds?.length && deps.hangStore.notifier) {
      const delivery = deps.hangStore.notifier(
        recipientIds,
        'hang_invite',
        null,
        { hangId: post.id },
        { inboxRecorded: true },
      );
      if (deps.runInBackground) deps.runInBackground(delivery);
      else await delivery;
    }
    return c.json(post, 201);
  });
  app.post('/hang/:id/respond', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.hangStore) throw new ApiError(503, 'HANG_UNAVAILABLE', 'Hang posts unavailable');
    return c.json(
      await respondHang(deps.hangStore, c.req.param('id'), user.id, await readJsonBody(c)),
    );
  });
  app.post('/hang/:id/pick', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.hangStore) throw new ApiError(503, 'HANG_UNAVAILABLE', 'Hang posts unavailable');
    return c.json(
      await hangPick(deps.hangStore, c.req.param('id'), user.id, new Date(), await readJsonBody(c)),
    );
  });
  app.post('/picks/:id/swipes', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    const pickId = c.req.param('id');
    const result = await swipe(deps.store, pickId, user.id, body);
    // Google places teach with the type the app has live (0056); never fails the swipe.
    await recordGoogleTaste(
      deps.lifecycleStore,
      user.id,
      pickId,
      parseSwipe(body).placeId,
      'swipe',
      bodyTaste(body).type,
      bodyTaste(body).proof,
    );
    // The swipe is already saved, so a failed auto-close must not turn it into
    // an error; the next swipe, the host, or the deadline sweep closes it instead.
    try {
      await closePick(deps.closingStore, pickId, 'system', null);
    } catch (error) {
      console.error(
        'auto-close after swipe failed',
        error instanceof Error ? error.name : 'unknown',
      );
    }
    return c.json(result);
  });
  // Legacy alias of /close: routes through the canonical closer so the final vote
  // always gets vote_deadline_at and the deadline sweep can finish it.
  app.post('/picks/:id/rank', async (c) => {
    const user = await deps.getUser(c.req.raw);
    return c.json(await closePick(deps.closingStore, c.req.param('id'), 'host', user.id));
  });
  // Live progress (counts only). The app polls this when Realtime is unavailable.
  app.get('/picks/:id/progress', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.progressStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Progress is not available');
    const progress = await getProgress(deps.progressStore, c.req.param('id'), user.id);
    if (progress.availability && c.req.header('X-Client-Info') !== AVAILABILITY_CAPABILITY)
      throw new ApiError(409, 'UPDATE_REQUIRED', 'Update WTW to open this availability Pick.');
    return c.json(progress);
  });
  app.post(
    '/discover/locations',
    bodyLimit({
      maxSize: 2048,
      onError: () => {
        throw new ApiError(400, 'INVALID_INPUT', 'Location query is too long');
      },
    }),
    async (c) => {
      c.header('Cache-Control', 'private, no-store');
      const user = await deps.getUser(c.req.raw);
      const body = await c.req.json().catch(() => null);
      const query = parseLocationQuery(body);
      const sessionToken = parseLocationSessionToken(body?.sessionToken);
      if (!deps.discoverLocations || !deps.checkLimit)
        throw new ApiError(503, 'LOCATION_UNAVAILABLE', 'Location search is unavailable');
      await deps.checkLimit('discover_location', user.id);
      const suggestions = await deps.discoverLocations
        .suggest(query, c.req.raw.signal, sessionToken)
        .catch(() => {
          throw new ApiError(503, 'LOCATION_UNAVAILABLE', 'Location search is unavailable');
        });
      return c.json({ suggestions });
    },
  );
  app.get('/discover/locations/:id', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    const id = c.req.param('id');
    const sessionToken = parseLocationSessionToken(c.req.query('sessionToken'));
    if (!validDiscoverLocationId(id))
      throw new ApiError(400, 'INVALID_INPUT', 'Invalid location identifier');
    if (!deps.discoverLocations || !deps.checkLimit)
      throw new ApiError(503, 'LOCATION_UNAVAILABLE', 'Location search is unavailable');
    await deps.checkLimit('discover_location', user.id);
    const location = await deps.discoverLocations.resolve(id, c.req.raw.signal, sessionToken).catch(() => {
      throw new ApiError(503, 'LOCATION_UNAVAILABLE', 'Could not look up that location');
    });
    if (!location) throw new ApiError(404, 'LOCATION_NOT_FOUND', 'That location is unavailable');
    return c.json({ location });
  });
  app.get('/discover', async (c) => {
    const user = await deps.getUser(c.req.raw);
    c.header('Cache-Control', 'private, no-store');
    const requests = parseDiscover(new URL(c.req.url).searchParams);
    if (!deps.discoverStore || !deps.discoverPool)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Discover is unavailable');
    await deps.checkLimit?.('discover', user.id);
    const result = await discover(
      deps.discoverPool,
      requests,
      await deps.discoverStore.preferences(user.id),
    );
    // photos=lazy clients load each cover from /discover/photo when its card is on screen.
    // Older clients still get photos up front, each one counted against the same daily photo
    // limit; past it their places just show without a cover.
    const resolvePhoto = deps.discoverPhoto;
    return c.json({
      ...result,
      places:
        resolvePhoto && c.req.query('photos') !== 'lazy'
          ? await withPhotos(result.places, async (name) => {
              await deps.checkLimit?.('discover_photo', user.id);
              return resolvePhoto(name);
            })
          : result.places,
      notice: result.fallback
        ? 'Showing fixture places. Live places may be unavailable or the daily provider limit reached.'
        : null,
    });
  });
  // One billed Google call per request, so it has its own daily per-user limit.
  app.get('/discover/photo', async (c) => {
    const user = await deps.getUser(c.req.raw);
    c.header('Cache-Control', 'private, no-store');
    const name = c.req.query('name') ?? '';
    if (name.length > 512 || !DISCOVER_PHOTO_NAME.test(name))
      throw new ApiError(400, 'INVALID_INPUT', 'Invalid photo');
    if (!deps.discoverPhoto) throw new ApiError(503, 'PHOTO_UNAVAILABLE', 'Photos unavailable');
    await deps.checkLimit?.('discover_photo', user.id);
    try {
      return c.json({ photoUrl: await deps.discoverPhoto(name) });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'PHOTO_UNAVAILABLE', 'Photo unavailable');
    }
  });
  app.get('/saved', async (c) => {
    const user = await deps.getUser(c.req.raw);
    c.header('Cache-Control', 'private, no-store');
    if (!deps.discoverStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Saved places unavailable');
    return c.json({ places: await deps.discoverStore.saved(user.id) });
  });
  for (const method of ['post', 'delete'] as const) {
    app[method]('/saved/:placeId', async (c) => {
      const user = await deps.getUser(c.req.raw);
      const placeId = c.req.param('placeId');
      if (!placeId.trim() || placeId.length > 256 || /[\u0000-\u001f]/.test(placeId))
        throw new ApiError(400, 'INVALID_INPUT', 'Invalid place ID');
      if (!deps.discoverStore)
        throw new ApiError(503, 'NOT_CONFIGURED', 'Saved places unavailable');
      if (method === 'post') await deps.discoverStore.save(user.id, placeId);
      else await deps.discoverStore.remove(user.id, placeId);
      return c.json({ status: 'ok' });
    });
  }
  app.post('/picks', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    const input = parseCreatePick(body);
    if (
      input.proposedAt &&
      (!deps.availabilityEnabled || c.req.header('X-Client-Info') !== AVAILABILITY_CAPABILITY)
    )
      throw new ApiError(
        409,
        'AVAILABILITY_NOT_ENABLED',
        'Availability Picks require the updated WTW app and an enabled server.',
      );
    await deps.checkLimit?.('create', user.id);
    // With { groupId }, everyone in the group is added too (0012_groups.sql).
    const created = await createPickMaybeForGroup(
      deps.lifecycleStore,
      deps.groupsStore,
      user.id,
      body,
    );
    if (input.proposedAt) {
      try {
        await startPick(
          deps.lifecycleStore,
          deps.poolBuilder,
          created.pickId,
          user.id,
          () => deps.checkLimit?.('start', user.id, created.pickId) ?? Promise.resolve(),
          true,
        );
      } catch (error) {
        await deps.lifecycleStore.cancel(created.pickId, user.id, null).catch(() => {});
        throw error;
      }
      const ready = await deps.lifecycleStore.load(created.pickId, user.id);
      await deps.lifecycleStore.notifier?.(
        ready?.participantIds.filter((id) => id !== user.id) ?? [],
        'pick_started',
        created.pickId,
      );
      return c.json({ ...created, state: 'swiping' as const }, 201);
    }
    return c.json(created, 201);
  });
  app.post('/picks/recent-winners', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    const ids = parseRecentWinnerIds(await readJsonBody(c));
    if (!deps.recentWinnersStore || !deps.winnerDetails)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Recent winners unavailable');
    return c.json({
      winners: await resolveRecentWinners(
        deps.recentWinnersStore,
        user.id,
        ids,
        deps.winnerDetails,
      ),
    });
  });
  app.get('/picks/capabilities', async (c) => {
    await deps.getUser(c.req.raw);
    c.header('Cache-Control', 'private, no-store');
    return c.json({
      availabilityFirst: !!deps.availabilityEnabled,
      availabilityMode: 'immediate',
      ...(deps.timeSuggestionsEnabled ? { timeSuggestions: true } : {}),
    });
  });
  app.get('/picks/:id', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    const pick = await getPick(
      deps.lifecycleStore,
      c.req.param('id'),
      user.id,
      deps.refreshHours,
      deps.pickPlaces,
      c.req.header('X-Client-Info') === AVAILABILITY_CAPABILITY,
    );
    if (pick.availability && c.req.header('X-Client-Info') !== AVAILABILITY_CAPABILITY)
      throw new ApiError(409, 'UPDATE_REQUIRED', 'Update WTW to open this availability Pick.');
    return c.json(pick);
  });
  app.post('/picks/:id/availability', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.lifecycleStore.availability)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Availability is unavailable');
    const result = await respondAvailability(
      deps.lifecycleStore.availability,
      c.req.param('id'),
      user.id,
      await readJsonBody(c),
    );
    await closePick(deps.closingStore, c.req.param('id'), 'system', null);
    return c.json(result);
  });
  app.post('/picks/:id/proposed-time', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.lifecycleStore.availability)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Availability is unavailable');
    return c.json(
      await changeProposedTime(
        deps.lifecycleStore.availability,
        c.req.param('id'),
        user.id,
        await readJsonBody(c),
      ),
    );
  });
  app.post('/picks/:id/start', async (c) => {
    const user = await deps.getUser(c.req.raw);
    return c.json(
      await startPick(
        deps.lifecycleStore,
        deps.poolBuilder,
        c.req.param('id'),
        user.id,
        () => deps.checkLimit?.('start', user.id, c.req.param('id')) ?? Promise.resolve(),
        c.req.header('X-Client-Info') === AVAILABILITY_CAPABILITY,
      ),
    );
  });
  app.post('/picks/:id/refresh', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    return c.json(
      await refreshPick(
        deps.lifecycleStore,
        deps.poolBuilder,
        c.req.param('id'),
        user.id,
        body,
        () => deps.checkLimit?.('refresh', user.id, c.req.param('id')) ?? Promise.resolve(),
      ),
    );
  });
  app.post('/picks/:id/cancel', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    return c.json(await cancelPick(deps.lifecycleStore, c.req.param('id'), user.id, body));
  });
  app.post('/picks/:id/leave', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const pickId = c.req.param('id');
    const result = await leavePick(deps.lifecycleStore, pickId, user.id);
    // With them gone, everyone left may already be done; never fails the leave.
    try {
      await closePick(deps.closingStore, pickId, 'system', null);
      await settleIfEveryoneVoted(deps.closingStore, pickId);
    } catch (error) {
      console.error(
        'auto-close after leave failed',
        error instanceof Error ? error.name : 'unknown',
      );
    }
    return c.json(result);
  });
  app.post('/picks/:id/close', async (c) => {
    const user = await deps.getUser(c.req.raw);
    return c.json(await closePick(deps.closingStore, c.req.param('id'), 'host', user.id));
  });
  app.post('/picks/:id/vote', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    const result = await castVote(deps.closingStore, c.req.param('id'), user.id, body);
    await recordGoogleTaste(
      deps.lifecycleStore,
      user.id,
      c.req.param('id'),
      parseVote(body),
      'vote',
      bodyTaste(body).type,
      bodyTaste(body).proof,
    );
    return c.json(result);
  });
  app.post('/picks/:id/close-vote', async (c) => {
    const user = await deps.getUser(c.req.raw);
    return c.json(await closeVote(deps.closingStore, c.req.param('id'), user.id));
  });
  // Join by code (Lobby code / QR / wtw://join/CODE). Static path, so it never
  // matches /picks/:id routes.
  app.post('/picks/join', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    if (!deps.joinStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Joining is not available');
    return c.json(await joinPick(deps.joinStore, user.id, body));
  });
  // Friends: one row per pair (0008_friendships.sql). The user is authenticated
  // before the store is checked, like /picks/join.
  const friends = async (c: { req: { raw: Request } }) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.friendsStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Friends are not available');
    return { user, store: deps.friendsStore };
  };
  app.get('/friends/search', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await friends(c);
    const query = normalizeUsername(c.req.query('q'), true);
    if (!store.search) throw new ApiError(503, 'NOT_CONFIGURED', 'Username search unavailable');
    return c.json({ people: await store.search(user.id, query) });
  });
  app.get('/people/:id', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await friends(c);
    if (!store.person) throw new ApiError(503, 'NOT_CONFIGURED', 'Profile lookup unavailable');
    return c.json(await store.person(user.id, parseFriendId(c.req.param('id'))));
  });
  app.post('/friends/username-requests', async (c) => {
    const { user, store } = await friends(c);
    const body = (await readJsonBody(c)) as { username?: unknown; targetId?: unknown } | null;
    const username = normalizeUsername(body?.username, true);
    const targetId = parseFriendId(typeof body?.targetId === 'string' ? body.targetId : '');
    if (!store.requestUsername)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Username requests unavailable');
    const { notificationId, ...result } = await store.requestUsername(user.id, username, targetId);
    if (notificationId && deps.lifecycleStore.notifier) {
      const delivery = deps.lifecycleStore.notifier(
        [targetId],
        'friend_request',
        null,
        {},
        {
          inboxRecorded: true,
          notificationId,
        },
      );
      if (deps.runInBackground) deps.runInBackground(delivery);
      else await delivery;
    }
    return c.json(result);
  });
  app.get('/friends', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await friends(c);
    return c.json(await listFriends(store, user.id));
  });
  app.post('/friends/requests', async (c) => {
    await deps.getUser(c.req.raw);
    throw new ApiError(410, 'EMAIL_REQUESTS_RETIRED', 'Find friends by username instead');
  });
  app.post('/friends/:id/accept', async (c) => {
    const { user, store } = await friends(c);
    return c.json(await acceptFriend(store, user.id, c.req.param('id')));
  });
  app.post('/friends/:id/remove', async (c) => {
    const { user, store } = await friends(c);
    return c.json(await removeFriend(store, user.id, c.req.param('id')));
  });
  // The caller's own display name ("what should we call you?" and the Profile tab).
  // The row is always the verified caller's; the body cannot name another user.
  app.post('/me', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    if (!deps.profileStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Profiles are not available');
    return c.json(await updateMe(deps.profileStore, user.id, body));
  });
  // My paginated inbox (newest 50 per page) and push registration. Always the verified caller's own rows.
  app.get('/notifications', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    return c.json(await listNotifications(requireNotify(), user.id, c.req.query('before')));
  });
  app.post('/notifications/revalidate', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    return c.json(await revalidateNotifications(requireNotify(), user.id, await readJsonBody(c)));
  });
  app.post('/notifications/:id/read', async (c) => {
    const user = await deps.getUser(c.req.raw);
    return c.json(await markNotificationRead(requireNotify(), c.req.param('id'), user.id));
  });
  app.post('/push-tokens', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    return c.json(await registerPushToken(requireNotify(), user.id, body));
  });
  app.post('/push-tokens/remove', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    return c.json(await unregisterPushToken(requireNotify(), user.id, body));
  });
  // After the winner: plan time, RSVP, "Did you go?", reasons, history, Pick again.
  // Membership, host and state are rechecked inside each RPC (0013_plans_rsvp.sql).
  app.get('/picks/:id/plan', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    return c.json(await getPlan(requirePlans(), c.req.param('id'), user.id));
  });
  app.get('/picks/:id/reasons', async (c) => {
    const user = await deps.getUser(c.req.raw);
    return c.json(await getReasons(requirePlans(), c.req.param('id'), user.id));
  });
  const requireTimeSuggestions = () => {
    if (!deps.timeSuggestionsEnabled || !deps.timeSuggestionsStore)
      throw new ApiError(
        409,
        'TIME_SUGGESTIONS_DISABLED',
        'Time suggestions are not enabled on this server.',
      );
    return deps.timeSuggestionsStore;
  };
  app.get('/picks/:id/time-suggestions', async (c) => {
    const user = await deps.getUser(c.req.raw);
    c.header('Cache-Control', 'private, no-store');
    return c.json(await requireTimeSuggestions().load(c.req.param('id'), user.id));
  });
  app.post('/picks/:id/time-suggestions', async (c) => {
    const user = await deps.getUser(c.req.raw);
    return c.json(
      await suggestTime(
        requireTimeSuggestions(),
        c.req.param('id'),
        user.id,
        await readJsonBody(c),
      ),
    );
  });
  app.post('/picks/:id/time-suggestions/:suggestion/:action', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const action = c.req.param('action');
    if (action !== 'accept' && action !== 'withdraw')
      throw new ApiError(404, 'NOT_FOUND', 'Not found');
    return c.json(
      await actOnTimeSuggestion(
        requireTimeSuggestions(),
        c.req.param('id'),
        user.id,
        c.req.param('suggestion'),
        action,
        await readJsonBody(c),
      ),
    );
  });
  app.post('/picks/:id/plan-time', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    return c.json(await setPlanTime(requirePlans(), c.req.param('id'), user.id, body));
  });
  app.post('/picks/:id/rsvp', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    return c.json(
      await rsvp(requirePlans(), c.req.param('id'), user.id, body, !!deps.timeSuggestionsEnabled),
    );
  });
  app.post('/picks/:id/outcome', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    return c.json(await recordOutcome(requirePlans(), c.req.param('id'), user.id, body));
  });
  app.post('/picks/:id/again', async (c) => {
    const user = await deps.getUser(c.req.raw);
    // A new draft, so it counts against the same daily create limit as POST /picks.
    await deps.checkLimit?.('create', user.id);
    return c.json(await pickAgain(requirePlans(), c.req.param('id'), user.id), 201);
  });
  const pastMoves = async (
    c: { req: { raw: Request; query(name: string): string | undefined } },
    targetId?: string,
  ) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.pastMovesStore)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Past Moves are unavailable');
    const group = c.req.query('groupId');
    return deps.pastMovesStore.list(
      user.id,
      targetId ? parseId(targetId, 'user id') : user.id,
      group ? parseId(group, 'group id') : null,
    );
  };
  app.get('/me/past-moves', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    return c.json(await pastMoves(c));
  });
  app.get('/users/:id/past-moves', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    return c.json(await pastMoves(c, c.req.param('id')));
  });
  app.get('/history', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    return c.json(await getHistory(requirePlans(), user.id));
  });
  app.get('/groups/:id/history', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    return c.json(await getHistory(requirePlans(), user.id, c.req.param('id')));
  });
  function requirePlans(): PlansStore {
    if (!deps.plansStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Plans are not available');
    return deps.plansStore;
  }
  function requireNotify(): NotifyStore {
    if (!deps.notifyStore) {
      throw new ApiError(503, 'NOT_CONFIGURED', 'Notifications are not available');
    }
    return deps.notifyStore;
  }
  // My name, survey answers and whether onboarding is done. Preferences are private
  // (no client column grant), so the app reads them here rather than through RLS.
  app.get('/me', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    if (!deps.profileStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Profiles are not available');
    return c.json(await getMe(deps.profileStore, user.id));
  });
  // The onboarding survey (FR-02); also "Edit preferences" on the Profile tab.
  app.post('/me/preferences', async (c) => {
    const user = await deps.getUser(c.req.raw);
    const body = await readJsonBody(c);
    if (!deps.profileStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Profiles are not available');
    return c.json(await updatePreferences(deps.profileStore, user.id, body));
  });
  // What WTW learned from my swipes, votes and winners (0047); private to me.
  app.get('/me/learned-taste', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    if (!deps.profileStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Profiles are not available');
    return c.json(await getLearnedTaste(deps.profileStore, user.id));
  });
  app.delete('/me/learned-taste', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.profileStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Profiles are not available');
    return c.json(await resetLearnedTaste(deps.profileStore, user.id));
  });
  // Groups (0012_groups.sql). Authenticate first, then check the store, like /picks/join.
  const groups = async (c: { req: { raw: Request } }) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.groupsStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Groups are not available');
    return { user, store: deps.groupsStore };
  };
  app.post('/picks/:id/invite', async (c) => {
    const { user, store } = await groups(c);
    return c.json(
      await inviteToPick(
        store,
        user.id,
        c.req.param('id'),
        await readJsonBody(c),
        deps.lifecycleStore.notifier,
      ),
    );
  });
  // Group Ideas use the existing POST mutation convention; the update replaces editable fields.
  const ideas = async (c: { req: { raw: Request; param(name: string): string } }) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.groupIdeasStore)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Group Ideas are not available');
    return { user, store: deps.groupIdeasStore, groupId: parseId(c.req.param('id'), 'group id') };
  };
  app.get('/groups/:id/ideas', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store, groupId } = await ideas(c);
    return c.json({ ideas: await store.list(user.id, groupId) });
  });
  app.get('/groups/:id/ideas/:ideaId', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store, groupId } = await ideas(c);
    return c.json(await store.get(user.id, groupId, parseId(c.req.param('ideaId'), 'idea id')));
  });
  app.post('/groups/:id/ideas', async (c) => {
    const { user, store, groupId } = await ideas(c);
    return c.json(await store.create(user.id, groupId, parseGroupIdea(await readJsonBody(c))), 201);
  });
  app.post('/groups/:id/ideas/:ideaId', async (c) => {
    const { user, store, groupId } = await ideas(c);
    return c.json(
      await store.update(
        user.id,
        groupId,
        parseId(c.req.param('ideaId'), 'idea id'),
        parseGroupIdea(await readJsonBody(c)),
      ),
    );
  });
  app.delete('/groups/:id/ideas/:ideaId', async (c) => {
    const { user, store, groupId } = await ideas(c);
    await store.delete(user.id, groupId, parseId(c.req.param('ideaId'), 'idea id'));
    return c.json({ status: 'ok' });
  });
  const groupInvitations = async (c: { req: { raw: Request } }) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.groupInvitationsStore)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Group invitations are unavailable');
    return { user, store: deps.groupInvitationsStore };
  };
  app.get('/group-invitations', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await groupInvitations(c);
    return c.json({ invitations: await store.list(user.id) });
  });
  app.get('/groups/:id/invitations', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await groupInvitations(c);
    return c.json({
      invitations: await store.list(user.id, parseId(c.req.param('id'), 'group id')),
    });
  });
  app.post('/group-invitations/:id/respond', async (c) => {
    const { user, store } = await groupInvitations(c);
    return c.json(
      await store.resolve(
        user.id,
        parseId(c.req.param('id'), 'invitation id'),
        parseGroupInvitationDecision(await readJsonBody(c)),
      ),
    );
  });
  const userProfiles = async (c: { req: { raw: Request } }) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.userProfilesStore)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Profile details are unavailable');
    return { user, store: deps.userProfilesStore };
  };
  const chat = async (c: { req: { raw: Request; param(name: string): string } }) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.groupChatStore)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Group chat is unavailable');
    return { user, store: deps.groupChatStore, groupId: parseId(c.req.param('id'), 'group id') };
  };
  const direct = async (c: { req: { raw: Request } }) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.directChatStore)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Direct messages are unavailable');
    return { user, store: deps.directChatStore };
  };
  app.post('/conversations', async (c) => {
    const { user, store } = await direct(c);
    const body = (await readJsonBody(c)) as { userId?: unknown } | null;
    return c.json(await store.open(user.id, parseId(body?.userId, 'friend id')));
  });
  app.get('/conversations/:id/messages', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await direct(c);
    return c.json(await store.list(user.id, parseId(c.req.param('id'), 'conversation id')));
  });
  app.post('/conversations/:id/messages', async (c) => {
    const { user, store } = await direct(c);
    return c.json(
      await sendDirectMessage(
        store,
        deps.lifecycleStore.notifier,
        user.id,
        parseId(c.req.param('id'), 'conversation id'),
        await readJsonBody(c),
      ),
      201,
    );
  });
  app.get('/groups/:id/messages', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store, groupId } = await chat(c);
    return c.json({ messages: await store.list(user.id, groupId) });
  });
  app.post('/groups/:id/messages', async (c) => {
    const { user, store, groupId } = await chat(c);
    return c.json(
      await sendGroupMessage(
        store,
        deps.lifecycleStore.notifier,
        user.id,
        groupId,
        await readJsonBody(c),
      ),
      201,
    );
  });
  app.get('/me/details', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await userProfiles(c);
    return c.json(await store.get(user.id, user.id));
  });
  app.post('/me/identity', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await userProfiles(c);
    if (!store.completeIdentity)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Identity setup is unavailable');
    return c.json(await store.completeIdentity(user.id, parseIdentity(await readJsonBody(c))));
  });
  app.post('/me/optional-setup', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.profileStore?.finishOptionalSetup)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Setup is unavailable');
    await deps.profileStore.finishOptionalSetup(user.id);
    return c.json({ optionalSetupPending: false });
  });
  app.post('/me/details', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await userProfiles(c);
    const body = await readJsonBody(c);
    const requested =
      body && typeof body === 'object' ? (body as Record<string, unknown>).username : undefined;
    let currentUsername: string | null | undefined;
    if (typeof requested === 'string') {
      try {
        normalizeUsername(requested);
      } catch {
        currentUsername = (await store.get(user.id, user.id)).username;
      }
    }
    return c.json(await store.update(user.id, parseProfileDetails(body, currentUsername)));
  });
  // While choosing a username: free or not, with an alternative when taken (docs/sign-in.md).
  app.get('/usernames/available', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const user = await deps.getUser(c.req.raw);
    if (!deps.signInStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Usernames are unavailable');
    return c.json(await usernameAvailability(deps.signInStore, user.id, c.req.query('username')));
  });
  // Signed out: log in with a username (or email) and password. Returns the session tokens.
  app.post('/auth/password-login', async (c) => {
    c.header('Cache-Control', 'no-store');
    if (!deps.signInStore) throw new ApiError(503, 'NOT_CONFIGURED', 'Sign-in is unavailable');
    return c.json(
      await passwordLogin(
        deps.signInStore,
        await readJsonBody(c),
        clientAddress(c.req.raw.headers),
      ),
    );
  });
  app.get('/users/:id/profile', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await userProfiles(c);
    return c.json(await store.get(user.id, parseId(c.req.param('id'), 'user id')));
  });
  app.post('/groups', async (c) => {
    const { user, store } = await groups(c);
    return c.json(await createGroup(store, user.id, await readJsonBody(c)), 201);
  });
  app.post('/groups/:id/rename', async (c) => {
    const { user, store } = await groups(c);
    return c.json(await renameGroup(store, user.id, c.req.param('id'), await readJsonBody(c)));
  });
  app.post('/groups/:id/delete', async (c) => {
    const { user, store } = await groups(c);
    return c.json(await deleteGroup(store, user.id, c.req.param('id')));
  });
  app.post('/groups/:id/members', async (c) => {
    const { user, store } = await groups(c);
    return c.json(
      await addGroupMembers(
        store,
        user.id,
        c.req.param('id'),
        await readJsonBody(c),
        deps.groupInvitationsStore,
        deps.lifecycleStore.notifier,
      ),
    );
  });
  app.post('/groups/:id/members/:userId/remove', async (c) => {
    const { user, store } = await groups(c);
    return c.json(
      await removeGroupMember(store, user.id, c.req.param('id'), c.req.param('userId')),
    );
  });
  app.post('/groups/:id/leave', async (c) => {
    const { user, store } = await groups(c);
    return c.json(await leaveGroup(store, user.id, c.req.param('id')));
  });
  // Safety and invites (0014). The user is authenticated before the store is checked.
  const safety = async (c: { req: { raw: Request } }) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.safetyStore)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Safety tools are not available');
    return { user, store: deps.safetyStore };
  };
  const invites = async (c: { req: { raw: Request } }) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.inviteStore)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Invite links are not available');
    return { user, store: deps.inviteStore };
  };
  app.post('/picks/:id/lock', async (c) => {
    const { user, store } = await safety(c);
    const body = await readJsonBody(c);
    return c.json(await setLobbyLocked(store, c.req.param('id'), user.id, body));
  });
  app.get('/blocks', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const { user, store } = await safety(c);
    if (!store.listBlocks)
      throw new ApiError(503, 'NOT_CONFIGURED', 'Blocked-user listing is unavailable');
    return c.json({ users: await store.listBlocks(user.id) });
  });
  app.post('/blocks/:userId', async (c) => {
    const { user, store } = await safety(c);
    return c.json(await blockUser(store, user.id, c.req.param('userId')));
  });
  app.post('/blocks/:userId/remove', async (c) => {
    const { user, store } = await safety(c);
    return c.json(await unblockUser(store, user.id, c.req.param('userId')));
  });
  app.post('/reports', async (c) => {
    const { user, store } = await safety(c);
    const body = await readJsonBody(c);
    return c.json(await createReport(store, user.id, body), 201);
  });
  app.post('/invites', async (c) => {
    const { user, store } = await invites(c);
    const body = await readJsonBody(c);
    return c.json(await createInvite(store, user.id, body), 201);
  });
  app.post('/invites/:token/accept', async (c) => {
    const { user, store } = await invites(c);
    return c.json(await acceptInvite(store, c.req.param('token'), user.id));
  });
  app.delete('/invites/:token', async (c) => {
    const { user, store } = await invites(c);
    return c.json(await revokeInvite(store, c.req.param('token'), user.id));
  });
  // Deletes the caller's account and all of their data (0017). The app signs out after.
  app.delete('/me', async (c) => {
    const user = await deps.getUser(c.req.raw);
    if (!deps.accountStore) {
      throw new ApiError(503, 'NOT_CONFIGURED', 'Account deletion is not available');
    }
    return c.json(await deleteAccount(deps.accountStore, user.id));
  });
  return app;
}
