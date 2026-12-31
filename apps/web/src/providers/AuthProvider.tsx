import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthResponse, CurrentUserDto, LoginInput, RegisterInput, UpdateProfileInput } from '@kaned/shared';
import { bootstrapSession, getAccessToken, http, onConsentRequired, onUnauthenticated, serverUnreachable, setAccessToken } from '@/lib/api';
import { offline, type Resumed } from '@/features/offline/offline';
import { queryClient } from '@/lib/queryClient';
import { forgetPush, syncPush } from '@/features/reminders/push';
import { emptyShelf } from '@/features/convert/shelf';

interface AuthContextValue {
  user: CurrentUserDto | null;
  /** True until the refresh-on-load has settled, so routes do not flash. */
  initialising: boolean;
  /** The app was opened from the profile saved on this device, because the server cannot be reached. */
  offlineSession: boolean;
  /** Opens the saved profile and files without the server; the passphrase is asked for when there is one. */
  openOffline: (pass?: string) => Promise<Resumed['state']>;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (input: UpdateProfileInput) => Promise<void>;
  setUser: (user: CurrentUserDto) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUserDto | null>(null);
  const [initialising, setInitialising] = useState(true);

  const [offlineSession, setOfflineSession] = useState(false);

  // A page reload still has the refresh cookie, so the session survives it.
  const connect = useCallback(async () => {
    const session = await bootstrapSession();
    if (session) {
      setUser(session.user);
      setOfflineSession(false);
      setInitialising(false);
      return;
    }
    // No answer at all: whoever has files here may still open them, so keep waiting (see Booting) or stay offline.
    if (serverUnreachable()) {
      if ((await offline.resumable()) === false) setInitialising(false);
      return;
    }
    await offline.sessionEnded(false);
    setUser(null);
    setOfflineSession(false);
    setInitialising(false);
  }, []);

  const openOffline = useCallback(async (pass?: string) => {
    const r = await offline.resume(pass);
    // The server may have answered in the meantime; its word wins.
    if (r.state === 'open' && !getAccessToken()) {
      setUser(r.user);
      setOfflineSession(true);
      setInitialising(false);
    }
    return r.state;
  }, []);

  useEffect(() => {
    void connect();
  }, [connect]);

  // Without the server: try again when the network returns, and now and then in case only the server was away.
  const waiting = initialising || offlineSession;
  useEffect(() => {
    if (!waiting) return;
    const again = () => navigator.onLine && void connect();
    window.addEventListener('online', again);
    const id = window.setInterval(again, 60_000);
    return () => {
      window.removeEventListener('online', again);
      window.clearInterval(id);
    };
  }, [waiting, connect]);

  useEffect(() => {
    if (user && !offlineSession) void offline.attach(user);
  }, [user, offlineSession]);

  const signedInId = offlineSession ? undefined : user?.id;
  useEffect(() => {
    if (signedInId) void syncPush(signedInId);
  }, [signedInId]);

  useEffect(() => {
    onUnauthenticated((blocked) => {
      void offline.sessionEnded(blocked);
      setUser(null);
      setOfflineSession(false);
      setAccessToken(null);
      queryClient.clear();
    });
  }, []);

  // Onboarding state can change in another tab (or a new version of the notes): read the account again
  // when the API says consent is missing, and when this tab comes back into focus.
  useEffect(() => {
    let last = 0;
    const refetch = (force: boolean) => {
      if (!getAccessToken()) return;
      if (!force && Date.now() - last < 10_000) return;
      last = Date.now();
      http
        .get<CurrentUserDto>('/auth/me')
        .then(({ data }) => setUser((u) => (u ? data : u)))
        .catch(() => undefined);
    };
    onConsentRequired(() => refetch(true));
    const onFocus = () => refetch(false);
    const onVisible = () => document.visibilityState === 'visible' && refetch(false);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const apply = useCallback((data: AuthResponse) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
    setOfflineSession(false);
    queryClient.clear();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      initialising,
      offlineSession,
      openOffline,
      setUser,
      async login(input) {
        const { data } = await http.post<AuthResponse>('/auth/login', input);
        apply(data);
      },
      async register(input) {
        const { data } = await http.post<AuthResponse>('/auth/register', input);
        apply(data);
      },
      async updateProfile(input) {
        const { data } = await http.patch<CurrentUserDto>('/auth/me', input);
        setUser(data);
      },
      async logout() {
        // First, while the session still answers: the next person on this device must not get this one's schedule.
        await forgetPush();
        await http.post('/auth/logout').catch(() => undefined);
        await offline.signOut();
        // Files the converter kept here are not encrypted: they leave with their owner.
        if (user) await emptyShelf(user.id).catch(() => undefined);
        setAccessToken(null);
        setUser(null);
        setOfflineSession(false);
        queryClient.clear();
        window.dispatchEvent(new Event('kaned:signout')); // tools let go of this person's files
      },
    }),
    [user, initialising, offlineSession, openOffline, apply],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
