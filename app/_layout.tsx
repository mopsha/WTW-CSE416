import { useMotionPreference } from '@/hooks/useMotionPreference';
import { resumePendingProfile } from '@/lib/pendingProfile';
import { hasRequiredIdentity } from '@shared/api/userProfiles.ts';
import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/poppins';
import { router, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { Button, ErrorState, Screen } from '@/components';
import { colors } from '@/components/theme';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { useAvatarLifecycle } from '@/hooks/useAvatarSource';
import { ProfileProvider, useProfile } from '@/hooks/useProfile';
import { api } from '@/lib/api';
import { auth } from '@/lib/auth';
import { hasSeenIntro, markIntroSeen } from '@/lib/intro';
import { configureNotifications, onNotificationTap } from '@/lib/notify';
import {
  bindPendingFriends,
  clearPendingFriends,
  setPendingFriends,
  takePendingFriends,
} from '@/lib/pendingFriends';
import { takePendingInvite, setPendingInvite } from '@/lib/pendingInvite';
import { takePendingJoin } from '@/lib/pendingJoin';
import { registerForPush } from '@/lib/push';

void SplashScreen.preventAutoHideAsync();
configureNotifications();

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <AuthProvider>
        <ProfileProvider>
          <RootStack />
        </ProfileProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}

function RootStack() {
  const reducedMotion = useMotionPreference();
  const { session, loading } = useAuth();
  const profile = useProfile();
  const [fontsLoaded, fontError] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
  });
  // Read once at launch; null until known so a returning device never flashes the intro.
  const [introSeen, setIntroSeen] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    void hasSeenIntro().then((seen) => active && setIntroSeen(seen));
    return () => {
      active = false;
    };
  }, []);
  // Anyone who has signed in on this device has met WTW: after a sign-out, go to sign-in.
  if (session && introSeen === false) setIntroSeen(true);
  useEffect(() => {
    if (session) void markIntroSeen();
  }, [session]);
  // A font failure falls back to the system font rather than blocking the app.
  const ready = !loading && !profile.loading && (fontsLoaded || !!fontError) && introSeen !== null;
  const needsName =
    !!session && !profile.failed && !hasRequiredIdentity(profile.displayName, profile.username);
  const inApp = !!session && !profile.failed && !needsName;
  const pathname = usePathname();
  useAvatarLifecycle(session?.user.id, pathname, session?.user.email);
  const offered = useRef<string | null>(null);
  const friendsRoute = useRef<'new' | 'pending' | 'leaving'>('new');
  const resuming = useRef(false);
  const mounted = useRef(true);
  const [resumeRetry, setResumeRetry] = useState(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const userId = session?.user.id;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  // Keep this device's push token current on every start (it can change; Alan's route upserts).
  useEffect(() => {
    if (ready && inApp && userId) void registerForPush();
  }, [ready, inApp, userId]);

  // Tapping a WTW notification opens the screen it points at (e.g. the results), including
  // the tap that launched the app; wait for the signed-in stack so the route exists.
  useEffect(() => {
    if (!ready || !inApp || !userId) return;
    return onNotificationTap((route, notificationId) => {
      if (notificationId) void api.markNotificationRead(notificationId, userId).catch(() => {});
      router.push(route as never);
    });
  }, [ready, inApp, userId]);

  useEffect(() => {
    // Claim the handoff as soon as auth settles, including while the profile is loading.
    if (!loading) bindPendingFriends(userId ?? null);
    if (pathname !== '/friend-invite') {
      friendsRoute.current = 'new';
      if (ready && !userId && pathname !== '/sign-in') clearPendingFriends();
      return;
    }
    if (loading || friendsRoute.current === 'leaving') return;
    if (friendsRoute.current === 'new') {
      friendsRoute.current = 'pending';
      setPendingFriends(userId ?? null);
    }
    if (ready && (!userId || needsName)) {
      friendsRoute.current = 'leaving';
      router.replace(userId ? '/welcome' : '/sign-in');
    }
  }, [loading, ready, pathname, userId, needsName]);

  // Resume links after the authenticated stack and first-run setup are ready.
  useEffect(() => {
    if (!session) {
      offered.current = null;
      return;
    }
    if (!ready || !inApp) return;
    if (!profile.optionalSetupPending) offered.current = null;
    if (profile.optionalSetupPending && offered.current !== userId) {
      offered.current = userId ?? null;
      if (pathname === '/friend-invite') router.replace('/onboarding');
      else if (pathname !== '/onboarding' && !pathname.startsWith('/p/'))
        router.push('/onboarding');
      return;
    }
    if (pathname === '/onboarding') return;
    if (profile.optionalSetupPending && pathname === '/friend-invite') {
      router.dismissTo('/onboarding');
      return;
    }
    const code = takePendingJoin();
    if (code) {
      router.push({ pathname: '/join/[code]', params: { code } });
      return;
    }
    if (resuming.current) return;
    resuming.current = true;
    let current = true;
    let retry = false;
    void (async () => {
      const token = await takePendingInvite();
      if (token) {
        if (current) router.push({ pathname: '/i/[token]', params: { token } });
        else {
          await setPendingInvite(token);
          retry = true;
        }
        return;
      }
      let openedProfile = false;
      retry = await resumePendingProfile(
        () => current,
        (id) => {
          openedProfile = true;
          const route = { pathname: '/p/[id]' as const, params: { id } };
          if (pathname.startsWith('/p/')) router.replace(route);
          else router.push(route);
        },
        userId,
      );
      if (openedProfile || retry || !current || profile.optionalSetupPending || !userId) return;
      // Stay out of active Pick, join, group invite and profile destinations.
      if (pathname === '/friend-invite') {
        if (friendsRoute.current === 'leaving') return;
        friendsRoute.current = 'leaving';
        router.dismissTo(takePendingFriends(userId) ? '/friends' : '/');
      } else if (pathname === '/' && takePendingFriends(userId)) router.navigate('/friends');
      else if (pathname === '/friends') takePendingFriends(userId);
    })()
      .catch(() => {
        /* Keep navigation failures from becoming unhandled rejections. */
      })
      .finally(() => {
        resuming.current = false;
        if ((retry || !current) && mounted.current) setResumeRetry((n) => n + 1);
      });
    return () => {
      current = false;
    };
  }, [ready, inApp, userId, session, profile.optionalSetupPending, pathname, resumeRetry]);

  // Keep the splash up until the stored session and fonts are loaded. Rendering the
  // guarded Stack earlier treats a signed-in user as signed out for a moment, which
  // redirects deep links (e.g. a reload on /pick/:id/swipe) back to Home.
  if (!ready)
    return session && !loading && profile.loading ? (
      <Screen title="Loading your profile…">{null}</Screen>
    ) : null;

  // A failed lookup says nothing about whether identity is complete. Keep the
  // navigator unmounted so a restored deep link is not redirected into onboarding.
  if (session && profile.failed)
    return (
      <Screen title="Could not load your profile">
        <ErrorState message="Check your connection and try again." onRetry={profile.retry} />
        <Button
          label="Sign out"
          variant="link"
          onPress={() => void auth.signOut().catch(() => {})}
        />
      </Screen>
    );

  // Every Pick screen draws its own top bar (the demo look), so the native header is off.
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: reducedMotion ? 'none' : 'default',
        }}
      >
        {/* Signed out, Stack.Protected falls back to the first available screen: the intro
            until this device has seen it, then sign-in. The intro leaves with replace, so its
            guard staying true until sign-in never redirects mid-flow. */}
        <Stack.Protected guard={!session && introSeen === false}>
          <Stack.Screen name="intro" />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={needsName}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
        <Stack.Protected guard={inApp}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="groups" />
          <Stack.Screen name="onboarding" />
          <Stack.Screen name="preferences" />
          <Stack.Screen name="settings/index" />
          <Stack.Screen name="settings/profile" />
          <Stack.Screen name="settings/blocked" />
          <Stack.Screen name="settings/password" />
          <Stack.Screen name="users/[id]" />
          <Stack.Screen name="messages/[id]" />
          <Stack.Screen name="hang/[id]" />
          <Stack.Screen name="pick/new" />
          <Stack.Screen
            name="pick/[id]/index"
            options={{ animation: reducedMotion ? 'none' : 'fade' }}
          />
          <Stack.Screen name="pick/[id]/lobby" />
          <Stack.Screen name="pick/[id]/swipe" options={{ gestureEnabled: false }} />
          <Stack.Screen
            name="pick/[id]/waiting"
            options={{ animation: reducedMotion ? 'none' : 'fade' }}
          />
          <Stack.Screen
            name="pick/[id]/results"
            options={{ animation: reducedMotion ? 'none' : 'fade' }}
          />
          <Stack.Screen
            name="pick/[id]/vote"
            options={{ animation: reducedMotion ? 'none' : 'fade' }}
          />
          <Stack.Screen
            name="pick/[id]/winner"
            options={{ animation: reducedMotion ? 'none' : 'fade' }}
          />
          <Stack.Screen name="history" />
          <Stack.Screen name="inbox" />
        </Stack.Protected>
        {/* Join and invite links open signed in or out; the screen sends you to sign-in if needed.
            Listed last so it is never the guard's fallback screen. */}
        <Stack.Screen name="join/[code]" options={{ animation: reducedMotion ? 'none' : 'fade' }} />
        <Stack.Screen name="p/[id]" options={{ animation: reducedMotion ? 'none' : 'fade' }} />
        <Stack.Screen name="i/[token]" options={{ animation: reducedMotion ? 'none' : 'fade' }} />
        <Stack.Screen name="friend-invite" />
      </Stack>
    </>
  );
}
