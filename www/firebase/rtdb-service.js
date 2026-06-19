// rtdb-service.js — RTDB operations extracted from firebase-service.js
// Owns: player location sync, live player subscriptions, group RTDB,
// unified combat RTDB, arena RTDB, usage tracking, debug player tools

import {
  db,
  auth,
  rtdb,
  currentUser,
  userRole,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  collection,
  collectionGroup,
  query,
  where,
  serverTimestamp,
  onSnapshot,
  ref,
  set,
  push,
  update,
  remove,
  onValue,
  onChildAdded,
  onChildChanged,
  off,
  onDisconnect,
  runTransaction,
  rtdbQuery,
  orderByChild,
  equalTo,
  rtdbTimestamp,
  monitoredGetDoc,
  monitoredGetDocs,
  monitoredOnSnapshot,
} from "./firebase-init.js";
import { gameState, recalculateStats } from "../player/index.js";
import { session } from "../core/session.js";
import { showNotification, addEventLog } from "../ui/index.js";
import { isAdmin } from "./auth-service.js";
import { savePlayerToCloud } from "./player-repo.js";

// ==================== USAGE TRACKING STATE ====================
const STORAGE_KEY = "fightcraft_db_usage";
let usageStats = {
  reads: 0,
  writes: 0,
  deletes: 0,
  rtdb: 0,
  logs: [],
  date: new Date().toDateString(),
};

let onlinePlayersCount = 0;

// ==================== USAGE TRACKING UTILITIES ====================

function loadStats() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      const today = new Date().toDateString();

      // Daily Reset Logic
      if (parsed.date !== today) {
        console.log("📊 DB Usage: New day detected. Resetting daily counters.");
        usageStats = {
          reads: 0,
          writes: 0,
          deletes: 0,
          rtdb: 0,
          logs: [],
          date: today,
        };
        saveStats();
        return;
      }

      usageStats = {
        reads: parsed.reads || 0,
        writes: parsed.writes || 0,
        deletes: parsed.deletes || 0,
        rtdb: parsed.rtdb || 0,
        logs: parsed.logs || [],
        date: parsed.date || today,
      };
    }
  } catch (e) {
    console.warn("Load stats failed:", e);
  }
}

function saveStats() {
  try {
    if (usageStats.logs.length > 1000)
      usageStats.logs = usageStats.logs.slice(-1000);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(usageStats));
  } catch (e) {}
}

export function trackUsage(
  type,
  description,
  size = 1,
  path = "N/A",
  data = null,
) {
  const typeUpper = type.toUpperCase();

  // Auto-extract path if N/A
  if (path === "N/A" && description) {
    const firstPart = description.split(" ")[0];
    if (firstPart.includes("/")) path = firstPart;
    else if (description.includes("collectionGroup")) path = "[Group Query]";
  }

  if (typeUpper === "READ") usageStats.reads += size;
  else if (typeUpper === "WRITE") usageStats.writes += size;
  else if (typeUpper === "DELETE") usageStats.deletes += size;
  else if (typeUpper === "RTDB") usageStats.rtdb += size;

  // Serialize and truncate data for storage
  let serializedData = null;
  if (data) {
    try {
      serializedData = JSON.stringify(data);
      if (serializedData.length > 200) {
        serializedData = serializedData.substring(0, 197) + "...";
      }
    } catch (e) {
      serializedData = "[Error serializing data]";
    }
  }

  usageStats.logs.push({
    timestamp: Date.now(),
    type: typeUpper,
    path: path,
    size: size,
    description: description,
    data: serializedData,
  });
  saveStats();
}

export function getUsageStatsFC() {
  return usageStats;
}

export async function clearUsageStatsFC() {
  usageStats = { reads: 0, writes: 0, rtdb: 0, logs: [] };
  localStorage.removeItem(STORAGE_KEY);
  localStorage.setItem("total_firestore_reads", "0");
  localStorage.removeItem("firestore_detailed_logs");
  console.log("DB Usage cleared locally.");

  // Sync clear to cloud
  if (gameState.player) {
    await savePlayerToCloud(gameState.player);
    console.log("DB Usage cleared in Cloud.");
  }
}

loadStats();

// ==================== PLAYER LOCATION (Firestore) ====================

export async function updatePlayerLocation(lat, lng) {
  if (!db || !currentUser) return;

  try {
    // Update User level position for persistent last known location
    // This is only called via saveGame (every 60s) now to save costs
    const userRef = doc(db, "users", currentUser.uid);
    trackUsage(
      "write",
      "[gps] [оновлення координат (Firestore)]",
      1,
      `users/${currentUser.uid}/position (updatePlayerLocation)`,
      { lat, lng },
    );
    await updateDoc(userRef, {
      position: { lat, lng },
      lastLocationUpdate: serverTimestamp(),
    });
  } catch (e) {
    // Silent fail
  }
}

// ==================== PLAYER REGISTRATION & LOCATION (RTDB) ====================

/**
 * Реєстрація гравця в RTDB — ПОВНИЙ запис з усіма даними.
 * Викликається ОДИН РАЗ при логіні/старті гри.
 * Встановлює onDisconnect для автоматичного видалення при від'єднанні.
 */
export async function registerPlayerInRTDB(lat, lng) {
  if (!rtdb) {
    console.warn("📡 RTDB: Not initialized yet");
    return;
  }
  if (!currentUser) {
    console.warn("📡 RTDB: No current user for sync");
    return;
  }
  if (!session.currentCharacterId) {
    console.warn("📡 RTDB: No character ID for sync");
    return;
  }

  const path = `live_players/${session.currentCharacterId}`;
  try {
    const playerRef = ref(rtdb, path);

    // Встановити очищення при від'єднанні (тільки тут, один раз)
    onDisconnect(playerRef).remove();

    // Повний запис усіх даних гравця
    await set(playerRef, {
      id: session.currentCharacterId,
      userId: currentUser.uid,
      name: gameState.player.name || "Hero",
      avatar: gameState.player.avatar || "🧙",
      level: gameState.player.level || 1,
      // Серіалізація stats з обробкою BigInt
      stats: JSON.parse(
        JSON.stringify(recalculateStats(), (key, value) =>
          typeof value === "bigint" ? value.toString() : value,
        ),
      ),
      position: { lat, lng },
      status: "idle",
      groupId: null,
      combatId: null,
      updatedAt: rtdbTimestamp(),
    });
    console.log(
      `📡 RTDB: Player ${gameState.player.name} registered at ${path}`,
    );
  } catch (e) {
    console.error(`📡 RTDB: Registration failed at ${path}:`, e);
  }
}

/**
 * Легке оновлення ТІЛЬКИ позиції в RTDB.
 * Використовує update() замість set() — відправляє менше даних,
 * що критично для швидких серій рухів (trailing edge throttle).
 */
export async function updatePlayerLocationRTDB(lat, lng) {
  if (!rtdb) return;
  if (!currentUser) return;
  if (!session.currentCharacterId) return;

  const path = `live_players/${session.currentCharacterId}`;
  try {
    const playerRef = ref(rtdb, path);

    // Часткове оновлення — тільки позиція та мітка часу
    await update(playerRef, {
      position: { lat, lng },
      updatedAt: rtdbTimestamp(),
    });
  } catch (e) {
    // Якщо вузол ще не існує (рідкісний випадок) — зробити повну реєстрацію
    if (e.message && e.message.toLowerCase().includes("permission")) {
      console.warn(`📡 RTDB: Update fallback to register for ${path}`);
      await registerPlayerInRTDB(lat, lng);
    } else {
      console.error(`📡 RTDB: Position update failed:`, e);
    }
  }
}

// ==================== PLAYER SUBSCRIPTIONS ====================

/**
 * Subscribe to LIVE players via RTDB
 */
export function subscribeToPlayersRTDB(onUpdate) {
  if (!rtdb) return () => {};

  const playersRef = ref(rtdb, "live_players");

  // console.log("📡 Subscribing to LIVE players via RTDB...");

  onValue(
    playersRef,
    (snapshot) => {
      const data = snapshot.val();
      // console.log("📡 RTDB: Data Received from 'live_players':", data ? Object.keys(data).length : "EMPTY");

      if (!data) {
        // console.log("📡 RTDB: No players online currently.");
        onUpdate([]);
        return;
      }

      const currentUserId = currentUser?.uid;
      const currentCharId =
        session.currentCharacterId || session.currentlyPlayingCharacterId;

      const players = Object.values(data).map((p) => ({
        ...p,
        lat: p.position?.lat,
        lng: p.position?.lng,
        isSelf: p.id === currentCharId,
        isTestPlayer: p.name?.includes("TestPlayer"),
      }));

      onUpdate(players);
    },
    (error) => {
      console.warn("RTDB Subscription error:", error);
    },
  );

  return () => off(playersRef);
}

export function subscribeToPlayers(onUpdate) {
  if (!db) return () => {};

  // DEBUG: Identify who is calling this
  console.warn(
    "⚠️ subscribeToPlayers (Firestore) called! This uses collectionGroup (expensive). Call Stack:",
    new Error().stack,
  );

  if (!isAdmin()) {
    console.warn("⛔ subscribeToPlayers blocked: User is not admin.");
    return () => {};
  }

  try {
    const q = query(collectionGroup(db, "characters"));

    trackUsage(
      "read",
      "[multiplayer] [пошук активних гравців]",
      1,
      "characters/ (subscribeToPlayers)",
    );
    const unsubscribe = monitoredOnSnapshot(
      q,
      (snapshot) => {
        // trackUsage removed here - handled by monitoredOnSnapshot
        // trackUsage('read', '[multiplayer] [оновлення списку гравців]', snapshot.size, `characters/ (Snapshot Update)`);
        const players = [];
        const currentUserId = currentUser?.uid;

        snapshot.forEach((doc) => {
          const data = doc.data();
          const parentPath = doc.ref.parent.parent;
          const userId = parentPath?.id;
          const name = data.player?.name || "Unknown";

          const isTestPlayer = data.isTestPlayer || name.includes("TestPlayer");
          if (isTestPlayer && userId !== currentUserId) {
            return;
          }

          if (data.position && data.position.lat && data.position.lng) {
            players.push({
              id: doc.id,
              userId: userId,
              position: data.position,
              name: name,
              level: data.player?.level || 1,
              avatar: data.player?.avatar || "🧙",
              isSelf:
                userId === currentUserId &&
                (doc.id === session.currentCharacterId ||
                  doc.id === session.currentlyPlayingCharacterId),
              isTestPlayer: isTestPlayer,
            });
          }
        });

        onlinePlayersCount = players.length;
        onUpdate(players);
      },
      (error) => {
        if (error.code === "permission-denied") {
          console.log(
            "Multiplayer Sync: Access Denied (Admin-only feature). Player list hidden.",
          );
          onUpdate([]); // Send empty list instead of crashing
          return;
        }
        console.warn("Player subscription error:", error);
      },
      "characters/ (subscribeToPlayers)",
    );

    return unsubscribe;
  } catch (error) {
    console.error("Player query setup failed:", error);
    return () => {};
  }
}

/**
 * Legacy player subscription (for backward compatibility)
 * Reads from old structure: users/{uid}
 */
function subscribeToPlayersLegacy(onUpdate) {
  if (!db) return () => {};

  const q = query(collection(db, "users"));

  trackUsage(
    "read",
    "[multiplayer] [пошук гравців (Legacy)]",
    1,
    "users/ (subscribeToPlayersLegacy)",
  );
  const unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      trackUsage(
        "read",
        "[multiplayer] [оновлення гравців (Legacy)]",
        snapshot.size,
        `users/ (Legacy Snapshot Update)`,
      );
      const players = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        const name = data.player?.name || "Unknown";

        if (name.includes("TestPlayer")) return;

        if (data.position && data.position.lat && data.position.lng) {
          players.push({
            id: doc.id,
            position: data.position,
            name: name,
            level: data.player?.level || 1,
            avatar: data.player?.avatar || "🧙",
            isSelf: doc.id === currentUser?.uid,
          });
        }
      });

      onlinePlayersCount = players.length;
      onUpdate(players);
    },
    (error) => {
      console.error("Legacy player sync error:", error);
    },
  );

  return unsubscribe;
}

// ==================== MULTIPLAYER DEBUG FUNCTIONS ====================

/**
 * Get all players for debug dropdown (ONLY TEST PLAYERS)
 * Reads from NEW structure: users/{uid}/characters/{charId}
 */
export async function getAllPlayersForDebug() {
  if (!db) return [];

  try {
    // Use Collection Group query to get ALL characters
    const q = query(collectionGroup(db, "characters"));
    const snapshot = await getDocs(q);

    const players = [];
    const currentUserId = currentUser?.uid;

    snapshot.forEach((doc) => {
      const data = doc.data();

      if (data.isTestPlayer !== true) {
        return;
      }

      const parentPath = doc.ref.parent.parent;
      const userId = parentPath?.id;

      players.push({
        id: doc.id,
        userId: userId,
        name: data.player?.name || "Unknown",
        level: data.player?.level || 1,
        avatar: data.player?.avatar || "🧙",
        position: data.position || { lat: 0, lng: 0 },
        isSelf: false,
        isTestPlayer: true,
        lastUpdate: data.lastSave,
      });
    });

    return players;
  } catch (error) {
    console.error("Error loading characters for debug:", error);
    if (error.code === "permission-denied") {
      console.warn(
        "Debug character fetch failed - likely missing composite index or quota.",
      );
    }
    return [];
  }
}

/**
 * Load test players to map immediately (for instant display on game start)
 */
export async function loadTestPlayersToMap() {
  try {
    console.log("⏳ Loading test players from Firebase...");

    // Show loading in Multi-Admin panel
    const countEl = document.getElementById("mp-online-count");
    if (countEl) countEl.textContent = "⏳";

    const testPlayers = await getAllPlayersForDebug();

    if (testPlayers.length === 0) {
      // console.log('🔭 No test players to load');
      if (countEl) countEl.textContent = "0";
      return;
    }

    console.log(`📦 Loading ${testPlayers.length} test players to map...`);

    // Dynamically import map module
    const { otherPlayerMarkers, createPlayerMarker } =
      await import("../map/index.js");

    let loaded = 0;
    testPlayers.forEach((player) => {
      // Only create if doesn't exist
      if (!otherPlayerMarkers[player.id] && player.position) {
        otherPlayerMarkers[player.id] = createPlayerMarker(
          player.position.lat,
          player.position.lng,
          player.name,
          player.avatar,
          player.id,
          player.level,
          true, // isTestPlayer
        );
        loaded++;
        console.log(`  ✅ ${player.name} loaded`);
      }
    });

    console.log(`✅ ${loaded} test players loaded to map`);
    if (countEl) countEl.textContent = loaded.toString();
  } catch (error) {
    console.error("❌ Error loading test players:", error);
    const countEl = document.getElementById("mp-online-count");
    if (countEl) countEl.textContent = "❌";
  }
}

/**
 * Create a test player as a character under admin's account
 */
export async function createTestPlayer() {
  console.warn("createTestPlayer has been deprecated and removed.");
  showNotification("Test Player creation is disabled", "warning");
  return null;
}

/**
 * Delete a test character (from admin's character subcollection)
 * @param {string} characterId - Character ID
 * @param {string} ownerUID - Owner user ID (admin)
 */
export async function deleteTestPlayer(characterId, ownerUID = null) {
  if (!db || !auth.currentUser) {
    console.error("Cannot delete: DB not initialized or no current user");
    showNotification("Database not ready", "error");
    return false;
  }

  try {
    const { doc, getDoc, deleteDoc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    // If ownerUID not provided, assume current user is owner (admin)
    const owner = ownerUID || auth.currentUser.uid;

    const charRef = doc(db, "users", owner, "characters", characterId);
    const charDoc = await getDoc(charRef);

    if (!charDoc.exists()) {
      console.warn("Cannot delete: Character document does not exist");
      showNotification("Character not found in database", "warning");
      return false;
    }

    const charData = charDoc.data();

    // Check if it's a test player
    if (charData.isTestPlayer === true) {
      await deleteDoc(charRef);
      console.log(`✅ Test character deleted: ${characterId}`);
      showNotification("Test character deleted", "success");
      return true;
    } else {
      console.warn(
        "Cannot delete: Not a test character (isTestPlayer:",
        charData.isTestPlayer,
        ")",
      );
      showNotification("Cannot delete: Not a test character", "warning");
      return false;
    }
  } catch (error) {
    console.error("Error deleting test character:", error);

    if (error.code === "permission-denied") {
      showNotification("Permission denied: Check Firebase rules", "error");
    } else {
      showNotification("Failed to delete character", "error");
    }
    return false;
  }
}

/**
 * Get online players count
 */
export function getOnlinePlayersCount() {
  // This would be updated by subscribeToPlayers callback
  // For now, return from a global variable that's updated by the subscription
  return session.cachedOnlinePlayersCount || 0;
}

// ==================== LIVE PLAYER LOOKUP ====================

/**
 * Get live player data from RTDB (Public Read)
 */
export async function getLivePlayer(charId) {
  if (!rtdb) return null;
  // Iterate to find by ID (since structure is keyed by pushID, but contains 'id')
  // OR, if keyed by pushID, we need to search.
  // Wait, live_players is keyed by... pushID or charID?
  // Let's check updatePlayerLocationRTDB.
  // It pushes? No, likely set/update.

  // Actually, let's just fetch ALL live players and find matching charId.
  // Not efficient but works for <100 players.

  return new Promise((resolve) => {
    const refPtr = ref(rtdb, "live_players");
    const q = query(refPtr, orderByChild("id"), equalTo(charId));
    // We need query import for RTDB?
    // Standard SDK: query, orderByChild, equalTo.
    // My imports only have: ref, set, push, update, remove, onChildAdded, onChildChanged, runTransaction, onValue, off, onDisconnect
    // I'll stick to 'onValue' of root and filter, or add imports.
    // Adding imports is safer.

    onValue(
      refPtr,
      (snapshot) => {
        const data = snapshot.val();
        if (!data) {
          resolve(null);
          return;
        }
        const player = Object.values(data).find((p) => p.id === charId);
        resolve(player || null);
      },
      { onlyOnce: true },
    );
  });
}

// ==================== GENERIC RTDB HELPERS ====================

export async function updateRTDB(path, data) {
  if (!rtdb) return;
  const dbRef = ref(rtdb, path);
  try {
    // Sanitize data: remove undefined values which Firebase rejects
    const cleanData = JSON.parse(JSON.stringify(data));
    await update(dbRef, cleanData);
    console.log(`📡 RTDB Update: ${path}`, cleanData);
    return true;
  } catch (e) {
    console.error(`❌ RTDB Error (${path}):`, e);
    return false;
  }
}

export function subscribeToPath(path, onUpdate) {
  if (!rtdb) return () => {};
  const dbRef = ref(rtdb, path);
  const unsub = onValue(dbRef, (snapshot) => {
    const val = snapshot.val();
    onUpdate(val);
  });
  return () => off(dbRef, "value", unsub);
}

// ==================== GROUP SYSTEM (RTDB) ====================

/**
 * Створити групу в RTDB
 */
export async function createGroupRTDB(groupId, leaderData) {
  if (!rtdb || !currentUser) return false;
  try {
    await set(ref(rtdb, `groups/${groupId}`), {
      id: groupId,
      leaderId: leaderData.charId,
      color: leaderData.color,
      members: {
        [leaderData.charId]: {
          name: leaderData.name,
          level: leaderData.level,
          avatar: leaderData.avatar,
          userId: currentUser.uid,
          joinedAt: rtdbTimestamp(),
        },
      },
      status: "active",
      createdAt: rtdbTimestamp(),
    });
    // Оновити статус гравця
    await updatePlayerStatus(leaderData.charId, "idle", { groupId });
    console.log(`👥 Group ${groupId} created`);
    return true;
  } catch (e) {
    console.error("❌ createGroupRTDB error:", e);
    return false;
  }
}

/**
 * Запросити гравця до групи
 */
export async function inviteToGroup(
  groupId,
  targetCharId,
  inviterName,
  groupColor,
) {
  if (!rtdb) return false;
  try {
    await set(ref(rtdb, `group_invites/${targetCharId}/${groupId}`), {
      groupId,
      inviterName,
      inviterCharId: session.currentCharacterId,
      groupColor,
      createdAt: rtdbTimestamp(),
    });
    console.log(`👥 Invite sent to ${targetCharId} for group ${groupId}`);
    return true;
  } catch (e) {
    console.error("❌ inviteToGroup error:", e);
    return false;
  }
}

/**
 * Прийняти запрошення до групи
 */
export async function acceptGroupInviteRTDB(groupId, myData) {
  if (!rtdb || !currentUser) return false;
  try {
    // Додати себе до членів групи
    await set(ref(rtdb, `groups/${groupId}/members/${myData.charId}`), {
      name: myData.name,
      level: myData.level,
      avatar: myData.avatar,
      userId: currentUser.uid,
      joinedAt: rtdbTimestamp(),
    });
    // Видалити запрошення
    await remove(ref(rtdb, `group_invites/${myData.charId}/${groupId}`));
    // Оновити статус гравця
    await updatePlayerStatus(myData.charId, "idle", { groupId });
    console.log(`👥 Joined group ${groupId}`);
    return true;
  } catch (e) {
    console.error("❌ acceptGroupInviteRTDB error:", e);
    return false;
  }
}

/**
 * Покинути групу
 */
export async function leaveGroupRTDB(groupId, charId) {
  if (!rtdb) return false;
  try {
    await remove(ref(rtdb, `groups/${groupId}/members/${charId}`));
    await updatePlayerStatus(charId, "idle", { groupId: null });

    // Перевірити, чи група пуста
    const snapshot = await new Promise((resolve) => {
      onValue(ref(rtdb, `groups/${groupId}/members`), resolve, {
        onlyOnce: true,
      });
    });
    if (!snapshot.val() || Object.keys(snapshot.val()).length === 0) {
      await remove(ref(rtdb, `groups/${groupId}`));
      console.log(`👥 Group ${groupId} disbanded (empty)`);
    }
    return true;
  } catch (e) {
    console.error("❌ leaveGroupRTDB error:", e);
    return false;
  }
}

/**
 * Розпустити групу (тільки лідер)
 */
export async function disbandGroupRTDB(groupId) {
  if (!rtdb) return false;
  try {
    // Видаляємо групу — члени отримають null через onValue підписку
    // і самостійно очистять свій статус (groupId: null, status: 'idle')
    await remove(ref(rtdb, `groups/${groupId}`));
    console.log(`👥 Group ${groupId} disbanded`);
    return true;
  } catch (e) {
    console.error("❌ disbandGroupRTDB error:", e);
    return false;
  }
}

/**
 * Підписка на групу (real-time)
 */
export function subscribeToGroupRTDB(groupId, callback) {
  if (!rtdb) return () => {};
  const groupRef = ref(rtdb, `groups/${groupId}`);
  const unsub = onValue(groupRef, (snapshot) => {
    callback(snapshot.val());
  });
  return () => off(groupRef, "value", unsub);
}

/**
 * Підписка на запрошення до груп
 */
export function subscribeToGroupInvites(charId, callback) {
  if (!rtdb) return () => {};
  const invitesRef = ref(rtdb, `group_invites/${charId}`);
  const unsub = onValue(invitesRef, (snapshot) => {
    const data = snapshot.val();
    if (data) {
      Object.values(data).forEach((invite) => callback(invite));
    }
  });
  return () => off(invitesRef, "value", unsub);
}

/**
 * Відхилити запрошення до групи
 */
export async function declineGroupInviteRTDB(
  groupId,
  targetCharId,
  inviterCharId,
) {
  if (!rtdb) return false;
  try {
    await remove(ref(rtdb, `group_invites/${targetCharId}/${groupId}`));

    await set(ref(rtdb, `group_declines/${inviterCharId}/${groupId}`), {
      groupId,
      timestamp: rtdbTimestamp(),
    });

    console.log(`👥 Invite from ${inviterCharId} declined`);
    return true;
  } catch (e) {
    console.error("❌ declineGroupInviteRTDB error:", e);
    return false;
  }
}

/**
 * Підписка на відхилені запрошення
 */
export function subscribeToGroupDeclines(charId, callback) {
  if (!rtdb) return () => {};
  const declinesRef = ref(rtdb, `group_declines/${charId}`);
  const unsub = onValue(declinesRef, (snapshot) => {
    const data = snapshot.val();
    if (data) {
      Object.values(data).forEach((decline) => {
        callback(decline);
        // Clean up the notification immediately
        remove(ref(rtdb, `group_declines/${charId}/${decline.groupId}`)).catch(
          (e) => console.error(e),
        );
      });
    }
  });
  return () => off(declinesRef, "value", unsub);
}

/**
 * Оновити статус гравця в RTDB (idle, in_combat, etc.)
 */
export async function updatePlayerStatus(charId, status, extras = {}) {
  if (!rtdb) return;
  try {
    const updates = { status, ...extras };
    await update(ref(rtdb, `live_players/${charId}`), updates);
  } catch (e) {
    console.error(`❌ updatePlayerStatus error for ${charId}:`, e);
  }
}

// ==================== UNIFIED COMBAT SYSTEM (RTDB) ====================

/**
 * Create a new unified combat session in RTDB
 */
export async function createUnifiedCombatRTDB(combatId, combatData) {
  if (!rtdb) return false;
  try {
    await set(ref(rtdb, `combats/${combatId}`), {
      ...combatData,
      createdAt: rtdbTimestamp(),
    });
    console.log(`⚔️ Unified Combat ${combatId} created`);
    return true;
  } catch (e) {
    console.error("❌ createUnifiedCombatRTDB error:", e);
    return false;
  }
}

/**
 * Set the active combat for a group
 */
export async function setGroupActiveCombatRTDB(groupId, combatId) {
  if (!rtdb) return false;
  try {
    await update(ref(rtdb, `groups/${groupId}`), {
      activeCombat: combatId,
    });
    console.log(
      `👥 Group ${groupId} active combat set to ${combatId || "none"}`,
    );
    return true;
  } catch (e) {
    console.error("❌ setGroupActiveCombatRTDB error:", e);
    return false;
  }
}

/**
 * Subscribe to a unified combat session
 */
export function subscribeToUnifiedCombat(combatId, callback) {
  if (!rtdb) return () => {};
  const combatRef = ref(rtdb, `combats/${combatId}`);
  const unsub = onValue(combatRef, (snapshot) => {
    callback(snapshot.val());
  });
  return () => off(combatRef, "value", unsub);
}

/**
 * Submit a move for the current round in a unified combat
 */
export async function submitUnifiedCombatMove(
  combatId,
  currentRound,
  charId,
  moveData,
) {
  if (!rtdb) return false;
  try {
    await update(
      ref(rtdb, `combats/${combatId}/moves/${currentRound}/${charId}`),
      {
        ...moveData,
        timestamp: rtdbTimestamp(),
      },
    );
    console.log(`⚔️ Move submitted for round ${currentRound}`);
    return true;
  } catch (e) {
    console.error("❌ submitUnifiedCombatMove error:", e);
    return false;
  }
}

/**
 * Bulk update unified combat fields (for resolving rounds)
 */
export async function updateUnifiedCombatRTDB(combatId, updates) {
  if (!rtdb) return false;
  try {
    await update(ref(rtdb, `combats/${combatId}`), updates);
    return true;
  } catch (e) {
    console.error("❌ updateUnifiedCombatRTDB error:", e);
    return false;
  }
}

// ==================== ARENA SYSTEM (RTDB) ====================

/**
 * Створити арену бою
 */
export async function createArenaRTDB(
  arenaId,
  center,
  radius,
  participants,
  type,
) {
  if (!rtdb) return false;
  try {
    await set(ref(rtdb, `arenas/${arenaId}`), {
      id: arenaId,
      center,
      radius,
      participants,
      type,
      startedAt: rtdbTimestamp(),
    });
    console.log(`🏟️ Arena ${arenaId} created`);
    return true;
  } catch (e) {
    console.error("❌ createArenaRTDB error:", e);
    return false;
  }
}

/**
 * Видалити арену
 */
export async function removeArenaRTDB(arenaId) {
  if (!rtdb) return;
  try {
    await remove(ref(rtdb, `arenas/${arenaId}`));
    console.log(`🏟️ Arena ${arenaId} removed`);
  } catch (e) {
    console.error("❌ removeArenaRTDB error:", e);
  }
}

/**
 * Підписка на арени (для відображення на мапі)
 */
export function subscribeToArenas(callback) {
  if (!rtdb) return () => {};
  const arenasRef = ref(rtdb, "arenas");
  const unsub = onValue(arenasRef, (snapshot) => {
    callback(snapshot.val() || {});
  });
  return () => off(arenasRef, "value", unsub);
}
