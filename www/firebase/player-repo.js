// Player Repository Module — extracted from firebase-service.js
// Owns: player/character CRUD, leaderboard, database cleanup

import { db, auth, currentUser, doc, setDoc, getDoc, getDocs, deleteDoc, updateDoc, collection, collectionGroup, query, where, writeBatch, serverTimestamp, monitoredGetDoc, monitoredGetDocs, fastHash } from './firebase-init.js';
import { gameState, recalculateStats } from '../core/gameState.js';
import { showNotification, addEventLog } from '../auth-ui/ui-controller.js';
import { isAdmin } from './auth-service.js';
import { trackUsage, getUsageStatsFC } from './rtdb-service.js';
import { bus } from '../core/event-bus.js';


// Dirty Tracking Cache
let lastSavedHash = null;

// ==================== PLAYER SAVE / LOAD ====================

export async function savePlayerToCloud(playerData) {
  if (!currentUser || !db) return;

  try {
    const userRef = doc(db, "users", currentUser.uid);

    // Prepare data for cloud (remove non-serializable stuff if any)
    const usageStats = getUsageStatsFC();
    const dataToSave = {
      ...playerData,
      lastSave: serverTimestamp(),
      updatedAt: new Date().toISOString(),
      dbUsage: (() => {
        // Aggregate Stats
        const localReads = parseInt(
          localStorage.getItem("total_firestore_reads") || "0",
          10,
        );
        const totalReads = Math.max(usageStats.reads, localReads);

        // Aggregate Logs
        let allLogs = [...usageStats.logs];
        try {
          const localLogs = JSON.parse(
            localStorage.getItem("firestore_detailed_logs") || "[]",
          );
          allLogs = allLogs.concat(localLogs);
        } catch (e) {}

        // Sort and Limit logs to last 50 to save bandwidth
        allLogs.sort((a, b) => b.timestamp - a.timestamp);
        if (allLogs.length > 50) allLogs = allLogs.slice(0, 50);

        return {
          reads: totalReads,
          writes: usageStats.writes || 0,
          logs: allLogs,
        };
      })(),
    };

    // We use setDoc with merge to update or create
    trackUsage(
      "write",
      "[sync] [збереження даних профілю]",
      1,
      `users/${currentUser.uid} (savePlayerToCloud)`,
      playerData,
    );
    await setDoc(userRef, dataToSave, { merge: true });
    console.log("Cloud save complete");
  } catch (error) {
    console.error("Cloud save error:", error);
    addEventLog("Save failed: " + error.message, "error");
  }
}

export async function loadPlayerFromCloud() {
  if (!currentUser || !db) {
    console.warn("Cannot load: No user or DB");
    return null;
  }

  try {
    // OPTIMIZATION: Check cache first (same cache as initFirebase)
    const cachedRaw = localStorage.getItem(`user_profile_${currentUser.uid}`);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw);
        // 5 minute freshness check for this specific call (stricter than init)
        if (Date.now() - parsed.timestamp < 1000 * 60 * 5) {
          console.log("Cloud data found (in Cache):", parsed.data);
          return parsed.data;
        }
      } catch (e) {}
    }

    const userRef = doc(db, "users", currentUser.uid);
    // trackUsage handled by monitoredGetDoc
    const docSnap = await monitoredGetDoc(
      userRef,
      `users/${currentUser.uid} (loadPlayerFromCloud)`,
    );

    if (docSnap.exists()) {
      console.log("Cloud data found:", docSnap.data());

      // Update cache while we are here
      localStorage.setItem(
        `user_profile_${currentUser.uid}`,
        JSON.stringify({
          data: docSnap.data(),
          timestamp: Date.now(),
        }),
      );

      return docSnap.data();
    } else {
      console.log("No cloud data found (new player)");
      return null;
    }
  } catch (error) {
    console.error("Cloud load error:", error);
    return null;
  }
}

/**
 * Load any player's data by ID (for character switching in debug mode)
 * @param {string} characterId - Character ID
 * @param {string} ownerUID - Owner user ID (if loading from characters subcollection)
 */
export async function loadPlayerDataById(characterId, ownerUID = null) {
  if (!db) {
    console.error("Cannot load player: DB not initialized");
    return null;
  }

  try {
    const { doc, getDoc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    let docRef;

    if (ownerUID) {
      // Load from characters subcollection
      docRef = doc(db, "users", ownerUID, "characters", characterId);
    } else {
      // Fallback: try loading as old structure (standalone user)
      docRef = doc(db, "users", characterId);
    }

    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      const data = docSnap.data();
      console.log(
        `✅ Loaded character data: ${characterId.substring(0, 12)}... (owner: ${ownerUID?.substring(0, 12) || "self"})`,
      );
      return data;
    } else {
      console.warn(
        `No data found for character: ${characterId} (owner: ${ownerUID || "N/A"})`,
      );
      return null;
    }
  } catch (error) {
    console.error("Error loading player data:", error);
    return null;
  }
}

// ==================== LEADERBOARD ====================

export async function fetchLeaderboard(type = "street") {
  if (!db) return [];

  try {
    const { collectionGroup, getDocs, query, orderBy, limit } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    // Note: Real production apps need composite indexes for these sorts.
    // For prototype, we fetch all characters and sort in memory to avoid index errors.
    const q = query(collectionGroup(db, "characters"));
    const snapshot = await getDocs(q);

    const players = [];
    const currentUserId = currentUser?.uid;

    snapshot.forEach((doc) => {
      const data = doc.data();
      const p = data.player || {};
      const pvp = p.pvp || { wins: 0, losses: 0 };

      // Filter ghosts/tests if needed
      // if (data.isTestPlayer && ...)

      players.push({
        id: doc.id,
        name: p.name || "Unknown",
        avatar: p.avatar || "👤",
        level: p.level || 1,
        wins: pvp.wins || 0,
        losses: pvp.losses || 0,
        pvp: pvp,
        userId: doc.ref.parent.parent?.id,
      });
    });

    console.log(`🏆 Leaderboard: Fetched ${players.length} records`);
    return players;
  } catch (error) {
    console.error("Leaderboard error:", error);
    return [];
  }
}

// ==================== CHARACTER MANAGEMENT ====================

/**
 * Get all characters for a user
 */
export async function getAllCharacters(userId) {
  if (!db) return [];

  try {
    const { collection, getDocs, query } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    const charactersRef = collection(db, "users", userId, "characters");
    const snapshot = await getDocs(charactersRef);

    const characters = [];
    snapshot.forEach((doc) => {
      characters.push({
        id: doc.id,
        data: doc.data(),
      });
    });

    console.log(
      `📋 Found ${characters.length} characters for user ${userId.substring(0, 12)}...`,
    );
    return characters;
  } catch (error) {
    console.error("Error loading characters:", error);
    return [];
  }
}

/**
 * Get specific character
 */
export async function getCharacter(userId, characterId) {
  if (!db) return null;
  if (!userId) {
    console.error("❌ getCharacter: userId is missing!");
    return null;
  }
  if (!characterId) {
    console.error("❌ getCharacter: characterId is missing!");
    return null;
  }

  try {
    const { doc, getDoc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    // Debug Log
    const currentAuthId = auth.currentUser ? auth.currentUser.uid : "null";
    console.log(
      `🔍 getCharacter: Requesting users/${userId}/characters/${characterId}`,
    );
    console.log(
      `   👉 Auth Context: CurrentUID=${currentAuthId} vs ParamUserID=${userId}`,
    );

    if (currentAuthId !== userId) {
      console.warn(
        "⚠️ getCharacter: ID Mismatch! This may cause Permission Denied.",
      );
    }

    const charRef = doc(db, "users", userId, "characters", characterId);
    const docSnap = await getDoc(charRef);

    if (docSnap.exists()) {
      console.log(`✅ Loaded character: ${characterId}`);
      return docSnap.data();
    } else {
      console.warn(
        `❌ Character not found: ${characterId} (Path: users/${userId}/characters/${characterId})`,
      );
      return null;
    }
  } catch (error) {
    console.error(`❌ Error loading character (${characterId}):`, error);
    // If permission denied, it acts like not found for own user vs others
    return null;
  }
}

/**
 * Create new character
 */
export async function createCharacter(userId, name, avatar = "🧙") {
  if (!db) throw new Error("Database not initialized");

  try {
    const { collection, doc, setDoc, getDoc, serverTimestamp } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    // Get user data from Firestore (more reliable than auth.currentUser immediately after registration)
    const userDocRef = doc(db, "users", userId);
    const userDoc = await getDoc(userDocRef);
    const userData = userDoc.exists() ? userDoc.data() : {};

    const userName =
      userData.displayName || auth.currentUser?.displayName || "Player";
    const userEmail =
      userData.email || auth.currentUser?.email || "unknown@email.com";

    const charactersRef = collection(db, "users", userId, "characters");
    const newCharRef = doc(charactersRef);

    const characterData = {
      player: {
        name: name,
        userName: userName,
        userEmail: userEmail,
        avatar: avatar,
        level: 1,
        xp: "0",
        xpToNext: "500",
        hp: 100,
        maxHp: 100,
        gold: 100,
        strength: 5,
        agility: 5,
        intuition: 5,
        vitality: 5,
        intellect: 5,
        wisdom: 5,
        statPoints: 5,
        regenRate: 0,
        lastDamageTime: 0,
        interactionRadius: 25,
      },
      equipment: {
        helmet: null,
        armor: null,
        shield: null,
        sword: null,
        boots: null,
        gloves: null,
        belt: null,
      },
      inventory: [],
      position: {
        lat: 52.484512,
        lng: 13.449876,
      },
      quests: {
        monstersKilled: 0,
        itemsCollected: 0,
        uniquesKilled: 0,
        distanceTraveled: 0,
      },
      settings: {
        sound: true,
        notifications: true,
        fog: true,
        vibration: true,
      },
      debug: {
        enabled: false,
        moveSpeed: 1,
      },
      inactiveMonsters: {},
      createdAt: serverTimestamp(),
      lastSave: serverTimestamp(),
    };

    await setDoc(newCharRef, characterData);

    console.log(`✅ Character created: ${name} [${newCharRef.id}]`);
    showNotification(`Character "${name}" created!`, "success");

    return {
      characterId: newCharRef.id,
      characterData: characterData,
    };
  } catch (error) {
    console.error("Error creating character:", error);
    showNotification("Failed to create character", "error");
    throw error;
  }
}

/**
 * Save character data
 */
export async function saveCharacter(userId, characterId, characterData) {
  if (!db) return;

  try {
    const { doc, setDoc, serverTimestamp } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    const charRef = doc(db, "users", userId, "characters", characterId);

    // CRITICAL: Clean the data to avoid Firestore errors
    // Remove non-serializable fields and convert BigInt to strings
    const p = characterData.player || {};

    const cleanData = {
      player: {
        ...p,
        xp: p.xp ? String(p.xp) : "0",
        xpToNext: p.xpToNext ? String(p.xpToNext) : "500",
      },
      position: characterData.position || p.position,
      equipment: characterData.equipment,
      inventory: characterData.inventory,
      storage: characterData.storage || [],
      storageGold: characterData.storageGold || 0,
      quests: characterData.quests,
      settings: characterData.settings,
      isTestPlayer: characterData.isTestPlayer || false,
      lastIncomeUpdate: characterData.lastIncomeUpdate || null,
    };

    // DIRTY TRACKING: Only save if data actually changed
    const currentHash = fastHash(cleanData);
    if (currentHash === lastSavedHash) {
      // console.log(`⏭️ Save skipped: No changes detected for ${characterId}`);
      return;
    }

    const dataToSave = {
      ...cleanData,
      lastSave: serverTimestamp(),
      updatedAt: new Date().toISOString(),
    };

    trackUsage(
      "write",
      "[sync] [збереження персонажа]",
      1,
      `users/${userId}/characters/${characterId} (saveCharacter)`,
      cleanData,
    );
    await setDoc(charRef, dataToSave, { merge: true });
    lastSavedHash = currentHash;
    console.log(`💾 Character saved: ${characterId}`);
  } catch (error) {
    console.error("Error saving character:", error);
    if (window.addEventLog) {
      window.addEventLog("Save failed: " + error.message, "error");
    }
  }
}

/**
 * Delete character
 */
export async function deleteCharacter(userId, characterId) {
  if (!db) throw new Error("Database not initialized");

  try {
    const { doc, deleteDoc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    const charRef = doc(db, "users", userId, "characters", characterId);
    await deleteDoc(charRef);

    console.log(`🗑️ Character deleted: ${characterId}`);
    showNotification("Character deleted", "success");

    return true;
  } catch (error) {
    console.error("Error deleting character:", error);
    showNotification("Failed to delete character", "error");
    throw error;
  }
}

// ==================== DATABASE CLEANUP ====================

/**
 * CLEANUP DATABASE (Admin Only)
 * Deletes all users except Admins and TestPlayers
 */
export async function cleanupDatabase() {
  // Dynamically import isAdmin to avoid circular dependency issues if any,
  // though here we are in same module so we can just call isAdmin() if it's hoisted or available.
  // However, since isAdmin is exported, we can use it directly.

  if (!isAdmin()) {
    showNotification("Only admins can do this!", "error");
    return;
  }

  if (
    !confirm(
      "☢️ DELETE ALL RECORDS (EXCEPT ADMIN)?\n\nThis will wipe:\n- All players\n- All test accounts\n\nOnly ADMINS will survive.\n\nCannot be undone!",
    )
  )
    return;

  showNotification("🧹 Cleaning database...", "info");
  console.log("🧹 Starting Database Cleanup...");

  try {
    const { getDocs, collection, deleteDoc, doc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    const usersSnap = await getDocs(collection(db, "users"));
    let deletedCount = 0;

    for (const userDoc of usersSnap.docs) {
      const uid = userDoc.id;
      const data = userDoc.data();
      const name = data.displayName || "Unknown";

      // Protections
      const isMe = currentUser && uid === currentUser.uid;
      const isTargetAdmin =
        data.role === "admin" ||
        (data.role && data.role.toLowerCase() === "admin");
      // TestPlayer protection REMOVED for strict cleanup

      if (isMe || isTargetAdmin) {
        console.log(`✅ Keeping: ${name} (${data.role || "player"})`);
        continue;
      }

      console.warn(`🗑️ Deleting: ${name} (${uid})`);

      // 1. Delete characters subcollection
      const charsSnap = await getDocs(
        collection(db, "users", uid, "characters"),
      );
      for (const char of charsSnap.docs) {
        await deleteDoc(doc(db, "users", uid, "characters", char.id));
      }

      // 2. Delete user doc
      await deleteDoc(doc(db, "users", uid));
      deletedCount++;
    }

    showNotification(`✨ Done! Deleted ${deletedCount} users.`, "success");
    console.log(`✨ Cleanup complete. Removed ${deletedCount} users.`);

    // Refresh lists if available
    if (window.refreshPlayersList) window.refreshPlayersList();
  } catch (e) {
    console.error("Cleanup error:", e);
    showNotification("Cleanup failed", "error");
  }
}

// Subscribe to save requests (Event Bus)
bus.on('player:save-requested', ({ userId, characterId, data }) => {
  if (userId && characterId && data) {
    // Note: dirty tracking inside saveCharacter will prevent duplicate writes if called in dual-mode
    saveCharacter(userId, characterId, data);
  }
});

