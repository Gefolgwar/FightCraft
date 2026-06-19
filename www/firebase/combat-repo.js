// Combat Repository — extracted from firebase-service.js
// Owns: group/combat invites, battle requests, PvP RTDB operations

import {
  db,
  auth,
  rtdb,
  currentUser,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  collection,
  query,
  where,
  serverTimestamp,
  onSnapshot,
  monitoredGetDoc,
  monitoredGetDocs,
  monitoredOnSnapshot,
  ref,
  set,
  push,
  update,
  remove,
  onValue,
  onChildAdded,
  onChildChanged,
  off,
  runTransaction,
  rtdbTimestamp,
} from "./firebase-init.js";
import { gameState } from "../player/index.js";
import { showNotification, addEventLog } from "../ui/index.js";
import { loadPlayerDataById } from "./player-repo.js";
import { session } from "../core/session.js";

// ==================== GROUP SYSTEM ====================

/**
 * Send a group invite to another player
 */
export async function sendGroupInvite(targetUserId, targetCharId) {
  if (!db || !currentUser) return;
  try {
    const { collection, addDoc, serverTimestamp } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    const inviteRef = collection(db, "users", targetUserId, "invites");
    await addDoc(inviteRef, {
      type: "group_invite",
      fromId: session.currentCharacterId,
      fromName: gameState.player.name,
      fromUserId: currentUser.uid,
      targetCharId: targetCharId,
      status: "pending",
      createdAt: serverTimestamp(),
    });
    console.log(`✉️ Group invite sent to ${targetCharId}`);
  } catch (e) {
    console.error("Error sending group invite:", e);
  }
}

/**
 * Subscribe to incoming invites
 */
export async function subscribeToInvites(onInvite) {
  if (!db || !currentUser) {
    console.warn("⚔️ PvP: Cannot subscribe to invites: No Auth", {
      hasDb: !!db,
      hasUser: !!currentUser,
    });
    return;
  }
  try {
    const { collection, query, where, onSnapshot } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    const path = `users/${currentUser.uid}/invites`;
    console.log(`⚔️ PvP: Subscribing to invites at ${path}`);

    const q = query(
      collection(db, "users", currentUser.uid, "invites"),
      where("status", "==", "pending"),
    );
    return onSnapshot(
      q,
      (snapshot) => {
        console.log(
          `⚔️ PvP: Invite Snapshot received. Count: ${snapshot.size}`,
        );
        snapshot.docChanges().forEach((change) => {
          if (change.type === "added") {
            console.log(
              "⚔️ PvP: New invite detected:",
              change.doc.id,
              change.doc.data(),
            );
            onInvite({ id: change.doc.id, ...change.doc.data() });
          }
        });
      },
      (error) => {
        console.error("⚔️ PvP: Invite Subscription Error:", error);
      },
    );
  } catch (e) {
    console.error("Error subscribing to invites:", e);
  }
}

/**
 * Accept a group invite and create/join a group
 */
export async function acceptGroupInvite(invite) {
  if (!db || !currentUser) return;
  try {
    const { doc, updateDoc, setDoc, arrayUnion, serverTimestamp } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    // 1. Mark invite as accepted
    const inviteRef = doc(db, "users", currentUser.uid, "invites", invite.id);
    await updateDoc(inviteRef, { status: "accepted" });

    // 2. Find or create group
    let groupId = invite.groupId;
    if (!groupId) {
      // Create new group if doesn't exist
      groupId = "group_" + Math.random().toString(36).substr(2, 9);
      const groupRef = doc(db, "groups", groupId);
      await setDoc(groupRef, {
        leaderId: invite.fromId,
        leaderUserId: invite.fromUserId,
        members: [
          { id: invite.fromId, name: invite.fromName },
          { id: session.currentCharacterId, name: gameState.player.name },
        ],
        createdAt: serverTimestamp(),
      });

      // Update sender's character with groupId
      const senderCharRef = doc(
        db,
        "users",
        invite.fromUserId,
        "characters",
        invite.fromId,
      );
      await updateDoc(senderCharRef, { groupId: groupId });
    } else {
      // Join existing group
      const groupRef = doc(db, "groups", groupId);
      await updateDoc(groupRef, {
        members: arrayUnion({
          id: session.currentCharacterId,
          name: gameState.player.name,
        }),
      });
    }

    // 3. Update own character with groupId
    const ownCharRef = doc(
      db,
      "users",
      currentUser.uid,
      "characters",
      session.currentCharacterId,
    );
    await updateDoc(ownCharRef, { groupId: groupId });

    console.log(`✅ Joined group ${groupId}`);
  } catch (e) {
    console.error("Error accepting invite:", e);
  }
}

export async function subscribeToGroup(groupId, onUpdate) {
  if (!db || !groupId) return;
  try {
    const { doc, onSnapshot } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    return onSnapshot(doc(db, "groups", groupId), (snapshot) => {
      if (snapshot.exists()) {
        onUpdate({ id: snapshot.id, ...snapshot.data() });
      }
    });
  } catch (e) {
    console.error("Error subscribing to group:", e);
  }
}

/**
 * Send a PvP combat invite to another player
 */
export async function sendCombatInvite(targetUserId, targetCharId) {
  if (!db || !currentUser) return null;
  if (!targetUserId) {
    console.error(
      "⚔️ PvP Error: Cannot send invite - targetUserId is missing!",
    );
    showNotification("Error: Victim userId unknown", "error");
    return null;
  }
  try {
    const { collection, addDoc, serverTimestamp } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    const inviteRef = collection(db, "users", targetUserId, "invites");
    console.log(
      `⚔️ PvP: Sending invite to users/${targetUserId}/invites for char ${targetCharId}`,
    );
    const docRef = await addDoc(inviteRef, {
      type: "combat_invite",
      fromId: session.currentCharacterId,
      fromName: gameState.player.name,
      fromUserId: currentUser.uid,
      targetCharId: targetCharId,
      status: "pending",
      createdAt: serverTimestamp(),
    });
    console.log(`⚔️ Combat invite sent to ${targetCharId}`);
    return docRef.id;
  } catch (e) {
    console.error("Error sending combat invite:", e);
    return null;
  }
}

/**
 * Accept a combat invite and create a shared combat session
 */
export async function acceptCombatInvite(invite) {
  if (!db || !currentUser) return null;
  try {
    const { doc, updateDoc, setDoc, serverTimestamp } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    // 1. Mark invite as accepted
    const inviteRef = doc(db, "users", currentUser.uid, "invites", invite.id);
    await updateDoc(inviteRef, { status: "accepted" });

    // 2. Create shared combat session in RTDB (for speed) or Firestore
    // Using Firestore for now to keep things simple and persistent
    const combatId = "pvp_" + Math.random().toString(36).substr(2, 9);
    const combatRef = doc(db, "combats", combatId);

    // Fetch attacker stats to initialize combat
    const attackerData = await loadPlayerDataById(
      invite.fromId,
      invite.fromUserId,
    );
    if (!attackerData) throw new Error("Could not load attacker data");

    await setDoc(combatRef, {
      id: combatId,
      startTime: serverTimestamp(),
      lastUpdate: serverTimestamp(),
      status: "active",
      participants: [
        {
          id: invite.fromId,
          userId: invite.fromUserId,
          name: invite.fromName,
          hp: attackerData.hp,
          maxHp: attackerData.maxHp || 100,
        },
        {
          id: session.currentCharacterId,
          userId: currentUser.uid,
          name: gameState.player.name,
          hp: gameState.player.hp,
          maxHp: gameState.player.maxHp || 100,
        },
      ],
      logs: [],
      actions: [], // List of actions taken
    });

    // 3. Update invite with combatId so the attacker knows where to join
    await updateDoc(inviteRef, { combatId: combatId });

    console.log(`✅ Combat session ${combatId} created`);
    return combatId;
  } catch (e) {
    console.error("Error accepting combat invite:", e);
    return null;
  }
}

/**
 * Update the state of an active combat
 */
export async function updateCombatState(combatId, action) {
  if (!db || !combatId) return;
  try {
    const { doc, updateDoc, arrayUnion, serverTimestamp } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    const combatRef = doc(db, "combats", combatId);

    await updateDoc(combatRef, {
      actions: arrayUnion({
        ...action,
        timestamp: Date.now(),
      }),
      lastUpdate: serverTimestamp(),
    });
  } catch (e) {
    console.error("Error updating combat state:", e);
  }
}

/**
 * Subscribe to combat updates
 */
export async function subscribeToCombat(combatId, onUpdate) {
  if (!db || !combatId) return () => {};
  try {
    const { doc, onSnapshot } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    return onSnapshot(doc(db, "combats", combatId), (snapshot) => {
      if (snapshot.exists()) {
        onUpdate({ id: snapshot.id, ...snapshot.data() });
      }
    });
  } catch (e) {
    console.error("Error subscribing to combat:", e);
    return () => {};
  }
}

/**
 * Subscribe to combat invite status (for attacker to know when target accepts)
 */
export async function subscribeToInviteStatus(
  targetUserId,
  inviteId,
  onUpdate,
) {
  if (!db || !currentUser || !inviteId) return () => {};
  try {
    const { doc, onSnapshot } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    const inviteRef = doc(db, "users", targetUserId, "invites", inviteId);
    return onSnapshot(inviteRef, (snapshot) => {
      if (snapshot.exists()) {
        onUpdate(snapshot.data());
      }
    });
  } catch (e) {
    console.error("Error subscribing to invite status:", e);
    return () => {};
  }
}

// ==================== RTDB MVP PVP SYSTEM ====================

/**
 * Create a battle request in RTDB
 */
export async function createBattleRequest(targetUserId, targetCharId) {
  console.log("⚔️ createBattleRequest called for:", targetUserId);
  if (!rtdb) {
    console.error("❌ RTDB not initialized");
    return null;
  }
  if (!currentUser) {
    console.error("❌ currentUser missing");
    return null;
  }

  // Check penalty first
  const isPenalized = await checkFleePenalty(currentUser.uid);
  if (isPenalized) {
    showNotification(
      "⏳ You are recovering from fleeing! (5 min cooldown)",
      "error",
    );
    return null;
  }

  try {
    const requestsRef = ref(rtdb, "battle_requests");
    const newRequestRef = push(requestsRef);

    const battleId = newRequestRef.key;
    const myCharId =
      session.currentCharacterId || session.currentlyPlayingCharacterId;

    await set(newRequestRef, {
      battleId: battleId,
      attackerId: currentUser.uid,
      attackerCharId: myCharId,
      targetId: targetUserId,
      targetCharId: targetCharId,
      status: "pending", // pending, active, cancelled, rejected
      createdAt: rtdbTimestamp(),
      choices: {
        attacker: "fight", // Attacker implies 'fight' by initiating
        target: "none",
      },
    });

    console.log(`⚔️ RTDB: Battle Request created: ${battleId}`);
    return battleId;
  } catch (e) {
    console.error("⚔️ RTDB: Error creating battle request:", e);
    return null;
  }
}

/**
 * Subscribe to generic battle requests (Attacker & Target)
 */
export function subscribeToBattleRequests(onNewRequest, onStatusChange) {
  if (!rtdb || !currentUser) return;

  const requestsRef = ref(rtdb, "battle_requests");
  const myUid = currentUser.uid;

  // Listen for NEW requests
  const addedSub = onChildAdded(requestsRef, (snapshot) => {
    const data = snapshot.val();
    // console.log("📨 RTDB Listener: New child added:", data ? data.battleId : 'null');
    if (!data) return;

    // If I am the target
    if (data.targetId === myUid && data.status === "pending") {
      const now = Date.now();
      // Ignore old requests (> 60s)
      if (now - (data.createdAt || 0) > 60000) return;

      console.log("⚔️ RTDB: Received Battle Request:", data);
      onNewRequest(data);
    }

    // If I am the attacker (to show the dialog immediately as required)
    if (data.attackerId === myUid && data.status === "pending") {
      // Confirming it was created efficiently
      onNewRequest(data);
    }
  });

  // Listen for STATUS changes (Accept/Reject/Timeout)
  const changedSub = onChildChanged(requestsRef, (snapshot) => {
    const data = snapshot.val();
    if (!data) return;

    if (data.attackerId === myUid || data.targetId === myUid) {
      console.log("⚔️ RTDB: Battle Status Update:", data.status, data);
      onStatusChange(data);
    }
  });

  return () => {
    off(requestsRef, "child_added", addedSub);
    off(requestsRef, "child_changed", changedSub);
  };
}

/**
 * Update choice (Fight/Flee/Group) or Status
 */
export async function updateBattleRequestStatus(battleId, updates) {
  if (!rtdb) return;
  const path = `battle_requests/${battleId}`;
  try {
    await update(ref(rtdb, path), updates);
  } catch (e) {
    console.error("⚔️ RTDB: Error updating battle status:", e);
  }
}

/**
 * Apply Flee Penalty (5 mins)
 */
export async function applyFleePenalty(uid) {
  if (!rtdb) return;
  const path = `players/${uid}/penalty_until`;
  // Current time + 5 minutes
  const penaltyTime = Date.now() + 5 * 60 * 1000;

  try {
    await set(ref(rtdb, path), penaltyTime);
    console.log(
      `🏃‍♂️💨 RTDB: Flee penalty applied until ${new Date(penaltyTime).toLocaleTimeString()}`,
    );
  } catch (e) {
    console.error("Error applying penalty:", e);
  }
}

/**
 * Check if player has penalty
 */
export async function checkFleePenalty(uid) {
  console.log("🛡️ checkFleePenalty: Checking for:", uid);
  if (!rtdb) return false;
  const path = `players/${uid}/penalty_until`;

  return new Promise((resolve) => {
    let isResolved = false;

    // Safety Timeout (2s)
    const timer = setTimeout(() => {
      if (!isResolved) {
        console.warn("⚠️ checkFleePenalty timed out. Assuming no penalty.");
        isResolved = true;
        resolve(false);
      }
    }, 2000);

    onValue(
      ref(rtdb, path),
      (snapshot) => {
        if (isResolved) return;
        clearTimeout(timer);
        isResolved = true;

        const val = snapshot.val();
        console.log("🛡️ checkFleePenalty Result:", val);
        if (val && val > Date.now()) {
          resolve(true);
        } else {
          resolve(false);
        }
      },
      { onlyOnce: true },
      (error) => {
        console.error("checkFleePenalty Error:", error);
        if (!isResolved) {
          clearTimeout(timer);
          isResolved = true;
          resolve(false);
        }
      },
    );
  });
}

/**
 * Submit Battle Choice (Fight/Flee/Group)
 * Handles role detection and state transitions.
 */
export async function submitBattleChoice(battleId, choice) {
  if (!rtdb || !currentUser) return;

  // 1. Get current Request State
  const requestRef = ref(rtdb, `battle_requests/${battleId}`);

  try {
    await runTransaction(requestRef, (currentData) => {
      if (currentData === null) return currentData; // Request deleted?
      if (currentData.status !== "pending") return; // Cannot change choice if not pending

      const myUid = currentUser.uid;
      let role = null;
      if (currentData.attackerId === myUid) role = "attacker";
      else if (currentData.targetId === myUid) role = "target";

      if (!role) return; // Not involved

      // update choice
      if (!currentData.choices) currentData.choices = {};
      currentData.choices[role] = choice;

      // Check for State Transition
      // Case: Both want to FIGHT
      if (
        currentData.choices.attacker === "fight" &&
        currentData.choices.target === "fight"
      ) {
        currentData.status = "active";
      }
      // Case: Anyone FLEES or TIMEOUT (handled by separate cleanup or direct status update)
      if (choice === "flee") {
        currentData.status = "cancelled";
      }

      return currentData;
    });
    console.log(`⚔️ RTDB: Choice '${choice}' submitted for battle ${battleId}`);
  } catch (e) {
    console.error("Error submitting battle choice:", e);
  }
}

/**
 * Get single battle request
 */
export async function getBattleRequest(battleId) {
  if (!rtdb) return null;
  return new Promise((resolve) => {
    onValue(
      ref(rtdb, `battle_requests/${battleId}`),
      (snapshot) => {
        resolve(snapshot.val());
      },
      { onlyOnce: true },
    );
  });
}

/**
 * Submit Combat Move (Attack/Defense)
 */
export async function submitCombatMove(battleId, moveData) {
  if (!rtdb || !currentUser) return;

  // We store moves in `moves/{round}/{role}`
  // But first we need to know our role (stored in battle request, but we can just use UID)

  // Simpler: `moves/{uid}`.
  // When both UIDs have a move, we resolve.

  const moveRef = ref(
    rtdb,
    `battle_requests/${battleId}/moves/${currentUser.uid}`,
  );
  try {
    await set(moveRef, {
      ...moveData,
      timestamp: rtdbTimestamp(),
    });
    console.log("⚔️ RTDB: Move submitted:", moveData);
  } catch (e) {
    console.error("Error submitting move:", e);
  }
}

/**
 * Subscribe to Battle Changes (for Combat Loop)
 */
export function subscribeToBattleChanges(battleId, onUpdate) {
  if (!rtdb) return () => {};
  const battleRef = ref(rtdb, `battle_requests/${battleId}`);

  const unsub = onValue(battleRef, (snapshot) => {
    const data = snapshot.val();
    if (data) onUpdate(data);
  });

  return () => off(battleRef, "value", unsub);
}

/**
 * Resolve PvP Round (Server-less approach: Client writes result)
 * Only the "host" (Attacker) should write to avoid race conditions?
 * Or we just clear moves after processing locally.
 * Let's have each client process locally and just clear their OWN move?
 * No, we need synchronized state (HP).
 *
 * Strategy:
 * 1. Both see moves.
 * 2. Both calculate damage.
 * 3. Both update local UI.
 * 4. ONE person (Attacker) updates the `rounds` history and clears `moves` to start next round.
 */
export async function submitRoundResult(
  battleId,
  roundResult,
  nextRoundNumber,
) {
  if (!rtdb) return;
  const battleRef = ref(rtdb, `battle_requests/${battleId}`);
  try {
    await update(battleRef, {
      lastRoundResult: roundResult, // For sync
      currentRound: nextRoundNumber,
      moves: null, // Clear moves for next round
    });
  } catch (e) {
    console.error("Error submitting round result:", e);
  }
}
