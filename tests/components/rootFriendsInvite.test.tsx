import React from 'react';
import { router } from 'expo-router';
import RootLayout from '../../app/_layout';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { redirectSystemPath } from '../../app/+native-intent';
import { clearPendingFriends, hasPendingFriends } from '@/lib/pendingFriends';
type Node = { props: { guard?: boolean }; findAllByProps(p: object): Node[] };
let mockPathname = '/';
const { create, act } = jest.requireActual<{
  create(e: React.ReactElement): {
    root: { findAllByType(t: string): Node[] };
    update(e: React.ReactElement): void;
    unmount(): void;
  };
  act(work: () => void | Promise<void>): Promise<void>;
}>('react-test-renderer');
jest.mock('@expo-google-fonts/poppins', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(), hideAsync: jest.fn() }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/hooks/useAuth', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: jest.fn(),
}));
jest.mock('@/hooks/useProfile', () => ({
  ProfileProvider: ({ children }: { children: React.ReactNode }) => children,
  useProfile: jest.fn(),
}));
jest.mock('@/lib/notify', () => ({
  configureNotifications: jest.fn(),
  onNotificationTap: () => () => {},
}));
jest.mock('@/lib/push', () => ({ registerForPush: jest.fn() }));
jest.mock('@/lib/pendingJoin', () => ({ takePendingJoin: () => null }));
jest.mock('@/lib/pendingInvite', () => ({ takePendingInvite: async () => null }));
jest.mock('expo-router', () => {
  const React = jest.requireActual('react');
  const Stack = ({ children }: { children: React.ReactNode }) => children;
  Stack.Protected = function Protected(p: { children: React.ReactNode }) {
    return React.createElement('test-protected', p, p.children);
  };
  Stack.Screen = function Screen(p: object) {
    return React.createElement('test-screen', p);
  };
  return {
    Stack,
    router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn() },
    usePathname: () => mockPathname,
  };
});
describe('Friends invitations', () => {
  const session = {
    user: { id: 'recipient', email: 'recipient@example.com' },
    accessToken: 'token',
  };

  function profile(username: string | null, optionalSetupPending = false) {
    jest.mocked(useProfile).mockReturnValue({
      failed: false,
      loading: false,
      username,
      displayName: 'Recipient',
      optionalSetupPending,
    } as ReturnType<typeof useProfile>);
  }

  beforeEach(() => {
    jest.clearAllMocks();
    clearPendingFriends();
    mockPathname = redirectSystemPath({ path: 'wtw://friends', initial: true });
  });

  afterEach(() => {
    mockPathname = '/';
    clearPendingFriends();
  });

  test('native intent rewrites only the fixed Friends link', () => {
    expect(mockPathname).toBe('/friend-invite');
    expect(redirectSystemPath({ path: 'wtw:///friends', initial: false })).toBe('/friend-invite');
    for (const path of [
      'wtw://friends?requests=1',
      'wtw://friends/elsewhere',
      'wtw://join/ABCD',
      'wtw://i/token',
      'wtw://p/id',
      'wtw://pick/123/lobby',
      'https://example.com/friends',
    ]) {
      expect(redirectSystemPath({ path, initial: false })).toBe(path);
    }
  });

  test('an authorized recipient proceeds straight to Friends and consumes the link once', async () => {
    profile('recipient');
    jest.mocked(useAuth).mockReturnValue({ session, loading: false });
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<RootLayout />);
    });
    expect(router.dismissTo).toHaveBeenCalledTimes(1);
    expect(router.dismissTo).toHaveBeenCalledWith('/friends');
    mockPathname = '/friends';
    await act(async () => tree.update(<RootLayout />));
    expect(router.navigate).not.toHaveBeenCalled();
    expect(hasPendingFriends()).toBe(false);
    await act(async () => tree.unmount());
  });

  test('cold start waits for session restoration before handing off to Friends', async () => {
    profile(null);
    jest.mocked(useAuth).mockReturnValue({ session: null, loading: true });
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<RootLayout />);
    });
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();

    profile('recipient');
    jest.mocked(useAuth).mockReturnValue({ session, loading: false });
    await act(async () => tree.update(<RootLayout />));
    expect(router.dismissTo).toHaveBeenCalledTimes(1);
    expect(router.dismissTo).toHaveBeenCalledWith('/friends');
    expect(hasPendingFriends()).toBe(false);
    await act(async () => tree.unmount());
  });

  test('a link received during profile restoration stays with that account', async () => {
    jest.mocked(useAuth).mockReturnValue({ session, loading: false });
    jest.mocked(useProfile).mockReturnValue({ loading: true } as ReturnType<typeof useProfile>);
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<RootLayout />);
    });
    expect(hasPendingFriends()).toBe(true);
    expect(router.dismissTo).not.toHaveBeenCalled();

    profile('other_account');
    jest.mocked(useAuth).mockReturnValue({
      session: { ...session, user: { ...session.user, id: 'other' } },
      loading: false,
    });
    await act(async () => tree.update(<RootLayout />));
    expect(router.dismissTo).toHaveBeenCalledWith('/');
    expect(hasPendingFriends()).toBe(false);
    await act(async () => tree.unmount());
  });

  test('a warm signed-out link opens Friends exactly once after sign-in', async () => {
    profile(null);
    jest.mocked(useAuth).mockReturnValue({ session: null, loading: false });
    mockPathname = '/sign-in';
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<RootLayout />);
    });
    mockPathname = redirectSystemPath({ path: 'wtw://friends', initial: false });
    await act(async () => tree.update(<RootLayout />));
    expect(router.replace).toHaveBeenCalledWith('/sign-in');

    mockPathname = '/sign-in';
    await act(async () => tree.update(<RootLayout />));
    profile('recipient');
    jest.mocked(useAuth).mockReturnValue({ session, loading: false });
    mockPathname = '/';
    await act(async () => tree.update(<RootLayout />));
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith('/friends');
    expect(hasPendingFriends()).toBe(false);
    await act(async () => tree.unmount());
  });

  test.each(['switch account', 'sign out'])(
    'discards the first account’s pending link on %s even if its profile never loaded',
    async (transition) => {
      profile(null);
      jest.mocked(useAuth).mockReturnValue({ session: null, loading: false });
      let tree!: ReturnType<typeof create>;
      await act(async () => {
        tree = create(<RootLayout />);
      });
      expect(router.replace).toHaveBeenCalledWith('/sign-in');

      mockPathname = '/sign-in';
      jest.mocked(useAuth).mockReturnValue({ session, loading: false });
      jest.mocked(useProfile).mockReturnValue({ loading: true } as ReturnType<typeof useProfile>);
      await act(async () => tree.update(<RootLayout />));
      expect(hasPendingFriends()).toBe(true);
      if (transition === 'sign out') {
        jest.mocked(useAuth).mockReturnValue({ session: null, loading: false });
        await act(async () => tree.update(<RootLayout />));
        expect(hasPendingFriends()).toBe(false);
      }

      profile('other_account');
      jest.mocked(useAuth).mockReturnValue({
        session: { ...session, user: { ...session.user, id: 'other' } },
        loading: false,
      });
      mockPathname = '/';
      await act(async () => tree.update(<RootLayout />));
      expect(hasPendingFriends()).toBe(false);
      expect(router.navigate).not.toHaveBeenCalled();
      await act(async () => tree.unmount());
    },
  );

  test('a signed-out recipient resumes Friends after sign-in and first-run setup', async () => {
    jest.mocked(useAuth).mockReturnValue({ session: null, loading: false });
    profile(null);
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<RootLayout />);
    });
    expect(router.replace).toHaveBeenCalledWith('/sign-in');
    expect(router.navigate).not.toHaveBeenCalled();

    mockPathname = '/sign-in';
    jest.mocked(useAuth).mockReturnValue({ session: null, loading: true });
    await act(async () => tree.update(<RootLayout />));
    expect(hasPendingFriends()).toBe(true);

    jest.mocked(useAuth).mockReturnValue({ session, loading: false });
    mockPathname = '/welcome';
    await act(async () => tree.update(<RootLayout />));
    expect(router.navigate).not.toHaveBeenCalled();

    profile('recipient', true);
    mockPathname = '/';
    await act(async () => tree.update(<RootLayout />));
    expect(router.push).toHaveBeenCalledWith('/onboarding');
    expect(router.navigate).not.toHaveBeenCalled();

    mockPathname = '/onboarding';
    profile('recipient');
    await act(async () => tree.update(<RootLayout />));
    expect(router.navigate).not.toHaveBeenCalled();

    mockPathname = '/';
    await act(async () => tree.update(<RootLayout />));
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith('/friends');
    await act(async () => tree.update(<RootLayout />));
    expect(router.navigate).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  test.each(['/intro', '/join/ABCD', '/i/token', '/p/id', '/pick/123/lobby'])(
    'leaving signed-out sign-in for %s abandons the Friends invitation',
    async (path) => {
      jest.mocked(useAuth).mockReturnValue({ session: null, loading: false });
      profile(null);
      let tree!: ReturnType<typeof create>;
      await act(async () => {
        tree = create(<RootLayout />);
      });
      expect(hasPendingFriends()).toBe(true);
      mockPathname = '/sign-in';
      await act(async () => tree.update(<RootLayout />));
      expect(hasPendingFriends()).toBe(true);

      mockPathname = path;
      await act(async () => tree.update(<RootLayout />));
      expect(hasPendingFriends()).toBe(false);
      expect(router.replace).toHaveBeenCalledTimes(1);
      expect(router.dismissTo).not.toHaveBeenCalled();

      mockPathname = '/';
      jest.mocked(useAuth).mockReturnValue({ session, loading: false });
      profile('recipient');
      await act(async () => tree.update(<RootLayout />));
      expect(router.navigate).not.toHaveBeenCalled();
      await act(async () => tree.unmount());
    },
  );
});
