// mobile-app/components/providers/AuthProvider.tsx
// Auth Provider 

import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { signInWithEmail, signOutUser } from "@/services";
import { useNotification } from "./NotificationProvider";
import { onAuthStateChanged, sendEmailVerification, User } from "firebase/auth";
import { auth } from "@/config/firebaseConfig";
import { router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { syncProfiles } from "../../services/sync/syncProfilesServices";



export type SessionType = "restoring" | "unauthenticated" | "guest" | "authenticated";

const SESSION_STORAGE_KEY = "foodremedy.session.type";

type AuthContextType = {
  user: User | null;
  loading: boolean;
  emailVerified: boolean;
  sessionType: SessionType;
  pendingRoute: string | null;

  handleSignIn: (email: string, password: string) => Promise<string>;
  handleSignOut: () => Promise<void>;
  resendEmailVerification: () => void;
  enterGuestMode: () => Promise<void>;
  setPendingRoute: (route: string) => void;
  clearPendingRoute: () => void;
  completeAuthentication: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const { addNotification } = useNotification();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [emailVerified, setEmailVerified] = useState(false);
  const [sessionType, setSessionType] = useState<SessionType>("restoring");
  const [pendingRoute, setPendingRouteState] = useState<string | null>(null);
  const signInInFlightRef = useRef(false);
  const authStateSequenceRef = useRef(0);


  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const sequence = ++authStateSequenceRef.current;
      void (async () => {
        const authenticatedUser = user && !user.isAnonymous ? user : null;
        let persistedSession: string | null = null;
        try {
          if (authenticatedUser) {
            await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
          } else {
            persistedSession = await AsyncStorage.getItem(
              SESSION_STORAGE_KEY
            );
          }
          if (sequence !== authStateSequenceRef.current) return;
          setUser(authenticatedUser);
          setEmailVerified(authenticatedUser?.emailVerified ?? false);
          setSessionType(
            authenticatedUser
              ? "authenticated"
              : persistedSession === "guest"
                ? "guest"
                : "unauthenticated"
          );
        } catch (error) {
          if (sequence !== authStateSequenceRef.current) return;
          console.error("Failed to restore session state:", error);
          setUser(authenticatedUser);
          setEmailVerified(authenticatedUser?.emailVerified ?? false);
          setSessionType(
            authenticatedUser ? "authenticated" : "unauthenticated"
          );
          addNotification("Unable to restore your saved session.", "e");
        } finally {
          if (sequence === authStateSequenceRef.current) setLoading(false);
        }
      })();
    });

    return () => unsubscribe();
  }, [addNotification]);

  useEffect(() => {
  if (sessionType === "authenticated" && user?.uid) {
    syncProfiles(user.uid);
  }
}, [sessionType, user]);

  const enterGuestMode = useCallback(async () => {
    await AsyncStorage.setItem(SESSION_STORAGE_KEY, "guest");
    setPendingRouteState(null);
    setSessionType("guest");
  }, []);

  const setPendingRoute = useCallback((route: string) => {
    setPendingRouteState(route);
  }, []);

  const clearPendingRoute = useCallback(() => {
    setPendingRouteState(null);
  }, []);

  const completeAuthentication = useCallback(async () => {
    await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
    setSessionType("authenticated");
    const destination = pendingRoute;
    setPendingRouteState(null);
    router.replace((destination || "/(app)/(tabs)") as never);
  }, [pendingRoute]);

  /**
   * Resend Email Verification
   */
  const resendEmailVerification = async () => {
    if (!user) { addNotification("User Account Not Authenticated", "s"); return };

    try {
      await sendEmailVerification(user);
      addNotification(`Verification Email Sent. For email ${user.email}`, "s");
    } catch (error) {
      addNotification("Error sending verification", "e");
      console.error('Error sending verification email:', error);
    }
  };


  /**
   * Handle Sign In
   * @param email 
   * @param password 
   * @returns 
   */
  const handleSignIn = async (email: string, password: string): Promise<string> => {
    if (signInInFlightRef.current) {
      return "Sign-in is already in progress. Please wait.";
    }

    const validEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(validEmail)) {
      return "Enter a valid email address.";
    }
    if (!password.trim()) {
      return "Enter your password.";
    }

    signInInFlightRef.current = true;
    try {
      const status = await signInWithEmail(validEmail, password);
      if (!status.success) {
        return status.message ?? "Unable to sign in. Please try again.";
      }

      await completeAuthentication();
      return "";
    } catch (error: any) {
      console.error("Error signing in:", error);
      return "Unable to sign in. Please try again.";
    } finally {
      signInInFlightRef.current = false;
    }
  };

  /**
   * Sign Out
   */
  const handleSignOut = async () => {
    try {
      await signOutUser();
      await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
      setPendingRouteState(null);
      setSessionType("unauthenticated");
      router.replace("/login");
    } catch (error) {
      addNotification("Error Signout Out", "e");
      console.error("Error Signing Out: ", error)
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user, loading, emailVerified, sessionType, pendingRoute,
        handleSignIn, handleSignOut, resendEmailVerification,
        enterGuestMode, setPendingRoute, clearPendingRoute, completeAuthentication,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};


export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
};
