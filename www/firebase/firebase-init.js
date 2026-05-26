// Firebase Init Module — extracted from firebase-service.js
// Owns: SDK imports, config, initialization, core accessors

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  initializeFirestore,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  onSnapshot,
  serverTimestamp,
  collection,
  collectionGroup,
  query,
  where,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
  getDatabase,
  ref,
  set,
  push,
  update,
  remove,
  onChildAdded,
  onChildChanged,
  runTransaction,
  onValue,
  off,
  onDisconnect,
  query as rtdbQuery,
  orderByChild,
  equalTo,
  serverTimestamp as rtdbTimestamp,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import {
  getAuth,
  signOut,
  onAuthStateChanged,
  updateProfile,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import {
  monitoredGetDoc,
  monitoredGetDocs,
  monitoredOnSnapshot,
} from "./firebase-monitor.js";
import { gameState, recalculateStats } from "../core/gameState.js";
import { showNotification, addEventLog } from "../auth-ui/ui-controller.js";

// Configuration from google-services.json
const firebaseConfig = {
  apiKey: "AIzaSyD_MmVmjrchLqGgl8h1Zr-7od9QHvYPlW4",
  authDomain: "fight-craft-3c3f0.firebaseapp.com",
  projectId: "fight-craft-3c3f0",
  storageBucket: "fight-craft-3c3f0.firebasestorage.app",
  messagingSenderId: "1042637371139",
  appId: "1:1042637371139:android:0c6ff703f819bc80ea9b36",
  databaseURL:
    "https://fight-craft-3c3f0-default-rtdb.europe-west1.firebasedatabase.app/",
};

// Initialize Firebase
let app;
let db;
let auth;
let rtdb;
let storage;
let currentUser = null;
let userRole = "player"; // default: 'player', 'moderator', 'admin'

/**
 * Quick hash/checksum of object to see if it changed
 */
function fastHash(obj) {
  try {
    const str = JSON.stringify(obj);
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return hash;
  } catch (e) {
    return Math.random();
  }
}

export async function initFirebase() {
  console.log("🔥 Firebase: Initializing...");
  const start = Date.now();

  try {
    app = initializeApp(firebaseConfig);
    db = initializeFirestore(app, {
      experimentalForceLongPolling: true,
    });
    auth = getAuth(app);
    rtdb = getDatabase(app);
    storage = getStorage(app);
    console.log("✅ RTDB Initialized:", !!rtdb);
    window.firebaseFirestore = { collectionGroup, query, onSnapshot };

    return new Promise((resolve) => {
      console.log("⏳ Waiting for Firebase Auth State...");
      const timer = setTimeout(() => {
        const duration = ((Date.now() - start) / 1000).toFixed(1);
        console.warn(
          `⚠️ Auth check timed out after ${duration}s. Resolution: Force Login UI.`,
        );
        window.location.href = "../auth-ui/login.html";
        resolve(false);
      }, 15000); // Increased to 15s for slow first-launch networks

      const unsubscribe = onAuthStateChanged(auth, async (user) => {
        clearTimeout(timer);
        const duration = ((Date.now() - start) / 1000).toFixed(1);

        if (user) {
          currentUser = user;
          // Expose email globally to avoid circular imports in UI
          window.currentUserEmail = user.email;
          console.log(
            `✅ Firebase: Auth detected in ${duration}s for ${user.email}`,
          );

          try {
            // 3. Get User Profile & Role (Optimized: Check LocalStorage first)
            const cachedProfileRaw = localStorage.getItem(
              `user_profile_${user.uid}`,
            );
            let cachedProfile = null;
            const CACHE_DURATION = 1000 * 60 * 60; // 1 Hour

            if (cachedProfileRaw) {
              try {
                const parsed = JSON.parse(cachedProfileRaw);
                if (Date.now() - parsed.timestamp < CACHE_DURATION) {
                  cachedProfile = parsed.data;
                  console.log("👤 Loaded User Profile from Cache (0 Reads)");
                }
              } catch (err) {
                console.warn("Invalid profile cache ignored");
              }
            }

            if (cachedProfile) {
              userRole = cachedProfile.role || "player";
              if (userRole === "admin")
                showNotification("👑 Cache: Welcome, Admin!", "success");
            } else {
              // Fetch from Firestore
              console.log("⏳ Fetching User Profile...");
              // trackUsage passed to monitoredGetDoc
              const userRef = doc(db, "users", user.uid);
              const userDoc = await monitoredGetDoc(
                userRef,
                `users/${user.uid} (initFirebase Profile)`,
              );

              if (userDoc.exists()) {
                const data = userDoc.data();
                userRole = data.role || "player";
                if (userRole === "admin")
                  showNotification("👑 Welcome back, Admin!", "success");

                // Update Cache
                const cacheObj = { data: data, timestamp: Date.now() };
                localStorage.setItem(
                  `user_profile_${user.uid}`,
                  JSON.stringify(cacheObj),
                );

                // Check for missing basic info (updates)
                const updates = {};
                if (
                  (!data.displayName || data.displayName === "No Name") &&
                  user.displayName
                )
                  updates.displayName = user.displayName;
                if (!data.email && user.email) updates.email = user.email;

                if (Object.keys(updates).length > 0) {
                  // Fire and forget update
                  updateDoc(userRef, updates).catch((e) =>
                    console.warn("Update profile failed:", e),
                  );
                }
              } else {
                console.log("🆕 Creating new user profile...");
                userRole = "player";
                await setDoc(doc(db, "users", user.uid), {
                  email: user.email,
                  displayName: user.displayName || "No Name",
                  role: "player",
                  createdAt: serverTimestamp(),
                  lastLogin: serverTimestamp(),
                });
              }
            }

            // Update login timestamp (Fire and forget)
            setDoc(
              doc(db, "users", user.uid),
              { lastLogin: serverTimestamp() },
              { merge: true },
            ).catch(() => {});
          } catch (e) {
            console.error("Role sync error:", e);
            userRole = "player";
          }

          resolve(true);
        } else {
          console.log(
            `ℹ️ Firebase: No user detected in ${duration}s. Redirecting...`,
          );
          window.location.href = "../auth-ui/login.html";
          resolve(false);
        }
      });
    });
  } catch (error) {
    console.error("Firebase init massive error:", error);
    showNotification("❌ Firebase Error", "error");
    return false;
  }
}

// ==================== ACCESSORS ====================

export function getDB() {
  return db;
}

export function getStorageInstance() {
  return storage;
}

export function getCurrentUser() {
  return currentUser;
}

// Aliases for external scripts (cleanup-logic.js etc.)
export function getDb() {
  return db;
}

export function getAuthObj() {
  return auth;
}

// ==================== SETTERS ====================
// currentUser and userRole are mutated from auth-service and other modules

export function setCurrentUser(user) {
  currentUser = user;
}

export function setUserRole(role) {
  userRole = role;
}

// ==================== RE-EXPORTS ====================

// Firestore SDK
export {
  initializeFirestore,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  onSnapshot,
  serverTimestamp,
  collection,
  collectionGroup,
  query,
  where,
  writeBatch,
};

// RTDB SDK
export {
  getDatabase,
  ref,
  set,
  push,
  update,
  remove,
  onChildAdded,
  onChildChanged,
  runTransaction,
  onValue,
  off,
  onDisconnect,
  rtdbQuery,
  orderByChild,
  equalTo,
  rtdbTimestamp,
};

// Auth SDK
export { getAuth, signOut, onAuthStateChanged, updateProfile };

// Storage SDK
export { getStorage };

// Monitored wrappers
export { monitoredGetDoc, monitoredGetDocs, monitoredOnSnapshot };

// Core state (re-exported for convenience — consumers that need gameState
// can also import directly from gameState.js)
export { gameState, recalculateStats };

// Internal helpers re-exported for other firebase/ modules
export { fastHash, firebaseConfig };

// Mutable module-level variables — exported as getters above,
// but also available directly for firebase-service.js internal migration
export { app, db, auth, rtdb, storage, currentUser, userRole };
