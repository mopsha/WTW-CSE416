import { useSavedChoices } from '@/hooks/useSavedChoices';
import { usePrivateRefresh } from '@/hooks/usePrivateRefresh';
import type { SavedChoices } from '@/lib/savedChoices';
import { UndoFeedback } from '@/components/UndoFeedback';
import type { ReactNode } from 'react';
import { useMotionPreference } from '@/hooks/useMotionPreference';
import { PlaceCardsSkeleton } from '@/components/LoadingStates';
// Discover: bounded individual feed; preserve local fixture presentation in mock mode.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  FlatList,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewToken,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/hooks/useAuth';
import { areaEyebrow, useDiscoverArea } from '@/hooks/useDiscoverArea';
import { api } from '@/lib/api';
import { photoSource, photoState, releasePhotos, type PhotoSource } from '@/lib/photoCache';
import { usePhotoRequests } from '@/hooks/usePhotoRequests';
import { discoverPlace } from '@/lib/discoverFeed';
import { isAccessDenied, messageOf } from '@/lib/errors';
import {
  DiscoverLocationAttribution,
  DiscoverLocationSheet,
} from '@/components/DiscoverLocationSheet';
import { DiscoverFilterSheet } from '@/components/DiscoverFilterSheet';
import {
  activeFilterCount,
  defaultDiscoverFilters,
  discoverFilterParams,
  emptyFilterMessage,
  type DiscoverFilterKey,
  resetDiscoverFilters,
  DISCOVER_SORTS,
  type DiscoverSort,
} from '@/lib/discoverFilters';
import { ErrorState } from '@/components/ErrorState';
import { Button } from '@/components/Button';
import { QuietEmpty, Sheet } from '@/components/TabUi';
import { describePlace, PlacePhoto } from '@/components/PlaceCard';
import { colors, fonts, MIN_TARGET, radius, space, type } from '@/components/theme';
import {
  filterDiscover,
  milesLabel,
  type DiscoverFilter,
  type DiscoverPlace,
} from '@/lib/discover';
import { haptic } from '@/lib/haptics';
import { formatPriceLevel, formatRating } from '@/lib/places';
import { directionsUrl } from '@/lib/pickUi';

const EMPTY_PLACES: PhotoPlace[] = [];

const FILTERS = [
  { value: 'all' as const, label: 'For You' },
  { value: 'food' as const, label: 'Food' },
  { value: 'activities' as const, label: 'Activities' },
];

type PhotoPlace = DiscoverPlace & {
  photoSource?: PhotoSource;
  photoScope?: string;
  /** True for the Stony Brook fallback, where short distances read “on campus”. */
  fromCampus?: boolean;
};
type LazyPlace = PhotoPlace & { photoPending?: boolean };

/** Adds a lazily loaded cover and its photographer credit once it arrives. */
function withLazyPhoto(place: PhotoPlace): LazyPlace {
  if (!place.photoSource) return place;
  const state = photoState(place.photoSource);
  if (state.pending) return { ...place, photoUrl: null, photoPending: true };
  if (!state.url) return place;
  return {
    ...place,
    photoUrl: state.url,
    providerCredits: [
      ...(place.providerCredits ?? []),
      ...(place.photoCredits ?? []).map((c) => c.provider),
    ],
  };
}

/** Render supplied feed imagery without adding provider requests or invented photos. */
function Cover({ place, style }: { place: LazyPlace; style: object; big?: boolean }) {
  return (
    <View style={[style, { overflow: 'hidden' }]}>
      {place.photoUrl || place.photoPending ? (
        <PlacePhoto uri={place.photoUrl ?? null} style={StyleSheet.absoluteFill} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.emojiCover]}>
          <Ionicons
            name={place.category === 'food' ? 'restaurant-outline' : 'compass-outline'}
            size={42}
            color={colors.muted}
          />
        </View>
      )}
    </View>
  );
}
function PlaceTile({
  place,
  onPress,
  onSave,
  saved,
  busy,
  ready,
}: {
  place: LazyPlace;
  onPress: () => void;
  onSave: () => void;
  saved: boolean;
  busy: boolean;
  ready: boolean;
}) {
  const details = [place.kind, milesLabel(place.miles, place.fromCampus)].join(' · ');
  const price = formatPriceLevel(place.priceLevel ?? null);
  return (
    <View style={styles.tile}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={describePlace(place)}
        accessibilityHint="Shows place details and directions"
        style={[styles.tileMain, !place.photoUrl && !place.photoPending && styles.tileWithoutPhoto]}
      >
        <Cover place={place} style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={[colors.transparent, colors.photoShade]}
          locations={[0.2, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.tileInfo}>
          <Text style={styles.tileName} numberOfLines={2}>
            {place.name}
          </Text>
          <View style={styles.tileMetaRow}>
            <Text style={styles.tileMeta}>{details}</Text>
            {price ? (
              <Text style={styles.tileRating} accessibilityLabel={`Price ${price}`}>
                {price}
              </Text>
            ) : null}
            {place.rating !== null ? (
              <Text style={styles.tileRating}>{formatRating(place.rating)}</Text>
            ) : null}
          </View>
        </View>
      </Pressable>
      <Pressable
        onPress={onSave}
        disabled={!ready}
        accessibilityRole="button"
        accessibilityLabel={`${saved ? 'Unsave' : 'Save'} ${place.name}`}
        accessibilityState={{ selected: saved, disabled: !ready, busy }}
        style={styles.bookmark}
      >
        <Ionicons
          name={saved ? 'bookmark' : 'bookmark-outline'}
          size={23}
          color={colors.photoText}
        />
      </Pressable>
    </View>
  );
}

function PlaceSheet({
  place,
  onClose,
  savedChoices,
  undo,
}: {
  place: LazyPlace | null;
  onClose: () => void;
  savedChoices: SavedChoices;
  undo: ReactNode;
}) {
  const reducedMotion = useMotionPreference();
  const revision = useSyncExternalStore(
    savedChoices.subscribe,
    savedChoices.snapshot,
    savedChoices.snapshot,
  );
  const { saved, ready, error } = useMemo(() => {
    const item = place ? savedChoices.item(place.placeId).snapshot() : null;
    return {
      saved: item?.value === true,
      ready: savedChoices.ready && item?.value != null && !item?.uncertain,
      error: savedChoices.feedback(),
    };
    // The controller identity is stable; its external-store revision invalidates these reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedChoices, place, revision]);
  return (
    <Modal
      visible={!!place}
      transparent
      animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close details" />
      {place ? (
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={styles.sheet}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
        >
          <ScrollView contentContainerStyle={{ paddingBottom: 8 }} bounces={false}>
            <Cover place={place} style={styles.sheetCover} big />
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={styles.close}
            >
              <Ionicons name="close" size={22} color={colors.primaryText} />
            </Pressable>
            <View style={styles.sheetBody}>
              <Text style={styles.sheetName} accessibilityRole="header">
                {place.name}
              </Text>
              {place.address ? <Text style={styles.sheetAddress}>{place.address}</Text> : null}
              {place.providerCredits?.length ? (
                <Text style={styles.sub}>{[...new Set(place.providerCredits)].join(' · ')}</Text>
              ) : null}
              <View style={styles.pills} accessible={false}>
                {[
                  place.kind,
                  formatRating(place.rating),
                  formatPriceLevel(place.priceLevel ?? null),
                  milesLabel(place.miles, place.fromCampus),
                ]
                  .filter(Boolean)
                  .map((t) => (
                    <View key={t} style={styles.pill}>
                      <Text style={styles.pillText}>{t}</Text>
                    </View>
                  ))}
              </View>
              {error ? (
                <ErrorState message={error} onRetry={() => void savedChoices.reload()} />
              ) : null}
              <Button
                label={saved ? 'Remove saved place' : 'Save place'}
                variant="secondary"
                icon="bookmark-outline"
                disabled={!ready}
                onPress={() => savedChoices.toggle(place!.placeId)}
              />
              <Button
                label="Get directions"
                icon="navigate-outline"
                accessibilityHint={`Opens ${Platform.OS === 'ios' ? 'Apple Maps' : 'Google Maps'}`}
                onPress={() => {
                  haptic.tap();
                  void Linking.openURL(directionsUrl(place, Platform.OS)).catch(() => {});
                }}
              />
              <Button
                label="Start a Pick with friends"
                variant="secondary"
                icon="people-outline"
                onPress={() => {
                  onClose();
                  router.push('/pick/new');
                }}
              />
            </View>
          </ScrollView>
          {undo}
        </SafeAreaView>
      ) : null}
    </Modal>
  );
}

export default function DiscoverScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return userId ? <DiscoverFeed key={userId} userId={userId} /> : null;
}
function DiscoverFeed({ userId }: { userId: string }) {
  const [response, setResponse] = useState<{
    key: string;
    scope: string;
    places: PhotoPlace[];
    notice: string | null;
    error: string | null;
    emptyBecause: DiscoverFilterKey[];
    hoursUnknown: number;
    hoursUnverified: boolean;
  } | null>(null);
  const {
    area,
    revision: areaRevision,
    selectManual,
    selectCurrent,
    selectFallback,
    storageError,
    restoreError,
    retryRestore,
  } = useDiscoverArea(userId);
  const [locationOpen, setLocationOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const [applied, setApplied] = useState(defaultDiscoverFilters);
  const [sort, setSort] = useState<DiscoverSort>('recommended');
  const [sortOpen, setSortOpen] = useState(false);
  const { openNow } = applied;
  const [filter, setFilter] = useState<DiscoverFilter>('all');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<PhotoPlace | null>(null);
  const [visibleItems, setVisibleItems] = useState<{ id: string; scope?: string }[]>([]);
  const [lazyPhotos] = useState(() => ({
    viewabilityConfig: { itemVisiblePercentThreshold: 20, minimumViewTime: 250 },
    onViewableItemsChanged: ({ viewableItems }: { viewableItems: ViewToken<LazyPlace>[] }) => {
      const ids = viewableItems
        .filter((token) => token.isViewable && token.item)
        .map((token) => ({ id: token.item.placeId, scope: token.item.photoScope }));
      setVisibleItems((previous) =>
        JSON.stringify(previous) === JSON.stringify(ids) ? previous : ids,
      );
    },
  }));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { saved, revision: savedRevision } = useSavedChoices(userId);
  usePrivateRefresh(saved.reload, saved.clear, null);
  useEffect(() => {
    if (retry > 0) void saved.reload();
  }, [saved, retry]);
  const { undoItem, undoToken, saveError, savedReady } = useMemo(
    () => ({
      undoItem: saved.undo ? saved.item(saved.undo.id).snapshot() : null,
      undoToken: saved.undo?.token,
      saveError: saved.feedback(),
      savedReady: saved.ready,
    }),
    // The controller is mutable; this subscription revision is a required dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saved, savedRevision],
  );
  const undo =
    undoToken !== undefined &&
    undoItem?.value === false &&
    !undoItem.uncertain &&
    !undoItem.error ? (
      <UndoFeedback pending={undoItem.pending} onUndo={() => saved.restore(undoToken)} />
    ) : null;
  useLayoutEffect(() => {
    if (saved.undo) saved.dismissUndo(saved.undo.token);
  }, [saved, filter, query, sort, applied, open?.placeId, areaRevision]);

  const params = useMemo(
    () => ({
      lat: area?.center.lat ?? NaN,
      lng: area?.center.lng ?? NaN,
      category: filter,
      ...(area?.mode === 'manual' ? { centerMode: 'manual' as const } : {}),
      ...discoverFilterParams(applied, filter),
      ...(sort !== 'recommended' ? { sort } : {}),
    }),
    [applied, filter, sort, area?.center.lat, area?.center.lng, area?.mode],
  );
  const fromDevice = area?.device ?? false;
  const fromCampus = area?.mode === 'current' && !fromDevice;
  // Wait for restoration before making the first request.
  const areaReady = area !== null;
  const scope = JSON.stringify([params, userId, areaRevision]);
  const requestKey = JSON.stringify([scope, retry]);
  const viewScope = JSON.stringify([scope, query]);
  const current = response?.key === requestKey ? response : null;
  // A same-query refresh may keep its places; never show old-account/filter results.
  const loaded = (current ?? (response?.scope === scope ? response : null))?.places ?? EMPTY_PLACES;
  const activePhotos = useMemo(
    () =>
      loaded
        .filter(
          (p) =>
            visibleItems.some((item) => item.id === p.placeId && item.scope === viewScope) ||
            p.placeId === open?.placeId,
        )
        .flatMap((p) => (p.photoSource ? [p.photoSource] : [])),
    [loaded, visibleItems, viewScope, open?.placeId],
  );
  const photoVersion = usePhotoRequests(userId, activePhotos, () => setRetry((value) => value + 1));
  const feed = useMemo(
    () => loaded.map((place) => ({ ...withLazyPhoto(place), photoScope: viewScope })),
    // The external photo store is mutable; its revision invalidates this projection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, photoVersion, viewScope],
  );
  useEffect(
    () => () => releasePhotos(loaded.flatMap((p) => (p.photoSource ? [p.photoSource] : []))),
    [loaded],
  );
  const notice = current?.notice ?? null;
  const error = current?.error ?? null;
  const loading = !current;
  const emptyBecause = current?.emptyBecause ?? [];
  const hoursNote = !current
    ? null
    : current.hoursUnverified
      ? 'We couldn’t verify whether these places are open now.'
      : current.hoursUnknown
        ? `${current.hoursUnknown} place${current.hoursUnknown === 1 ? '' : 's'} with unverified hours ${current.hoursUnknown === 1 ? 'is' : 'are'} hidden.`
        : null;
  const count = activeFilterCount(applied, filter);
  useEffect(() => {
    if (!userId || !areaReady) return;
    let active = true;
    const controller = new AbortController();
    const [requestParams] = JSON.parse(scope) as [Parameters<typeof api.discover>[0], string];
    const center = { lat: requestParams.lat, lng: requestParams.lng };
    api
      .discover(requestParams, userId, controller.signal)
      .then((result) => {
        if (active)
          setResponse({
            key: requestKey,
            scope,
            places: result.places.map((p) => {
              const { photoName, ...place } = discoverPlace(p, center);
              return {
                ...place,
                fromCampus,
                ...(photoName ? { photoSource: photoSource(photoName, userId) } : {}),
              };
            }),
            notice: result.notice,
            error: null,
            emptyBecause: result.emptyBecause ?? [],
            hoursUnknown: result.hoursUnknown ?? 0,
            hoursUnverified: result.hoursUnverified ?? false,
          });
      })
      .catch((e) => {
        if (active)
          setResponse((previous) => ({
            key: requestKey,
            scope,
            places: !isAccessDenied(e) && previous?.scope === scope ? previous.places : [],
            notice: null,
            error: messageOf(e),
            emptyBecause: [],
            hoursUnknown: 0,
            hoursUnverified: false,
          }));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [requestKey, scope, userId, areaReady, fromCampus]);

  const places = useMemo(
    () => filterDiscover(feed, { category: filter, query }),
    [feed, filter, query],
  );
  // Preserve the original photo-featured selection, now as full-width cards without duplicates.
  const displayed = useMemo(() => {
    if (query.trim() || count || sort !== 'recommended') return places;
    const featured = filterDiscover(feed, { category: filter })
      .filter((p) => p.photoUrl || p.photoSource)
      .slice(0, 6);
    const ids = new Set(featured.map((p) => p.placeId));
    return [...featured, ...places.filter((p) => !ids.has(p.placeId))];
  }, [feed, filter, places, query, count, sort]);
  const savedStates = useMemo(
    () => new Map(displayed.map((p) => [p.placeId, saved.item(p.placeId).snapshot()])),
    // FlatList/React Compiler need immutable per-revision projections of the stable controller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [displayed, saved, savedRevision],
  );
  const filterEmpty = query.trim() ? null : emptyFilterMessage(emptyBecause, applied, filter);
  const clearFilters = () => {
    setQuery('');
    setApplied(resetDiscoverFilters(applied, filter));
  };
  const show = (p: PhotoPlace) => {
    haptic.tap();
    setOpen(p);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <FlatList
        key={areaRevision}
        data={displayed}
        extraData={savedRevision}
        keyExtractor={(p) => p.placeId}
        viewabilityConfig={lazyPhotos.viewabilityConfig}
        onViewableItemsChanged={lazyPhotos.onViewableItemsChanged}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
        renderItem={({ item }) => (
          <PlaceTile
            place={item}
            onPress={() => show(item)}
            onSave={() => saved.toggle(item.placeId)}
            saved={savedStates.get(item.placeId)?.value === true}
            busy={savedStates.get(item.placeId)?.pending ?? false}
            ready={
              savedReady &&
              !savedStates.get(item.placeId)?.uncertain &&
              savedStates.get(item.placeId)?.value !== null
            }
          />
        )}
        ListHeaderComponent={
          <View style={styles.feedHeader}>
            <View style={styles.heading}>
              <Text style={styles.h1} accessibilityRole="header">
                Discover
              </Text>
              <Pressable
                style={styles.location}
                accessibilityRole="button"
                accessibilityLabel="Change search location"
                accessibilityValue={{ text: areaEyebrow(area) }}
                onPress={() => {
                  haptic.tap();
                  setLocationOpen(true);
                }}
              >
                <Ionicons name="location-outline" size={16} color={colors.primary} />
                <Text style={styles.eyebrow} numberOfLines={2}>
                  {areaEyebrow(area)}
                </Text>
                <Ionicons name="chevron-down" size={14} color={colors.primary} />
              </Pressable>
              {area?.mode === 'manual' ? (
                <DiscoverLocationAttribution providers={area.attributions} />
              ) : null}
              {restoreError ? (
                <ErrorState
                  message="Couldn’t restore your saved search location."
                  onRetry={retryRestore}
                />
              ) : null}
              {storageError ? (
                <ErrorState message="Couldn’t save your search location on this device." />
              ) : null}
            </View>

            <View style={styles.search}>
              <Ionicons name="search" size={18} color={colors.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search food, activities, places…"
                placeholderTextColor={colors.muted}
                style={styles.searchInput}
                returnKeyType="search"
                autoCorrect={false}
                accessibilityLabel="Search places"
              />
              {query ? (
                <Pressable
                  onPress={() => setQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={4}
                  style={styles.searchClear}
                >
                  <Ionicons name="close-circle" size={18} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.categories}
              accessibilityRole="tablist"
              accessibilityLabel="Discover category"
            >
              {FILTERS.map((f, i) => (
                <Pressable
                  key={f.value}
                  accessibilityRole="tab"
                  accessibilityLabel={f.label}
                  accessibilityState={{ selected: filter === f.value }}
                  onPress={() => setFilter(f.value)}
                  style={[styles.categoryControl, filter === f.value && styles.categorySelected]}
                >
                  <Ionicons
                    name={
                      i === 0 ? 'sparkles-outline' : i === 1 ? 'restaurant-outline' : 'walk-outline'
                    }
                    size={17}
                    color={
                      filter === f.value
                        ? colors.bg
                        : f.value === 'all'
                          ? colors.secondaryAccent
                          : colors.text
                    }
                  />
                  <Text
                    style={[styles.categoryText, filter === f.value && styles.categorySelectedText]}
                  >
                    {f.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.filterRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Sort places"
                onPress={() => setSortOpen(true)}
                style={[styles.filterControl, styles.toolbarControl]}
              >
                <Ionicons name="swap-vertical-outline" size={18} color={colors.muted} />
                <Text style={styles.filterText}>
                  {DISCOVER_SORTS.find((o) => o.value === sort)?.label}
                </Text>
                <Ionicons name="chevron-down" size={16} color={colors.muted} />
              </Pressable>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Open Now"
                accessibilityState={{ checked: openNow }}
                onPress={() => setApplied((current) => ({ ...current, openNow: !current.openNow }))}
                style={[
                  styles.filterControl,
                  styles.toolbarControl,
                  openNow && styles.filterSelected,
                ]}
              >
                <Ionicons
                  name="time-outline"
                  size={19}
                  color={openNow ? colors.primary : colors.text}
                />
                <Text style={[styles.filterText, openNow && styles.filterSelectedText]}>
                  Open Now
                </Text>
                {openNow ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Filters"
                accessibilityHint={count ? `${count} active filters` : 'No active filters'}
                onPress={() => {
                  setFiltersOpen(true);
                }}
                style={[styles.filterControl, styles.toolbarControl]}
              >
                <Ionicons name="options-outline" size={19} color={colors.text} />
                <Text style={styles.filterText}>Filters{count ? ` · ${count}` : ''}</Text>
              </Pressable>
            </View>

            <Text style={styles.sub}>Search and sort cover a limited selection nearby.</Text>
            {error ? <ErrorState message={error} onRetry={() => setRetry((n) => n + 1)} /> : null}
            <View style={styles.feedIntro}>
              <Text style={styles.feedTitle} accessibilityRole="header">
                {query.trim()
                  ? `${places.length} result${places.length === 1 ? '' : 's'}`
                  : count
                    ? 'Matching places'
                    : fromDevice
                      ? 'Near you'
                      : `Around ${area?.name ?? 'you'}`}
              </Text>
              {current && !error && !query.trim() ? (
                <Text style={styles.count} accessibilityLiveRegion="polite">
                  {`${displayed.length} place${displayed.length === 1 ? '' : 's'}`}
                </Text>
              ) : null}
              {hoursNote ? <Text style={styles.sub}>{hoursNote}</Text> : null}
              {notice ? (
                <Text style={styles.sub}>{notice}</Text>
              ) : current && !error ? (
                <Text style={styles.sub}>Places from Google Maps</Text>
              ) : loading ? (
                <Text style={styles.sub}>Finding places…</Text>
              ) : null}
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <PlaceCardsSkeleton />
          ) : error ? null : (
            <View style={{ gap: space.sm }}>
              <QuietEmpty
                icon="search-outline"
                title={filterEmpty?.title ?? 'No places match your filters.'}
                body={
                  filterEmpty?.body ??
                  'Try another search, or adjust the filters for this nearby selection.'
                }
              />
              <Button
                label="Adjust filters"
                variant="secondary"
                onPress={() => setFiltersOpen(true)}
              />
              <Button label="Clear filters" variant="link" onPress={clearFilters} />
            </View>
          )
        }
      />
      {saveError && !open ? (
        <View style={{ paddingHorizontal: space.xl }}>
          <ErrorState message={saveError} onRetry={() => setRetry((n) => n + 1)} />
        </View>
      ) : null}
      {locationOpen ? (
        <DiscoverLocationSheet
          area={area}
          viewer={userId}
          restoreError={restoreError}
          onClose={() => setLocationOpen(false)}
          onSelect={(location, searchLabel) => {
            if (!selectManual(location, searchLabel)) return false;
            setOpen(null);
            setVisibleItems([]);
            return true;
          }}
          onFallback={() => {
            selectFallback();
            setOpen(null);
            setVisibleItems([]);
          }}
          onCurrent={(center) => {
            selectCurrent(center);
            setOpen(null);
            setVisibleItems([]);
          }}
        />
      ) : null}
      {filtersOpen ? (
        <DiscoverFilterSheet
          tab={filter}
          applied={applied}
          from={fromDevice ? 'your location' : (area?.name ?? 'Stony Brook')}
          onClose={() => setFiltersOpen(false)}
          onApply={(next) => {
            setApplied(next);
            setFiltersOpen(false);
          }}
        />
      ) : null}
      <Sheet visible={sortOpen} title="Sort places" onClose={() => setSortOpen(false)}>
        <Text style={styles.sub}>
          Orders the returned nearby selection, not every nearby business. Unknown ratings and
          review counts appear last.
        </Text>
        {DISCOVER_SORTS.map((option) => (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: sort === option.value }}
            onPress={() => {
              setSort(option.value);
              setSortOpen(false);
            }}
            style={({ pressed }) => [styles.filterControl, pressed && { opacity: 0.65 }]}
          >
            <Text style={[styles.filterText, sort === option.value && styles.filterSelectedText]}>
              {option.label}
            </Text>
            {sort === option.value ? (
              <Ionicons name="checkmark" size={18} color={colors.primary} />
            ) : null}
          </Pressable>
        ))}
      </Sheet>
      {!open ? undo : null}
      <PlaceSheet
        key={`${userId}:${open?.placeId}`}
        place={feed.find((p) => p.placeId === open?.placeId) ?? null}
        onClose={() => setOpen(null)}
        savedChoices={saved}
        undo={undo}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  feedHeader: { gap: space.sm, marginBottom: space.md },
  heading: { gap: space.xs },
  location: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: MIN_TARGET,
    minWidth: MIN_TARGET,
    maxWidth: '100%',
    gap: space.xs,
  },
  categories: { flexDirection: 'row', gap: space.sm, paddingRight: space.xs },
  categoryControl: {
    backgroundColor: colors.card,
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: MIN_TARGET,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
  },
  categorySelected: { backgroundColor: colors.primary },
  categoryText: { fontSize: 15, lineHeight: 22, fontWeight: '600', color: colors.text },
  categorySelectedText: { color: colors.bg },
  tile: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.card },
  // Flowing text sets the height at larger Dynamic Type sizes; imagery remains full-bleed.
  tileMain: { minHeight: 180, justifyContent: 'flex-end', paddingTop: MIN_TARGET + space.lg },
  tileWithoutPhoto: { minHeight: 160 },
  tileInfo: { padding: space.lg, gap: space.xs },
  tileName: { ...type.heading, color: colors.photoText },
  tileMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  tileMeta: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.photoMuted,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 160,
  },
  tileRating: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.photoText },
  bookmark: {
    position: 'absolute',
    top: space.sm,
    right: space.sm,
    width: MIN_TARGET,
    height: MIN_TARGET,
    borderRadius: radius.sm,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.xs,
    rowGap: space.xs,
  },
  toolbarControl: {
    minWidth: MIN_TARGET,
    gap: space.xs,
    paddingHorizontal: space.xs,
    maxWidth: '100%',
    flexShrink: 1,
  },
  filterControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: MIN_TARGET,
    paddingHorizontal: space.sm,
    paddingVertical: space.sm,
    borderRadius: radius.sm,
  },
  filterSelected: { backgroundColor: colors.card },
  filterSelectedText: { color: colors.primary },
  filterText: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.text,
  },
  searchClear: {
    minWidth: MIN_TARGET,
    minHeight: MIN_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl - space.xs, paddingTop: space.sm, paddingBottom: 40 },
  eyebrow: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: 0.6,
    color: colors.primary,
    flexShrink: 1,
  },
  h1: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: -0.6,
    color: colors.text,
  },
  sub: { fontSize: 13, lineHeight: 19, color: colors.muted },
  feedIntro: { gap: space.xs },
  count: { ...type.caption, fontFamily: fonts.semibold, color: colors.muted },
  feedTitle: { fontSize: 20, lineHeight: 27, fontWeight: '700', color: colors.text },
  section: { fontFamily: fonts.bold, fontSize: 18, color: colors.text },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: MIN_TARGET,
    paddingLeft: space.md,
    paddingRight: space.xs,
    borderRadius: radius.md,
    backgroundColor: colors.card,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: MIN_TARGET,
    paddingVertical: space.sm,
    fontSize: 17,
    color: colors.text,
  },
  emojiCover: { backgroundColor: colors.cardHi, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  backdrop: { flex: 1, backgroundColor: colors.scrim },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  sheetCover: { width: '100%', height: 220 },
  close: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: MIN_TARGET,
    height: MIN_TARGET,
    borderRadius: MIN_TARGET / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.scrim,
  },
  sheetBody: { padding: 20, gap: 12 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.cardHi,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  sheetName: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, color: colors.text },
  sheetAddress: { fontFamily: fonts.medium, fontSize: 15, color: colors.muted },
});
