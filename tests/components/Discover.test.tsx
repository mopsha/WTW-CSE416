import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { AppState, FlatList, Text, Switch } from 'react-native';
import DiscoverScreen from '../../app/(tabs)/discover';
import { api, ApiError } from '@/lib/api';
import { clearPhotoCache } from '@/lib/photoCache';
import { CAMPUS } from '@/lib/places';
import type { Candidate } from '@shared/places/types.ts';
import { areaName, currentLocation } from '@/lib/locationSearch';
import type {
  DiscoverLocationSuggestion,
  ResolvedDiscoverLocation,
} from '@shared/api/discoverLocation.ts';

let mockUser: string | null = 'me';
const { create, act } = jest.requireActual('react-test-renderer');
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
}));
jest.mock('@/lib/locationSearch', () => ({
  currentLocation: jest.fn(),
  areaName: jest.fn(),
}));
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ session: mockUser ? { user: { id: mockUser } } : null }),
}));
jest.mock('@/lib/api', () => ({
  ApiError: jest.requireActual('@/lib/api').ApiError,
  api: {
    discover: jest.fn(),
    suggestDiscoverLocations: jest.fn(),
    resolveDiscoverLocation: jest.fn(),
    discoverPhoto: jest.fn(),
    getSaved: jest.fn(),
    savePlace: jest.fn(),
    removeSaved: jest.fn(),
  },
}));
jest.mock('@/lib/haptics', () => ({ haptic: { tap: jest.fn() } }));
jest.mock('@/components/PlaceCard', () => ({
  describePlace: (p: { name: string }) => p.name,
  PlacePhoto: (props: object) => jest.requireActual('react').createElement('test-photo', props),
}));
jest.mock('@/components/Button', () => ({
  Button: (props: object) => jest.requireActual('react').createElement('test-button', props),
}));
jest.mock('@/components/ErrorState', () => ({
  ErrorState: (props: object) => jest.requireActual('react').createElement('test-error', props),
}));
jest.mock('react-native/Libraries/Components/Switch/Switch', () => ({
  __esModule: true,
  default: jest
    .requireActual('react')
    .forwardRef((props: object, ref: unknown) =>
      jest.requireActual('react').createElement('test-switch', { ...props, ref }),
    ),
}));
jest.mock('@react-native-community/slider', () => ({
  __esModule: true,
  default: (props: object) => jest.requireActual('react').createElement('test-slider', props),
}));
jest.mock('@/components/TabUi', () => ({
  QuietEmpty: (props: object) => jest.requireActual('react').createElement('test-empty', props),
  Sheet: ({ visible, ...props }: { visible: boolean }) =>
    visible
      ? jest
          .requireActual('react')
          .createElement(
            'test-sheet',
            props,
            (props as any).headerRight,
            (props as any).children,
            (props as any).footer,
          )
      : null,
}));
const places: Candidate[] = [
  {
    placeId: 'food',
    name: 'Campus Cafe',
    category: 'food',
    ...CAMPUS,
    provider: 'google',
    priceLevel: 2,
    rating: 4.5,
    photoUrl: 'https://example.test/cafe.jpg',
    attributions: [{ provider: 'Ana Photographer' }],
  },
  {
    placeId: 'activity',
    name: 'Local Museum',
    category: 'activities',
    ...CAMPUS,
    provider: 'google',
  },
];
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(AsyncStorage.clear)();
  jest.mocked(api.discoverPhoto).mockReset();
  jest.mocked(api.suggestDiscoverLocations).mockReset();
  jest.mocked(api.resolveDiscoverLocation).mockReset();
  clearPhotoCache();
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() });
  mockUser = 'me';
  jest.mocked(api.discover).mockResolvedValue({ places, fallback: false, notice: null });
  jest.mocked(api.getSaved).mockResolvedValue({ places: [] });
  jest.mocked(currentLocation).mockResolvedValue(null);
  jest.mocked(areaName).mockResolvedValue(null);
  jest.mocked(api.savePlace).mockResolvedValue({ status: 'ok' });
  jest.mocked(api.removeSaved).mockResolvedValue({ status: 'ok' });
});
async function mount() {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(<DiscoverScreen />);
  });
  return tree;
}
function press(tree: ReturnType<typeof create>, label: string) {
  return tree.root
    .findAllByProps({ accessibilityLabel: label })
    .find((n: { props: { onPress?: unknown } }) => typeof n.props.onPress === 'function')
    .props.onPress();
}
function button(tree: ReturnType<typeof create>, label: string) {
  return tree.root
    .findAllByType('test-button')
    .find((n: { props: { label: string } }) => n.props.label === label);
}
function textOf(tree: ReturnType<typeof create>) {
  return tree.root
    .findAllByType(Text)
    .map((node: { props: { children: unknown } }) => {
      const value = node.props.children;
      return typeof value === 'string'
        ? value
        : Array.isArray(value)
          ? value.filter((part) => typeof part === 'string').join('')
          : '';
    })
    .join('\n');
}
test('compact category/search controls preserve local search and provider request parameters', async () => {
  const tree = await mount();
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual({
    ...CAMPUS,
    category: 'all',
    radiusM: 5000,
    openNow: false,
  });
  expect(currentLocation).toHaveBeenCalledWith({ prompt: false, timeoutMs: 5000 });
  expect(textOf(tree)).toContain('AROUND STONY BROOK');
  expect(textOf(tree)).toContain('Places from Google Maps');
  expect(textOf(tree)).not.toContain('Find places to eat, hang out, and more.');
  await act(async () =>
    tree.root
      .findByProps({ accessibilityLabel: 'Search places' })
      .props.onChangeText('does not exist'),
  );
  expect(tree.root.findByType('test-empty').props.title).toBe('No places match your filters.');
  expect(api.discover).toHaveBeenCalledTimes(1); // search still filters locally
  await act(async () => press(tree, 'Clear search'));
  await act(async () => press(tree, 'Food'));
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({ category: 'food' }),
  );
  await act(async () => press(tree, 'Open Now'));
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({ category: 'food', openNow: true }),
  );
  await act(async () => press(tree, 'Activities'));
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({ category: 'activities', openNow: true }),
  );
  await act(async () => tree.unmount());
});
test('filter sheet applies all shared filters together; Reset changes only the draft', async () => {
  const tree = await mount();
  await act(async () => press(tree, 'Filters'));
  const calls = jest.mocked(api.discover).mock.calls.length;
  await act(async () => press(tree, '$$'));
  await act(async () => press(tree, '$$$'));
  await act(async () => press(tree, '4.0+'));
  await act(async () => tree.root.findByType(Switch).props.onValueChange(true));
  await act(async () => tree.root.findByType('test-slider').props.onValueChange(10));
  expect(api.discover).toHaveBeenCalledTimes(calls);
  await act(async () => button(tree, 'Show places').props.onPress());
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({
      category: 'all',
      radiusM: 16093,
      prices: [2, 3],
      minRating: 4,
      openNow: true,
    }),
  );
  expect(textOf(tree)).toContain('Filters · 4');
  await act(async () => press(tree, 'Filters'));
  await act(async () => button(tree, 'Reset').props.onPress());
  expect(api.discover).toHaveBeenCalledTimes(calls + 1);
  await act(async () => button(tree, 'Show places').props.onPress());
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({ radiusM: 5000, openNow: false }),
  );
  expect(jest.mocked(api.discover).mock.calls.at(-1)![0]).not.toHaveProperty('minRating');
  await act(async () => tree.unmount());
});
test('save/unsave, supplied imagery and photo-provider credits remain available', async () => {
  const tree = await mount();
  expect(tree.root.findByType('test-photo').props.uri).toBe('https://example.test/cafe.jpg');
  await act(async () => press(tree, 'Save Campus Cafe'));
  expect(api.savePlace).toHaveBeenCalledWith('food', 'me');
  await act(async () => press(tree, 'Unsave Campus Cafe'));
  expect(api.removeSaved).toHaveBeenCalledWith('food', 'me');
  await act(async () => press(tree, 'Campus Cafe'));
  expect(textOf(tree)).toContain('Ana Photographer');
  expect(textOf(tree)).toContain('Google Maps');
  await act(async () => tree.unmount());
});
test('lazy covers load once when a card is viewed, then add the photographer credit', async () => {
  const lazy: Candidate = {
    ...places[1]!,
    photos: [{ name: 'places/m/photos/1', authorAttributions: [{ displayName: 'Bo Lens' }] }],
  };
  jest.mocked(api.discover).mockResolvedValue({ places: [lazy], fallback: false, notice: null });
  let resolve!: (value: { photoUrl: string }) => void;
  jest.mocked(api.discoverPhoto).mockReturnValue(new Promise((r) => (resolve = r)));
  const tree = await mount();
  // Pending: a placeholder, not the plain icon cover, and nothing fetched until viewed.
  expect(tree.root.findByType('test-photo').props.uri).toBeNull();
  expect(api.discoverPhoto).not.toHaveBeenCalled();
  const list = tree.root.findByType(FlatList);
  const item = list.props.data[0];
  await act(async () => {
    for (let i = 0; i < 2; i++)
      list.props.onViewableItemsChanged({ viewableItems: [{ item, isViewable: true }] });
  });
  expect(api.discoverPhoto).toHaveBeenCalledTimes(1);
  expect(api.discoverPhoto).toHaveBeenCalledWith('places/m/photos/1', 'me');
  await act(async () => resolve({ photoUrl: 'https://example.test/museum.jpg' }));
  expect(tree.root.findByType('test-photo').props.uri).toBe('https://example.test/museum.jpg');
  await act(async () => press(tree, 'Local Museum'));
  expect(textOf(tree)).toContain('Bo Lens');
  expect(api.discoverPhoto).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});
test('a failed lazy cover falls back to the icon cover without retrying', async () => {
  const lazy: Candidate = {
    ...places[1]!,
    photos: [{ name: 'places/m/photos/1', authorAttributions: [] }],
  };
  jest.mocked(api.discover).mockResolvedValue({ places: [lazy], fallback: false, notice: null });
  jest.mocked(api.discoverPhoto).mockRejectedValue(new Error('rate limited'));
  const tree = await mount();
  await act(async () => press(tree, 'Local Museum'));
  expect(tree.root.findAllByType('test-photo')).toHaveLength(0);
  await act(async () => press(tree, 'Close'));
  await act(async () => press(tree, 'Local Museum'));
  expect(api.discoverPhoto).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});
test('a refreshed place with a new photo shows that photo, not the old one with the new credit', async () => {
  const withPhoto = (name: string, by: string): Candidate => ({
    ...places[1]!,
    photos: [{ name, authorAttributions: [{ displayName: by }] }],
  });
  jest
    .mocked(api.discover)
    .mockResolvedValueOnce({
      places: [withPhoto('places/m/photos/1', 'Bo Lens')],
      fallback: false,
      notice: null,
    })
    .mockResolvedValue({
      places: [withPhoto('places/m/photos/2', 'Cy Shutter')],
      fallback: false,
      notice: null,
    });
  let finishNext!: (value: { photoUrl: string }) => void;
  jest
    .mocked(api.discoverPhoto)
    .mockResolvedValueOnce({ photoUrl: 'https://example.test/places/m/photos/1' })
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finishNext = resolve;
      }),
    );
  const tree = await mount();
  const view = async () => {
    const list = tree.root.findByType(FlatList);
    await act(async () =>
      list.props.onViewableItemsChanged({
        viewableItems: [{ item: list.props.data[0], isViewable: true }],
      }),
    );
  };
  await view();
  expect(tree.root.findByType('test-photo').props.uri).toBe(
    'https://example.test/places/m/photos/1',
  );
  // Another filter fetches the feed again, and the same place comes back with another photo.
  await act(async () => press(tree, 'Activities'));
  // The new photo hasn't loaded yet: a placeholder, never the old image.
  expect(tree.root.findByType('test-photo').props.uri).toBeNull();
  // Old-query visibility must not start work for the new filtered feed.
  expect(api.discoverPhoto).toHaveBeenCalledTimes(1);
  await view();
  await act(async () => finishNext({ photoUrl: 'https://example.test/places/m/photos/2' }));
  expect(tree.root.findByType('test-photo').props.uri).toBe(
    'https://example.test/places/m/photos/2',
  );
  await act(async () => press(tree, 'Local Museum'));
  expect(textOf(tree)).toContain('Cy Shutter');
  expect(textOf(tree)).not.toContain('Bo Lens');
  await act(async () => tree.unmount());
});
test('failed feed keeps retry and the server notice is rendered without alteration', async () => {
  jest.mocked(api.discover).mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({
    places: [],
    fallback: true,
    notice: 'Provider unavailable. Showing fallback results.',
  });
  const tree = await mount();
  expect(tree.root.findByType('test-error').props.message).toBe('Offline');
  await act(async () => tree.root.findByType('test-error').props.onRetry());
  expect(textOf(tree)).toContain('Provider unavailable. Showing fallback results.');
  expect(tree.root.findByType('test-empty').props.title).toBe('No places match your filters.');
  await act(async () => tree.unmount());
});

test('loading remains explicit until the feed resolves', async () => {
  let resolve!: (value: Awaited<ReturnType<typeof api.discover>>) => void;
  jest.mocked(api.discover).mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const tree = await mount();
  expect(textOf(tree)).toContain('Finding places…');
  expect(tree.root.findAllByProps({ accessibilityLabel: 'Loading places' }).length).toBeGreaterThan(
    0,
  );
  await act(async () => resolve({ places, fallback: false, notice: null }));
  expect(textOf(tree)).toContain('Campus Cafe');
  expect(tree.root.findAllByProps({ accessibilityLabel: 'Loading places' })).toHaveLength(0);
  await act(async () => tree.unmount());
});

test('adaptive sections preserve cuisine/activity selections independently and Any clears each section', async () => {
  const tree = await mount();
  await act(async () => press(tree, 'Filters'));
  expect(textOf(tree)).not.toContain('Cuisine');
  expect(textOf(tree)).not.toContain('Activity type');
  await act(async () => tree.root.findByType('test-sheet').props.onClose());
  await act(async () => press(tree, 'Food'));
  await act(async () => press(tree, 'Filters'));
  await act(async () => press(tree, 'Italian'));
  await act(async () => press(tree, 'Chinese'));
  await act(async () => press(tree, 'Pizza'));
  await act(async () => button(tree, 'Show places').props.onPress());
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({ cuisines: ['chinese', 'italian'], foodTypes: ['pizza'] }),
  );
  await act(async () => press(tree, 'Activities'));
  expect(jest.mocked(api.discover).mock.calls.at(-1)![0]).not.toHaveProperty('cuisines');
  await act(async () => press(tree, 'Filters'));
  expect(textOf(tree)).toContain('Activity type');
  expect(textOf(tree)).not.toContain('Any cuisine');
  await act(async () => press(tree, 'Bowling'));
  await act(async () => button(tree, 'Show places').props.onPress());
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({ activityTypes: ['bowling'] }),
  );
  await act(async () => press(tree, 'Food'));
  await act(async () => press(tree, 'Filters'));
  expect(
    tree.root.findAllByProps({ accessibilityLabel: 'Italian' }).find((n: any) => n.props.onPress)!
      .props.accessibilityState.checked,
  ).toBe(true);
  await act(async () => press(tree, 'Any cuisine'));
  await act(async () => button(tree, 'Show places').props.onPress());
  expect(jest.mocked(api.discover).mock.calls.at(-1)![0]).not.toHaveProperty('cuisines');
  expect(jest.mocked(api.discover).mock.calls.at(-1)![0]).toHaveProperty('foodTypes', ['pizza']);
  await act(async () => tree.unmount());
});
test('closing discards edits; applying an unchanged draft causes no extra request', async () => {
  const tree = await mount();
  await act(async () => press(tree, 'Filters'));
  await act(async () => press(tree, '$'));
  await act(async () => tree.root.findByType('test-sheet').props.onClose());
  expect(api.discover).toHaveBeenCalledTimes(1);
  await act(async () => press(tree, 'Filters'));
  await act(async () => press(tree, '$'));
  await act(async () => press(tree, 'Any price'));
  await act(async () => button(tree, 'Show places').props.onPress());
  expect(api.discover).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});
test('Open Now stays synchronized between the feed and each fresh sheet draft', async () => {
  const tree = await mount();
  await act(async () => press(tree, 'Open Now'));
  await act(async () => press(tree, 'Filters'));
  expect(tree.root.findByType(Switch).props.value).toBe(true);
  await act(async () => tree.root.findByType(Switch).props.onValueChange(false));
  await act(async () => button(tree, 'Show places').props.onPress());
  expect(
    tree.root.findAllByProps({ accessibilityLabel: 'Open Now' }).find((n: any) => n.props.onPress)!
      .props.accessibilityState.checked,
  ).toBe(false);
  await act(async () => tree.unmount());
});
test('sort is outside Filters, requests bounded sorting, and photo promotion does not override it', async () => {
  const tree = await mount();
  jest
    .mocked(api.discover)
    .mockResolvedValue({ places: [places[1]!, places[0]!], notice: null, fallback: false });
  await act(async () => press(tree, 'Sort places'));
  await act(async () => press(tree, 'Highest rated'));
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({ sort: 'rating' }),
  );
  expect(textOf(tree).indexOf('Local Museum')).toBeLessThan(textOf(tree).indexOf('Campus Cafe'));
  expect(textOf(tree)).toContain('limited selection');
  await act(async () => tree.unmount());
});
test('an older request cannot overwrite the newly selected tab or account; account filters reset', async () => {
  const tree = await mount();
  let finish!: (v: Awaited<ReturnType<typeof api.discover>>) => void;
  jest.mocked(api.discover).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  await act(async () => press(tree, 'Food'));
  await act(async () => press(tree, 'Activities'));
  await act(async () =>
    finish({ places: [{ ...places[0]!, name: 'Stale result' }], fallback: false, notice: null }),
  );
  expect(textOf(tree)).not.toContain('Stale result');
  await act(async () => press(tree, 'Open Now'));
  mockUser = 'other-account';
  await act(async () => tree.update(<DiscoverScreen />));
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({ category: 'all', openNow: false, radiusM: 5000 }),
  );
  await act(async () => tree.unmount());
});
test('same-query refresh retains results while loading; initial failure stays distinct from empty', async () => {
  const tree = await mount();
  let finish!: (v: Awaited<ReturnType<typeof api.discover>>) => void;
  jest.mocked(api.discover).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  jest.mocked(api.savePlace).mockRejectedValueOnce(new Error('Offline'));
  await act(async () => press(tree, 'Save Campus Cafe'));
  await act(async () => tree.root.findByType('test-error').props.onRetry());
  expect(textOf(tree)).toContain('Campus Cafe');
  await act(async () => finish({ places: [], fallback: false, notice: null }));
  expect(tree.root.findByType('test-empty').props.title).toBe('No places match your filters.');
  expect(button(tree, 'Adjust filters')).toBeDefined();
  await act(async () => tree.unmount());
});

test('a previous account response cannot repopulate a newly mounted account feed', async () => {
  const tree = await mount();
  let finish!: (v: Awaited<ReturnType<typeof api.discover>>) => void;
  jest.mocked(api.discover).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  await act(async () => press(tree, 'Open Now'));
  mockUser = 'new-account';
  await act(async () => tree.update(<DiscoverScreen />));
  await act(async () =>
    finish({
      places: [{ ...places[0]!, name: 'Previous account result' }],
      fallback: false,
      notice: null,
    }),
  );
  expect(textOf(tree)).not.toContain('Previous account result');
  await act(async () => tree.unmount());
});

test('same-query retry failure retains usable cards without skeletons; a changed query hides them', async () => {
  const tree = await mount();
  jest.mocked(api.savePlace).mockRejectedValueOnce(new Error('Save offline'));
  await act(async () => press(tree, 'Save Campus Cafe'));
  jest.mocked(api.discover).mockRejectedValueOnce(new Error('Feed offline'));
  await act(async () => tree.root.findByType('test-error').props.onRetry());
  expect(textOf(tree)).toContain('Campus Cafe');
  expect(tree.root.findAllByProps({ accessibilityLabel: 'Loading places' })).toHaveLength(0);
  let finish!: (v: any) => void;
  jest.mocked(api.discover).mockReturnValueOnce(
    new Promise((r) => {
      finish = r;
    }),
  );
  await act(async () => press(tree, 'Open Now'));
  expect(textOf(tree)).not.toContain('Campus Cafe');
  expect(tree.root.findAllByProps({ accessibilityLabel: 'Loading places' }).length).toBeGreaterThan(
    0,
  );
  await act(async () => finish({ places: [], fallback: false, notice: null }));
  expect(tree.root.findAllByProps({ accessibilityLabel: 'Loading places' })).toHaveLength(0);
  expect(tree.root.findByType('test-empty')).toBeDefined();
  await act(async () => tree.unmount());
});

test('a deferred favorite updates the card and open details immediately; the latest opposite choice is serialized', async () => {
  let resolve!: (v: { status: 'ok' }) => void;
  jest.mocked(api.savePlace).mockReturnValueOnce(
    new Promise((yes) => {
      resolve = yes;
    }),
  );
  const tree = await mount();
  await act(async () => press(tree, 'Save Campus Cafe'));
  const selected = tree.root.findAll(
    (n: any) => n.props.accessibilityLabel === 'Unsave Campus Cafe' && !!n.props.onPress,
  )[0]!;
  expect(selected.props.accessibilityState.selected).toBe(true);
  expect(selected.props.disabled).toBe(false);
  await act(async () => press(tree, 'Campus Cafe'));
  expect(button(tree, 'Remove saved place')).toBeDefined();
  await act(async () => button(tree, 'Remove saved place').props.onPress());
  expect(button(tree, 'Save place')).toBeDefined();
  expect(api.removeSaved).not.toHaveBeenCalled();
  await act(async () => resolve({ status: 'ok' }));
  expect(api.removeSaved).toHaveBeenCalledWith('food', 'me');
  expect(button(tree, 'Undo')).toBeDefined();
  await act(async () => button(tree, 'Undo').props.onPress());
  expect(button(tree, 'Remove saved place')).toBeDefined();
  await act(async () => tree.unmount());
});

test('switching accounts during a pending favorite discards its queued inverse and Undo', async () => {
  let resolve!: (v: { status: 'ok' }) => void;
  jest.mocked(api.savePlace).mockReturnValueOnce(
    new Promise((yes) => {
      resolve = yes;
    }),
  );
  const tree = await mount();
  await act(async () => press(tree, 'Save Campus Cafe'));
  await act(async () => press(tree, 'Unsave Campus Cafe'));
  mockUser = 'B';
  await act(async () => tree.update(<DiscoverScreen />));
  await act(async () => resolve({ status: 'ok' }));
  expect(api.removeSaved).not.toHaveBeenCalled();
  expect(tree.root.findAllByProps({ accessibilityLabel: 'Unsave Campus Cafe' })).toHaveLength(0);
  expect(button(tree, 'Undo')).toBeUndefined();
  await act(async () => tree.unmount());
});

test('sort, Open Now and Filters share a wrapping toolbar with full labels and actual minimum targets', async () => {
  const { StyleSheet } = jest.requireActual('react-native');
  const { MIN_TARGET } = jest.requireActual('@/components/theme');
  const tree = await mount();
  const controls = ['Sort places', 'Open Now', 'Filters'].map(
    (label) =>
      tree.root.findAll(
        (n: any) =>
          n.props.accessibilityLabel === label &&
          typeof n.props.onPress === 'function' &&
          n.props.style,
      )[0]!,
  );
  const row = controls[0].parent;
  expect(controls.every((n: any) => n.parent === row)).toBe(true);
  expect(StyleSheet.flatten(row.props.style).flexWrap).toBe('wrap');
  for (const control of controls) {
    const style = StyleSheet.flatten(control.props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(MIN_TARGET);
    expect(style.minWidth).toBeGreaterThanOrEqual(MIN_TARGET);
    expect(style.maxWidth).toBe('100%');
    expect(control.props.hitSlop).toBeUndefined();
  }
  expect(textOf(tree)).toContain('Activities');
  expect(textOf(tree)).toContain('limited selection');
  expect(textOf(tree)).toContain('nearby');
  await act(async () => controls[1].props.onPress());
  const open = tree.root.findAll(
    (n: any) => n.props.accessibilityLabel === 'Open Now' && !!n.props.onPress,
  )[0]!;
  expect(open.props.accessibilityState.checked).toBe(true);
  await act(async () => tree.unmount());
});

async function viewFirstPhoto(tree: ReturnType<typeof create>) {
  const list = tree.root.findByType(FlatList);
  await act(async () =>
    list.props.onViewableItemsChanged({
      viewableItems: [{ item: list.props.data[0], isViewable: true }],
    }),
  );
}
function photoFeed(name: string) {
  return {
    places: [
      {
        ...places[1]!,
        photos: [
          {
            name,
            authorAttributions: [
              { displayName: name, uri: 'https://maps.google.com/photographer' },
            ],
          },
        ],
      },
    ],
    fallback: false,
    notice: null,
  };
}

test('account B requests its own photo while A is pending; late A cannot change B', async () => {
  jest.mocked(api.discover).mockResolvedValue(photoFeed('places/p/photos/1'));
  let finishA!: (value: { photoUrl: string }) => void;
  jest
    .mocked(api.discoverPhoto)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finishA = resolve;
      }),
    )
    .mockResolvedValue({ photoUrl: 'https://img/B' });
  const tree = await mount();
  await viewFirstPhoto(tree);
  mockUser = 'B';
  await act(async () => tree.update(<DiscoverScreen />));
  await viewFirstPhoto(tree);
  expect(api.discoverPhoto).toHaveBeenCalledTimes(2);
  expect(api.discoverPhoto).toHaveBeenLastCalledWith('places/p/photos/1', 'B');
  await act(async () => finishA({ photoUrl: 'https://img/old-A' }));
  expect(tree.root.findByType('test-photo').props.uri).toBe('https://img/B');
  await act(async () => tree.unmount());
});

test('mounted visible feed retries failures using fresh metadata after five minutes', async () => {
  jest.useFakeTimers();
  let tree: ReturnType<typeof create> | undefined;
  try {
    jest
      .mocked(api.discover)
      .mockResolvedValueOnce(photoFeed('places/p/photos/old'))
      .mockResolvedValue(photoFeed('places/p/photos/new'));
    jest
      .mocked(api.discoverPhoto)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ photoUrl: 'https://img/new' });
    tree = await mount();
    await viewFirstPhoto(tree);
    expect(api.discoverPhoto).toHaveBeenCalledTimes(1);
    await act(async () => jest.advanceTimersByTime(6 * 60_000));
    expect(api.discover).toHaveBeenCalledTimes(2);
    expect(api.discoverPhoto).toHaveBeenCalledTimes(2);
    expect(api.discoverPhoto).toHaveBeenLastCalledWith('places/p/photos/new', 'me');
    expect(tree.root.findByType('test-photo').props.uri).toBe('https://img/new');
  } finally {
    if (tree) await act(async () => tree!.unmount());
    clearPhotoCache();
    jest.useRealTimers();
  }
});

test('mounted visible feed expires old URLs and shows a placeholder while fresh metadata loads', async () => {
  jest.useFakeTimers();
  let tree: ReturnType<typeof create> | undefined;
  try {
    let finish!: (value: ReturnType<typeof photoFeed>) => void;
    jest
      .mocked(api.discover)
      .mockResolvedValueOnce(photoFeed('places/p/photos/old'))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
    jest
      .mocked(api.discoverPhoto)
      .mockImplementation(async (name) => ({ photoUrl: `https://img/${name}` }));
    tree = await mount();
    await viewFirstPhoto(tree);
    await act(async () => jest.advanceTimersByTime(51 * 60_000));
    expect(tree.root.findByType('test-photo').props.uri).toBeNull();
    expect(api.discoverPhoto).toHaveBeenCalledTimes(1);
    await act(async () => finish(photoFeed('places/p/photos/new')));
    expect(tree.root.findByType('test-photo').props.uri).toBe('https://img/places/p/photos/new');
  } finally {
    if (tree) await act(async () => tree!.unmount());
    clearPhotoCache();
    jest.useRealTimers();
  }
});

test('offscreen and background expiry does not request photos; foreground visible return revalidates', async () => {
  jest.useFakeTimers();
  let tree: ReturnType<typeof create> | undefined;
  try {
    jest.mocked(api.discover).mockResolvedValue(photoFeed('places/p/photos/current'));
    jest.mocked(api.discoverPhoto).mockResolvedValue({ photoUrl: 'https://img/current' });
    tree = await mount();
    await viewFirstPhoto(tree);
    const listeners = jest
      .mocked(AppState.addEventListener)
      .mock.calls.filter(([event]) => event === 'change')
      .map(([, listener]) => listener);
    await act(async () => listeners.forEach((listener) => listener('background')));
    await act(async () => jest.advanceTimersByTime(51 * 60_000));
    expect(api.discoverPhoto).toHaveBeenCalledTimes(1);
    await act(async () => listeners.forEach((listener) => listener('active')));
    expect(api.discoverPhoto).toHaveBeenCalledTimes(2);
    const list = tree.root.findByType(FlatList);
    await act(async () => list.props.onViewableItemsChanged({ viewableItems: [] }));
    await act(async () => jest.advanceTimersByTime(51 * 60_000));
    expect(api.discoverPhoto).toHaveBeenCalledTimes(2);
  } finally {
    if (tree) await act(async () => tree!.unmount());
    clearPhotoCache();
    jest.useRealTimers();
  }
});

test('foreground clock revalidation hides expired URLs even when background timers never ran', async () => {
  jest.useFakeTimers();
  let tree: ReturnType<typeof create> | undefined;
  try {
    let finish!: (value: ReturnType<typeof photoFeed>) => void;
    jest
      .mocked(api.discover)
      .mockResolvedValueOnce(photoFeed('places/p/photos/old'))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
    jest
      .mocked(api.discoverPhoto)
      .mockImplementation(async (name) => ({ photoUrl: `https://img/${name}` }));
    tree = await mount();
    await viewFirstPhoto(tree);
    const listeners = jest
      .mocked(AppState.addEventListener)
      .mock.calls.filter(([event]) => event === 'change')
      .map(([, listener]) => listener);
    await act(async () => listeners.forEach((listener) => listener('background')));
    jest.setSystemTime(Date.now() + 51 * 60_000); // intentionally do not run timers
    await act(async () => listeners.forEach((listener) => listener('active')));
    expect(tree.root.findByType('test-photo').props.uri).toBeNull();
    expect(api.discoverPhoto).toHaveBeenCalledTimes(1);
    await act(async () => finish(photoFeed('places/p/photos/new')));
    expect(tree.root.findByType('test-photo').props.uri).toBe('https://img/places/p/photos/new');
  } finally {
    if (tree) await act(async () => tree!.unmount());
    clearPhotoCache();
    jest.useRealTimers();
  }
});

test('failed metadata refresh backs off while rapid visibility changes do not amplify requests', async () => {
  jest.useFakeTimers();
  let tree: ReturnType<typeof create> | undefined;
  try {
    jest
      .mocked(api.discover)
      .mockResolvedValueOnce(photoFeed('places/p/photos/old'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(photoFeed('places/p/photos/new'));
    jest
      .mocked(api.discoverPhoto)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ photoUrl: 'https://img/new' });
    tree = await mount();
    await viewFirstPhoto(tree);
    await act(async () => jest.advanceTimersByTime(6 * 60_000));
    expect(api.discover).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 3; i++) {
      const list = tree.root.findByType(FlatList);
      await act(async () => list.props.onViewableItemsChanged({ viewableItems: [] }));
      await viewFirstPhoto(tree);
    }
    expect(api.discover).toHaveBeenCalledTimes(2);
    await act(async () => jest.advanceTimersByTime(5 * 60_000));
    expect(api.discover).toHaveBeenCalledTimes(3);
    expect(tree.root.findByType('test-photo').props.uri).toBe('https://img/new');
  } finally {
    if (tree) await act(async () => tree!.unmount());
    clearPhotoCache();
    jest.useRealTimers();
  }
});

test('uses an already-granted device location, never prompts, and names the area', async () => {
  jest.mocked(currentLocation).mockResolvedValue({ lat: 40.94649, lng: -73.06931 });
  jest.mocked(areaName).mockResolvedValue('Port Jefferson');
  const tree = await mount();
  expect(currentLocation).toHaveBeenCalledWith({ prompt: false, timeoutMs: 5000 });
  expect(api.discover).toHaveBeenCalledTimes(1);
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({ lat: 40.946, lng: -73.069 }),
  );
  expect(textOf(tree)).toContain('AROUND PORT JEFFERSON');
  expect(textOf(tree)).toContain('Near you');
  expect(textOf(tree)).not.toContain('STONY BROOK');
  await act(async () => tree.unmount());
});
test('a denied or failed location falls back to campus without a second search', async () => {
  jest.mocked(currentLocation).mockRejectedValue(new Error('services off'));
  const tree = await mount();
  expect(api.discover).toHaveBeenCalledTimes(1);
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(expect.objectContaining(CAMPUS));
  await act(async () => tree.unmount());
});
test('cards show price and the feed shows a result count', async () => {
  const tree = await mount();
  expect(textOf(tree)).toContain('2 places');
  expect(tree.root.findByProps({ accessibilityLabel: 'Price $$' }).props.children).toBe('$$');
  await act(async () => tree.unmount());
});
test('price is hidden on Activities and not sent there', async () => {
  const tree = await mount();
  await act(async () => press(tree, 'Filters'));
  await act(async () => press(tree, '$$'));
  expect(textOf(tree)).toContain('Applies to food only.');
  await act(async () => button(tree, 'Show places').props.onPress());
  expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
    expect.objectContaining({ prices: [2] }),
  );
  await act(async () => press(tree, 'Activities'));
  expect(jest.mocked(api.discover).mock.calls.at(-1)![0]).not.toHaveProperty('prices');
  expect(textOf(tree)).not.toContain('Filters · 1');
  await act(async () => press(tree, 'Filters'));
  expect(tree.root.findAllByProps({ accessibilityLabel: '$$' })).toHaveLength(0);
  await act(async () => tree.unmount());
});
test('an emptied feed names the filter that caused it and offers Clear filters', async () => {
  const tree = await mount();
  await act(async () => press(tree, 'Food'));
  jest
    .mocked(api.discover)
    .mockResolvedValue({ places: [], fallback: false, notice: null, emptyBecause: ['price'] });
  await act(async () => press(tree, 'Filters'));
  await act(async () => press(tree, '$$$$'));
  await act(async () => button(tree, 'Show places').props.onPress());
  const empty = tree.root.findByType('test-empty');
  expect(empty.props.title).toBe('No $$$$ places nearby.');
  expect(empty.props.body).toContain('$$$$ price');
  jest.mocked(api.discover).mockResolvedValue({ places, fallback: false, notice: null });
  await act(async () => button(tree, 'Clear filters').props.onPress());
  expect(jest.mocked(api.discover).mock.calls.at(-1)![0]).not.toHaveProperty('prices');
  await act(async () => tree.unmount());
});
test('Open Now explains places with unverified hours', async () => {
  jest.mocked(api.discover).mockResolvedValue({
    places,
    fallback: false,
    notice: null,
    hoursUnknown: 2,
    hoursUnverified: true,
  });
  const tree = await mount();
  expect(textOf(tree)).toContain('couldn’t verify whether these places are open now');
  jest.mocked(api.discover).mockResolvedValue({
    places,
    fallback: false,
    notice: null,
    hoursUnknown: 3,
    hoursUnverified: false,
  });
  await act(async () => press(tree, 'Open Now'));
  expect(textOf(tree)).toContain('3 places with unverified hours are hidden.');
  await act(async () => tree.unmount());
});

const city = {
  id: 'boston',
  label: 'Boston',
  detail: 'Massachusetts, United States',
  chosen: 'Boston, Massachusetts',
  center: { lat: 42.3601, lng: -71.0589 },
};
const secondCity = {
  id: 'brooklyn',
  label: 'Brooklyn',
  detail: 'New York, United States',
  center: { lat: 40.6782, lng: -73.9442 },
};
const resolved = (hit: typeof city | typeof secondCity) => ({
  ...hit,
  label: 'chosen' in hit ? hit.chosen : hit.label,
});
const locationInput = 'Search cities, neighborhoods, and addresses';
const selectLocation = (tree: ReturnType<typeof create>, hit: typeof city | typeof secondCity) =>
  act(async () => press(tree, `${hit.label}, ${hit.detail}`));

async function typeLocation(tree: ReturnType<typeof create>, query: string) {
  await act(async () => {
    tree.root.findByProps({ accessibilityLabel: locationInput }).props.onChangeText(query);
  });
}

async function suggestLocation(
  tree: ReturnType<typeof create>,
  hit: typeof city | typeof secondCity,
) {
  jest.mocked(api.suggestDiscoverLocations).mockResolvedValueOnce({ suggestions: [hit] });
  jest.mocked(api.resolveDiscoverLocation).mockResolvedValueOnce({ location: resolved(hit) });
  await act(async () => press(tree, 'Change search location'));
  await typeLocation(tree, hit.label);
  await act(async () => jest.advanceTimersByTime(350));
}

describe('Discover search location', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('selects and restores a city; category, text, sort and radius use its center', async () => {
    const local = { ...places[0]!, ...city.center, name: 'Boston Cafe' };
    const tree = await mount();
    jest.mocked(api.discover).mockResolvedValue({ places: [local], fallback: false, notice: null });
    await suggestLocation(tree, city);
    await selectLocation(tree, city);
    expect(textOf(tree)).toContain('AROUND BOSTON, MASSACHUSETTS');
    expect(textOf(tree)).toContain('nearby');
    expect(textOf(tree)).not.toContain('on campus');
    expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
      expect.objectContaining({
        ...city.center,
        category: 'all',
      }),
    );
    for (const [label, category] of [
      ['Food', 'food'],
      ['Activities', 'activities'],
      ['For You', 'all'],
    ]) {
      await act(async () => press(tree, label!));
      expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
        expect.objectContaining({ ...city.center, category }),
      );
    }
    const calls = jest.mocked(api.discover).mock.calls.length;
    await act(async () =>
      tree.root.findByProps({ accessibilityLabel: 'Search places' }).props.onChangeText('Boston'),
    );
    expect(textOf(tree)).toContain('Boston Cafe');
    expect(api.discover).toHaveBeenCalledTimes(calls);
    await act(async () => press(tree, 'Filters'));
    await act(async () => tree.root.findByType('test-slider').props.onValueChange(10));
    await act(async () => button(tree, 'Show places').props.onPress());
    expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
      expect.objectContaining({ ...city.center, radiusM: 16093 }),
    );
    await act(async () => press(tree, 'Sort places'));
    await act(async () => press(tree, 'Nearest'));
    expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
      expect.objectContaining({ ...city.center, sort: 'nearest' }),
    );
    expect(JSON.parse((await AsyncStorage.getItem('wtw.discover-area.v1.me'))!)).toEqual({
      version: 1,
      id: city.id,
      label: 'Boston',
      center: city.center,
      resolvedAt: expect.any(Number),
    });
    await act(async () => tree.unmount());
    jest.mocked(api.discover).mockClear();
    jest.mocked(currentLocation).mockClear();
    jest.mocked(api.resolveDiscoverLocation).mockClear();
    jest.mocked(api.suggestDiscoverLocations).mockClear();
    const restored = await mount();
    expect(api.resolveDiscoverLocation).not.toHaveBeenCalled();
    expect(api.suggestDiscoverLocations).not.toHaveBeenCalled();
    expect(currentLocation).not.toHaveBeenCalled();
    expect(api.discover).toHaveBeenCalledTimes(1);
    expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
      expect.objectContaining(city.center),
    );
    await act(async () => press(restored, 'Change search location'));
    expect(textOf(restored)).toContain('Selected location');
    await act(async () => restored.unmount());
  });

  test('returns to current location and clears manual persistence without retaining GPS', async () => {
    const tree = await mount();
    await suggestLocation(tree, city);
    await selectLocation(tree, city);
    const here = { lat: 40.946, lng: -73.069 };
    jest.mocked(currentLocation).mockResolvedValueOnce(here);
    await act(async () => press(tree, 'Change search location'));
    await act(async () => press(tree, 'Use my current location'));
    expect(currentLocation).toHaveBeenLastCalledWith({ timeoutMs: 8000 });
    expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(expect.objectContaining(here));
    expect(textOf(tree)).toContain('NEAR YOU');
    expect(await AsyncStorage.getItem('wtw.discover-area.v1.me')).toBeNull();
    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  test.each([
    ['permission is off', () => jest.mocked(currentLocation).mockResolvedValueOnce(null)],
    [
      'Couldn’t get your location',
      () => jest.mocked(currentLocation).mockRejectedValueOnce(new Error('timeout')),
    ],
  ])('retains the manual selection after %s', async (message, fail) => {
    const tree = await mount();
    await suggestLocation(tree, city);
    await selectLocation(tree, city);
    fail();
    await act(async () => press(tree, 'Change search location'));
    await act(async () => press(tree, 'Use my current location'));
    expect(textOf(tree)).toContain(message);
    expect(textOf(tree)).toContain('AROUND BOSTON, MASSACHUSETTS');
    expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
      expect.objectContaining(city.center),
    );
    expect(JSON.parse((await AsyncStorage.getItem('wtw.discover-area.v1.me'))!)).toEqual(
      expect.objectContaining({ id: city.id, center: city.center }),
    );
    expect(tree.root.findByProps({ accessibilityLabel: locationInput })).toBeDefined();
    await act(async () => press(tree, 'Clear saved location and use Stony Brook'));
    expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(expect.objectContaining(CAMPUS));
    expect(await AsyncStorage.getItem('wtw.discover-area.v1.me')).toBeNull();
    await act(async () => tree.unmount());
  });

  test('ignores late GPS and previous-center feeds and drops old places while loading', async () => {
    const tree = await mount();
    let finishGps!: (center: typeof city.center) => void;
    jest
      .mocked(currentLocation)
      .mockReturnValueOnce(new Promise((resolve) => (finishGps = resolve)));
    let finishFeed!: (feed: Awaited<ReturnType<typeof api.discover>>) => void;
    jest.mocked(api.discover).mockReturnValueOnce(new Promise((resolve) => (finishFeed = resolve)));
    await suggestLocation(tree, city);
    await act(async () => press(tree, 'Use my current location'));
    await selectLocation(tree, city);
    expect(textOf(tree)).not.toContain('Campus Cafe');
    const obsolete = jest.mocked(api.discover).mock.lastCall?.[2];
    const local = { ...places[0]!, ...secondCity.center, name: 'Brooklyn Cafe' };
    jest.mocked(api.discover).mockResolvedValue({ places: [local], notice: null, fallback: false });
    await suggestLocation(tree, secondCity);
    await selectLocation(tree, secondCity);
    expect(obsolete?.aborted).toBe(true);
    await act(async () => {
      finishGps(CAMPUS);
      finishFeed({
        places: [{ ...places[0]!, name: 'Stale Cafe' }],
        notice: null,
        fallback: false,
      });
    });
    expect(textOf(tree)).not.toContain('Stale Cafe');
    expect(textOf(tree)).toContain('Brooklyn Cafe');
    expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
      expect.objectContaining(secondCity.center),
    );
    await act(async () => tree.unmount());
  });

  test('starts a new session when the search is cleared and displays the daily quota error', async () => {
    const tree = await mount();
    await act(async () => press(tree, 'Change search location'));
    jest.mocked(api.suggestDiscoverLocations).mockResolvedValueOnce({ suggestions: [city] });
    await typeLocation(tree, 'Boston');
    await act(async () => jest.advanceTimersByTime(350));
    const first = jest.mocked(api.suggestDiscoverLocations).mock.lastCall?.[3];

    await typeLocation(tree, '');
    const message = 'Daily location search limit reached. Try again tomorrow (UTC).';
    jest
      .mocked(api.suggestDiscoverLocations)
      .mockRejectedValueOnce(new ApiError('RATE_LIMITED', message, 429));
    await typeLocation(tree, 'Brooklyn');
    await act(async () => jest.advanceTimersByTime(350));
    const second = jest.mocked(api.suggestDiscoverLocations).mock.lastCall?.[3];
    expect(second).toEqual(expect.any(String));
    expect(second).not.toBe(first);
    expect(textOf(tree)).toContain(message);
    await act(async () => tree.unmount());
  });

  test('debounces typing and rejects obsolete searches and resolutions', async () => {
    const tree = await mount();
    await act(async () => press(tree, 'Change search location'));
    let finish!: (value: { suggestions: DiscoverLocationSuggestion[] }) => void;
    jest
      .mocked(api.suggestDiscoverLocations)
      .mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await typeLocation(tree, 'Bos');
    await typeLocation(tree, 'Boston');
    await act(async () => jest.advanceTimersByTime(349));
    expect(api.suggestDiscoverLocations).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1));
    expect(api.suggestDiscoverLocations).toHaveBeenCalledTimes(1);
    const signal = jest.mocked(api.suggestDiscoverLocations).mock.calls[0]![2];
    jest.mocked(api.suggestDiscoverLocations).mockResolvedValueOnce({ suggestions: [] });
    await typeLocation(tree, 'Brooklyn');
    expect(signal.aborted).toBe(true);
    await act(async () => jest.advanceTimersByTime(350));
    await act(async () => finish({ suggestions: [city] }));
    expect(textOf(tree)).toContain('No locations found');
    expect(textOf(tree)).not.toContain('Massachusetts');
    jest.mocked(api.suggestDiscoverLocations).mockRejectedValueOnce(new Error('unavailable'));
    await typeLocation(tree, 'Albany');
    await act(async () => jest.advanceTimersByTime(350));
    expect(textOf(tree)).toContain('Location search is unavailable');

    jest
      .mocked(api.suggestDiscoverLocations)
      .mockResolvedValueOnce({ suggestions: [city, secondCity] });
    await typeLocation(tree, 'new query');
    await act(async () => jest.advanceTimersByTime(350));
    let finishResolution!: (value: { location: ResolvedDiscoverLocation }) => void;
    jest
      .mocked(api.resolveDiscoverLocation)
      .mockReturnValueOnce(new Promise((resolve) => (finishResolution = resolve)));
    await selectLocation(tree, city);
    const token = jest.mocked(api.suggestDiscoverLocations).mock.calls[0]![3];
    expect(token).toMatch(/^[a-f0-9]{32}$/);
    expect(jest.mocked(api.suggestDiscoverLocations).mock.calls.map((call) => call[3])).toEqual(
      Array(4).fill(token),
    );
    expect(jest.mocked(api.resolveDiscoverLocation).mock.calls[0]![3]).toBe(token);
    const resolveSignal = jest.mocked(api.resolveDiscoverLocation).mock.calls[0]![2];
    await act(async () => tree.root.findByType('test-sheet').props.onClose());
    expect(resolveSignal.aborted).toBe(true);
    await act(async () => finishResolution({ location: resolved(city) }));
    expect(api.discover).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  test('manual search uses the server after GPS denial on Android', async () => {
    const { Platform } = jest.requireActual('react-native');
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const tree = await mount();
      await act(async () => press(tree, 'Change search location'));
      await act(async () => press(tree, 'Use my current location'));
      expect(textOf(tree)).toContain('permission is off');
      jest.mocked(api.suggestDiscoverLocations).mockResolvedValueOnce({ suggestions: [city] });
      jest.mocked(api.resolveDiscoverLocation).mockResolvedValueOnce({ location: resolved(city) });
      const calls = jest.mocked(currentLocation).mock.calls.length;
      await typeLocation(tree, 'Boston');
      await act(async () => jest.advanceTimersByTime(350));
      expect(api.suggestDiscoverLocations).toHaveBeenCalledWith(
        'Boston',
        'me',
        expect.anything(),
        expect.any(String),
      );
      await selectLocation(tree, city);
      expect(currentLocation).toHaveBeenCalledTimes(calls);
      expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
        expect.objectContaining({ ...city.center, centerMode: 'manual' }),
      );
      await act(async () => tree.unmount());
    } finally {
      platform.restore();
    }
  });

  test('isolates a cached center across account switches and sign-out', async () => {
    const tree = await mount();
    await suggestLocation(tree, city);
    await selectLocation(tree, city);
    jest.mocked(api.discover).mockClear();
    jest.mocked(api.resolveDiscoverLocation).mockClear();

    mockUser = null;
    await act(async () => tree.update(<DiscoverScreen />));
    expect(tree.toJSON()).toBeNull();
    expect(api.discover).not.toHaveBeenCalled();

    mockUser = 'other';
    await act(async () => tree.update(<DiscoverScreen />));
    expect(api.discover).toHaveBeenCalledWith(
      expect.objectContaining(CAMPUS),
      'other',
      expect.anything(),
    );
    expect(textOf(tree)).not.toContain('BOSTON');

    mockUser = 'me';
    await act(async () => tree.update(<DiscoverScreen />));
    expect(api.discover).toHaveBeenLastCalledWith(
      expect.objectContaining(city.center),
      'me',
      expect.anything(),
    );
    expect(api.resolveDiscoverLocation).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  test('removes corrupt storage and continues with passive GPS', async () => {
    await AsyncStorage.setItem('wtw.discover-area.v1.me', '{truncated');
    jest.mocked(currentLocation).mockResolvedValueOnce(CAMPUS);
    const tree = await mount();
    expect(currentLocation).toHaveBeenCalledWith({ prompt: false, timeoutMs: 5000 });
    expect(api.resolveDiscoverLocation).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem('wtw.discover-area.v1.me')).toBeNull();
    await act(async () => tree.unmount());
  });

  test.each([
    { center: { lat: 91, lng: 0 }, resolvedAt: Date.now() },
    { center: city.center, resolvedAt: Date.now() - 31 * 24 * 60 * 60 * 1000 },
  ])('refreshes invalid or expired cached coordinates before loading the feed', async (cached) => {
    await AsyncStorage.setItem(
      'wtw.discover-area.v1.me',
      JSON.stringify({
        ...cached,
        version: 1,
        id: city.id,
        label: 'Boston',
      }),
    );
    jest.mocked(api.resolveDiscoverLocation).mockResolvedValueOnce({ location: resolved(city) });
    const tree = await mount();
    expect(api.resolveDiscoverLocation).toHaveBeenCalledTimes(1);
    expect(api.discover).toHaveBeenCalledTimes(1);
    expect(api.discover).toHaveBeenCalledWith(
      expect.objectContaining(city.center),
      'me',
      expect.anything(),
    );
    await act(async () => tree.unmount());
  });

  test('rejects invalid coordinates when restoring a saved ID', async () => {
    await AsyncStorage.setItem('wtw.discover-area.v1.me', city.id);
    jest.mocked(api.resolveDiscoverLocation).mockResolvedValueOnce({
      location: { ...resolved(city), center: { lat: 91, lng: 0 } },
    });
    const tree = await mount();
    expect(api.discover).toHaveBeenCalledTimes(1);
    expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(expect.objectContaining(CAMPUS));
    expect(tree.root.findByType('test-error').props.message).toContain(
      'restore your saved search location',
    );
    expect(await AsyncStorage.getItem('wtw.discover-area.v1.me')).toBe(city.id);
    await act(async () => tree.unmount());
  });

  test('switching accounts during restoration cancels the old lookup before any old feed loads', async () => {
    await AsyncStorage.setItem('wtw.discover-area.v1.me', city.id);
    let finish!: (value: { location: ResolvedDiscoverLocation }) => void;
    jest
      .mocked(api.resolveDiscoverLocation)
      .mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const tree = await mount();
    expect(api.discover).not.toHaveBeenCalled();
    const signal = jest.mocked(api.resolveDiscoverLocation).mock.calls[0]![2];
    mockUser = 'other';
    await act(async () => tree.update(<DiscoverScreen />));
    expect(signal.aborted).toBe(true);
    await act(async () => finish({ location: resolved(city) }));
    expect(api.discover).toHaveBeenCalledTimes(1);
    expect(api.discover).toHaveBeenCalledWith(
      expect.objectContaining(CAMPUS),
      'other',
      expect.anything(),
    );
    expect(textOf(tree)).not.toContain('BOSTON');
    await act(async () => tree.unmount());
  });

  test('a manual choice wins while passive GPS is still resolving', async () => {
    let finish!: (center: typeof city.center) => void;
    jest.mocked(currentLocation).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const tree = await mount();
    expect(api.discover).not.toHaveBeenCalled();
    await suggestLocation(tree, city);
    await selectLocation(tree, city);
    await act(async () => finish(CAMPUS));
    expect(api.discover).toHaveBeenCalledTimes(1);
    expect(jest.mocked(api.discover).mock.lastCall?.[0]).toEqual(
      expect.objectContaining(city.center),
    );
    await act(async () => tree.unmount());
  });
});
