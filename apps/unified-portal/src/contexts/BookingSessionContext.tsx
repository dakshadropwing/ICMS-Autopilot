'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AutocorrectionOut,
  bookingAssistantApi,
  BookingCategoryItem,
  BookingConfirmResponse,
  BookingCountryItem,
  BookingMessageTurnOut,
  BookingSessionConfirmIn,
  BookingSessionPatchIn,
  CustomerBookingSessionOut,
  RejectedFieldOut,
} from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';

const BOOKING_SESSION_KEY = 'uniex_booking_session_id_v1';
const BOOKING_IDENTITY_KEY = 'uniex_booking_identity_v1';

function identityKey(userId: number | string | undefined | null): string {
  return userId != null ? String(userId) : 'anon';
}

interface BookingSessionContextValue {
  session: CustomerBookingSessionOut | null;
  countries: BookingCountryItem[];
  categories: BookingCategoryItem[];
  loading: boolean;
  syncing: boolean;
  lastUpdatedFrom: 'ai' | 'form' | 'init' | null;
  syncError: string | null;
  lastAutocorrections: AutocorrectionOut[];
  rejectedFields: RejectedFieldOut[];
  ensureSession: () => Promise<CustomerBookingSessionOut | null>;
  refreshSession: () => Promise<CustomerBookingSessionOut | null>;
  startNewSession: () => Promise<CustomerBookingSessionOut | null>;
  patchFromForm: (patch: BookingSessionPatchIn) => Promise<CustomerBookingSessionOut | null>;
  sendBookingMessage: (
    message: string,
    conversationSessionId?: string | null,
    idempotencyKey?: string | null,
  ) => Promise<BookingMessageTurnOut>;
  confirmAndCheckout: (
    payload?: BookingSessionConfirmIn,
    idempotencyKey?: string,
  ) => Promise<BookingConfirmResponse>;
}

const BookingSessionContext = createContext<BookingSessionContextValue | undefined>(undefined);

export function BookingSessionProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { flags, loading: flagsLoading, hasFeature } = useFeatureFlags();
  const conciergeEnabled = !('ai_customer_concierge' in flags) || flags.ai_customer_concierge === true;
  const aiEnabled = !flagsLoading && hasFeature('ai_agent') && conciergeEnabled;
  const [session, setSession] = useState<CustomerBookingSessionOut | null>(null);
  const [countries, setCountries] = useState<BookingCountryItem[]>([]);
  const [categories, setCategories] = useState<BookingCategoryItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [lastUpdatedFrom, setLastUpdatedFrom] = useState<'ai' | 'form' | 'init' | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastAutocorrections, setLastAutocorrections] = useState<AutocorrectionOut[]>([]);
  const [rejectedFields, setRejectedFields] = useState<RejectedFieldOut[]>([]);
  const sessionRef = useRef<CustomerBookingSessionOut | null>(null);
  const initPromiseRef = useRef<Promise<CustomerBookingSessionOut | null> | null>(null);

  const setSessionSync = useCallback(
    (next: CustomerBookingSessionOut | null, source: 'ai' | 'form' | 'init') => {
      sessionRef.current = next;
      setSession(next);
      setLastUpdatedFrom(source);
      if (typeof window !== 'undefined' && next?.session_id) {
        sessionStorage.setItem(BOOKING_SESSION_KEY, next.session_id);
      }
    },
    [],
  );

  // Load authoritative countries & categories once when ai_agent is enabled
  useEffect(() => {
    if (!aiEnabled) return;
    bookingAssistantApi
      .getCountries()
      .then((res) => {
        if (Array.isArray(res?.countries) && res.countries.length > 0) {
          setCountries(res.countries);
        }
      })
      .catch(() => {});
    bookingAssistantApi
      .getCategories()
      .then((res) => {
        if (Array.isArray(res?.categories) && res.categories.length > 0) {
          setCategories(res.categories);
        }
      })
      .catch(() => {
        // Silent fallback handled cleanly by consumer UI
      });
  }, [aiEnabled]);

  const ensureSession = useCallback(async (): Promise<CustomerBookingSessionOut | null> => {
    if (sessionRef.current) return sessionRef.current;
    if (initPromiseRef.current) return initPromiseRef.current;

    const p = (async () => {
      setLoading(true);
      setSyncError(null);
      try {
        const storedId =
          typeof window !== 'undefined' ? sessionStorage.getItem(BOOKING_SESSION_KEY) : null;
        const created = await bookingAssistantApi.createOrResumeSession({
          session_id: storedId,
        });
        setSessionSync(created, 'init');
        return created;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to initialize booking session.';
        setSyncError(msg);
        return null;
      } finally {
        setLoading(false);
        initPromiseRef.current = null;
      }
    })();

    initPromiseRef.current = p;
    return p;
  }, [setSessionSync]);

  // Synchronize / promote session cleanly when auth identity settles or changes
  useEffect(() => {
    if (authLoading || !aiEnabled) {
      if (!flagsLoading && !aiEnabled) setLoading(false);
      return;
    }

    const curId = identityKey(user?.id);
    const prevId =
      typeof window !== 'undefined' ? sessionStorage.getItem(BOOKING_IDENTITY_KEY) : null;
    const hasStored =
      typeof window !== 'undefined' ? sessionStorage.getItem(BOOKING_SESSION_KEY) !== null : false;

    const realUserSwitch =
      (prevId !== null && prevId !== curId && !(prevId === 'anon' && curId !== 'anon')) ||
      (prevId === null && curId !== 'anon' && hasStored);

    if (realUserSwitch && typeof window !== 'undefined') {
      sessionStorage.removeItem(BOOKING_SESSION_KEY);
      sessionRef.current = null;
      setSession(null);
    }

    if (typeof window !== 'undefined') {
      sessionStorage.setItem(BOOKING_IDENTITY_KEY, curId);
    }

    // Resume or promote anonymous draft cleanly upon auth resolution
    (async () => {
      const storedId =
        typeof window !== 'undefined' ? sessionStorage.getItem(BOOKING_SESSION_KEY) : null;
      setLoading(true);
      try {
        const res = await bookingAssistantApi.createOrResumeSession({ session_id: storedId });
        setSessionSync(res, 'init');
      } catch {
        // Ignore silent resume error until user interacts
      } finally {
        setLoading(false);
      }
    })();
  }, [authLoading, flagsLoading, aiEnabled, user?.id, setSessionSync]);

  const refreshSession = useCallback(async (): Promise<CustomerBookingSessionOut | null> => {
    const sid =
      sessionRef.current?.session_id ||
      (typeof window !== 'undefined' ? sessionStorage.getItem(BOOKING_SESSION_KEY) : null);
    if (!sid) return ensureSession();
    try {
      const fresh = await bookingAssistantApi.getSession(sid);
      setSessionSync(fresh, 'ai');
      return fresh;
    } catch {
      return sessionRef.current;
    }
  }, [ensureSession, setSessionSync]);

  const startNewSession = useCallback(async (): Promise<CustomerBookingSessionOut | null> => {
    setLoading(true);
    setSyncError(null);
    try {
      const created = await bookingAssistantApi.createOrResumeSession({ force_new: true });
      setLastAutocorrections([]);
      setRejectedFields([]);
      setSessionSync(created, 'init');
      return created;
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Unable to start a new booking.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [setSessionSync]);

  const patchFromForm = useCallback(
    async (patch: BookingSessionPatchIn): Promise<CustomerBookingSessionOut | null> => {
      const active = await ensureSession();
      if (!active) return null;
      if (active.shipment_id) return active;

      setSyncing(true);
      setSyncError(null);
      try {
        const updated = await bookingAssistantApi.patchSession(active.session_id, {
          expected_version: active.version,
          ...patch,
        });
        setSessionSync(updated, 'form');
        return updated;
      } catch (err: any) {
        // Handle 409 optimistic version conflict cleanly by reloading & retrying once
        if (err?.status === 409 || String(err?.message || '').includes('concurrently')) {
          try {
            const latest = await bookingAssistantApi.getSession(active.session_id);
            setSessionSync(latest, 'ai');
            if (!latest.shipment_id) {
              const retried = await bookingAssistantApi.patchSession(latest.session_id, {
                expected_version: latest.version,
                ...patch,
              });
              setSessionSync(retried, 'form');
              return retried;
            }
            return latest;
          } catch {
            // Fall through
          }
        }
        setSyncError(err instanceof Error ? err.message : 'Failed to sync form changes.');
        return sessionRef.current;
      } finally {
        setSyncing(false);
      }
    },
    [ensureSession, setSessionSync],
  );

  const sendBookingMessage = useCallback(
    async (
      message: string,
      conversationSessionId?: string | null,
      idempotencyKey?: string | null,
    ): Promise<BookingMessageTurnOut> => {
      const active = await ensureSession();
      if (!active) {
        throw new Error('Booking assistant session unavailable right now.');
      }
      setSyncing(true);
      setSyncError(null);
      try {
        const turn = await bookingAssistantApi.sendMessage(active.session_id, {
          message,
          conversation_session_id: conversationSessionId || undefined,
          idempotency_key: idempotencyKey || undefined,
        });
        if (turn?.session) {
          setSessionSync(turn.session, 'ai');
        }
        setLastAutocorrections(Array.isArray(turn?.autocorrections) ? turn.autocorrections : []);
        setRejectedFields(Array.isArray(turn?.rejected_fields) ? turn.rejected_fields : []);
        return turn;
      } finally {
        setSyncing(false);
      }
    },
    [ensureSession, setSessionSync],
  );

  const confirmAndCheckout = useCallback(
    async (
      payload: BookingSessionConfirmIn = { confirm: true },
      idempotencyKey?: string,
    ): Promise<BookingConfirmResponse> => {
      const active = await ensureSession();
      if (!active) {
        throw new Error('No active booking session to confirm.');
      }
      setSyncing(true);
      setSyncError(null);
      try {
        const res = await bookingAssistantApi.confirmSession(
          active.session_id,
          { confirm: true, ...payload },
          idempotencyKey,
        );
        if (res?.session) {
          setSessionSync(res.session, 'form');
        }
        return res;
      } finally {
        setSyncing(false);
      }
    },
    [ensureSession, setSessionSync],
  );

  return (
    <BookingSessionContext.Provider
      value={{
        session,
        countries,
        categories,
        loading,
        syncing,
        lastUpdatedFrom,
        syncError,
        lastAutocorrections,
        rejectedFields,
        ensureSession,
        refreshSession,
        startNewSession,
        patchFromForm,
        sendBookingMessage,
        confirmAndCheckout,
      }}
    >
      {children}
    </BookingSessionContext.Provider>
  );
}

export function useBookingSession() {
  const ctx = useContext(BookingSessionContext);
  if (!ctx) {
    throw new Error('useBookingSession must be used within a BookingSessionProvider');
  }
  return ctx;
}

export function useOptionalBookingSession() {
  return useContext(BookingSessionContext);
}
