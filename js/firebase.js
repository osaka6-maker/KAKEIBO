import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import {
  initializeFirestore,
  persistentLocalCache,
  doc,
  collection,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { FIREBASE_CONFIG, ALLOWED_UID } from './config.js';

const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache()
});

export const loginWithGoogle = async () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
};

export const logoutUser = async () => signOut(auth);

export const getIdToken = async () => {
  if (!auth.currentUser) throw new Error('未ログインです');
  return auth.currentUser.getIdToken();
};

export const isAllowedUser = (user) => Boolean(user && user.uid === ALLOWED_UID);

export const subscribeUserData = (uid, callbacks) => {
  const unsubscribers = [];

  // 1. Existing v1 main user document (users/{uid})
  unsubscribers.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => callbacks.onMainDoc(snap),
      (err) => callbacks.onError('main', err)
    )
  );

  // 2. GAS Gmail VISA auto-imported expenses (users/{uid}/autoExpenses)
  unsubscribers.push(
    onSnapshot(
      collection(db, 'users', uid, 'autoExpenses'),
      (snap) => {
        const items = [];
        snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
        callbacks.onAutoExpenses(items);
      },
      (err) => callbacks.onError('autoExpenses', err)
    )
  );

  // 3. GAS Google Calendar synced upcoming events (users/{uid}/calendarEvents)
  unsubscribers.push(
    onSnapshot(
      collection(db, 'users', uid, 'calendarEvents'),
      (snap) => {
        const items = [];
        snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
        callbacks.onCalendarEvents(items);
      },
      (err) => callbacks.onError('calendarEvents', err)
    )
  );

  // 4. AI "我慢できた！" resistance logs (users/{uid}/savedResistances)
  unsubscribers.push(
    onSnapshot(
      collection(db, 'users', uid, 'savedResistances'),
      (snap) => {
        const items = [];
        snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
        callbacks.onSavedResistances(items);
      },
      (err) => callbacks.onError('savedResistances', err)
    )
  );

  return () => unsubscribers.forEach((fn) => fn());
};

export const saveMainDoc = async (uid, data) => {
  return setDoc(doc(db, 'users', uid), data);
};

export const updateAutoExpenseDoc = async (uid, docId, fields) => {
  return setDoc(doc(db, 'users', uid, 'autoExpenses', String(docId)), fields, { merge: true });
};

export const updateCalendarEventDoc = async (uid, eventId, fields) => {
  return setDoc(doc(db, 'users', uid, 'calendarEvents', String(eventId)), fields, { merge: true });
};

export const addResistanceDoc = async (uid, entry) => {
  return setDoc(doc(db, 'users', uid, 'savedResistances', String(entry.id)), entry);
};

export const deleteResistanceDoc = async (uid, id) => {
  return deleteDoc(doc(db, 'users', uid, 'savedResistances', String(id)));
};

export const saveWidgetSummaryDoc = async (uid, summaryPayload) => {
  return setDoc(doc(db, 'users', uid, 'widgetSummary', 'current'), summaryPayload, { merge: true });
};

export const saveWidgetFeedDoc = async (uid, feedToken, feedPayload) => {
  if (!feedToken || String(feedToken).length < 24) return;
  return setDoc(doc(db, 'users', uid, 'widgetFeed', String(feedToken)), feedPayload);
};

export const deleteWidgetFeedDoc = async (uid, feedToken) => {
  if (!feedToken) return;
  return deleteDoc(doc(db, 'users', uid, 'widgetFeed', String(feedToken)));
};

export const getWidgetFeedUrl = (uid, feedToken) => {
  if (!uid || !feedToken) return '';
  return `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/%28default%29/documents/users/${uid}/widgetFeed/${feedToken}`;
};

export { onAuthStateChanged, updateDoc };
