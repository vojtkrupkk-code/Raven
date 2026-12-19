import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

export const SCOPES = [GMAIL_READONLY_SCOPE];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Keep the user signed into their Raven Google account persistently across restarts
setPersistence(auth, browserLocalPersistence).catch(() => {});

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

// In-memory only access token cache (never stored in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export interface GoogleAuthSnapshot {
  isChecking: boolean;
  user: User | null;
  hasGmailToken: boolean;
}

export function subscribeGoogleAuth(
  onUpdate: (snapshot: GoogleAuthSnapshot) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      onUpdate({ isChecking: false, user: null, hasGmailToken: false });
      return;
    }

    if (isSigningIn && !cachedAccessToken) {
      return;
    }

    onUpdate({
      isChecking: false,
      user,
      hasGmailToken: Boolean(cachedAccessToken),
    });
  });
}

export async function signInWithGoogleForRaven(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedAccessToken = credential.accessToken;
    }
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedGmailToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedGmailToken(): void {
  cachedAccessToken = null;
}

export async function signOutFromRaven(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}
