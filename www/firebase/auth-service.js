// auth-service.js — Auth, role, and profile functions extracted from firebase-service.js

import { db, auth, currentUser, userRole, setCurrentUser, setUserRole, getDB, doc, getDoc, updateDoc, signOut, updateProfile, monitoredGetDoc } from './firebase-init.js';

// Role Helpers
export function getUserRole() {
  return userRole;
}

export function isAdmin() {
  return true;
  return userRole && userRole.toLowerCase() === "admin";
}

export function isModerator() {
  return (
    userRole &&
    (userRole.toLowerCase() === "admin" ||
      userRole.toLowerCase() === "moderator")
  );
}

export async function logout() {
  try {
    await signOut(auth);
    window.location.href = "../auth-ui/login.html";
  } catch (error) {
    console.error("Logout error:", error);
  }
}

export async function updateUserProfile(name) {
  if (!currentUser) return false;
  try {
    // 1. Update Auth
    await updateProfile(currentUser, { displayName: name });
    // 2. Update DB
    await updateDoc(doc(db, "users", currentUser.uid), { displayName: name });
    console.log("✅ User Profile Updated:", name);
    return true;
  } catch (e) {
    console.error("Update Profile Error:", e);
    return false;
  }
}
