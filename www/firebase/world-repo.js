// world-repo.js — World/Template/SpawnedObject/Castle/Snapshot repository
// Extracted from firebase-service.js

import {
  db,
  auth,
  currentUser,
  fastHash,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  collection,
  query,
  where,
  writeBatch,
  serverTimestamp,
  onSnapshot,
  monitoredGetDoc,
  monitoredGetDocs,
  monitoredOnSnapshot,
} from './firebase-init.js';
import { isAdmin } from './auth-service.js';
import { gameState } from '../core/gameState.js';
import { showNotification, addEventLog } from '../auth-ui/ui-controller.js';
import { SyncEngine } from '../gameplay/sync-engine.js';
import { trackUsage } from './rtdb-service.js';

// ==================== MODULE-LEVEL CACHES ====================

let _spawnedObjectsCache = [];
let _worldFetchPromise = null;
let _cityZonesCache = {}; // {cityId: data}
let _templatesCache = {}; // {type: [templates]}
let _castlesCache = null;

// ==================== PRIVATE HELPERS ====================

function deg2rad(deg) {
  return deg * (Math.PI / 180);
}

// ==================== TEMPLATES ====================

export async function getTemplates(type) {
  if (_templatesCache[type]) return _templatesCache[type];

  try {
    console.log(`🌍 Using SyncEngine for Templates (${type})...`);
    const templates = await SyncEngine.syncTemplates(db, type);
    _templatesCache[type] = templates;
    return templates;
  } catch (e) {
    console.error("Error fetching templates:", e);
    return [];
  }
}

/**
 * Save or Update a Template
 * @param {object} template Must have 'type' and optional 'id'
 */
export async function saveTemplate(template) {
  if (!isAdmin()) return false;
  try {
    const id = template.id || `tpl_${Date.now()}`;
    const data = { ...template, updatedAt: serverTimestamp() };
    delete data.id; // Don't save ID inside doc

    trackUsage(
      "write",
      `[admin] [збереження шаблону: ${template.type}]`,
      1,
      `templates/${id}`,
      data,
    );
    await setDoc(doc(db, "templates", id), data);

    // Auto-update templates timestamp so clients sync
    await setDoc(
      doc(db, "world_metadata", "current_state"),
      {
        last_templates_update: serverTimestamp(),
        // Invalidate the pre-generated bundle URL to force clients to fetch fresh from Firestore
        templates: null,
      },
      { merge: true },
    );

    _templatesCache = {}; // Clear template cache after modification
    console.log(`✅ Template saved: ${id}`);
    return true;
  } catch (e) {
    console.error("Error saving template:", e);
    return false;
  }
}

/**
 * Delete a Template
 */
export async function deleteTemplate(templateId) {
  if (!isAdmin()) return false;
  try {
    const { doc, deleteDoc, setDoc, serverTimestamp } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    trackUsage(
      "delete",
      "[admin] [видалення шаблону]",
      1,
      `templates/${templateId}`,
    );
    await deleteDoc(doc(db, "templates", templateId));

    // Auto-update templates timestamp so clients sync
    await setDoc(
      doc(db, "world_metadata", "current_state"),
      {
        last_templates_update: serverTimestamp(),
        // Invalidate the pre-generated bundle URL to force clients to fetch fresh from Firestore
        templates: null,
      },
      { merge: true },
    );

    _templatesCache = {}; // Clear template cache after modification
    console.log(`🗑️ Template deleted: ${templateId}`);
    return true;
  } catch (e) {
    console.error("Error deleting template:", e);
    return false;
  }
}

// ==================== SPAWNED OBJECTS ====================

/**
 * Clear existing objects for a location to prevent duplicates
 * @param {string} cityId e.g., 'berlin', 'kyiv'
 * @param {string} type 'monster', 'shop', 'castle'
 */
export async function clearLocationObjects(cityId, type) {
  if (!isAdmin()) return false;
  console.log(`🧹 Clearing ${type}s in ${cityId}...`);
  try {
    // Query objects by city and type
    const q = query(
      collection(db, "spawned_objects"),
      where("cityId", "==", cityId),
      where("type", "==", type),
    );
    const snapshot = await getDocs(q);

    // Delete in batches of 500
    const batchSize = 500;
    const chunks = [];
    let batch = writeBatch(db);
    let count = 0;

    snapshot.docs.forEach((doc, index) => {
      batch.delete(doc.ref);
      count++;
      if (count % batchSize === 0) {
        chunks.push(batch);
        batch = writeBatch(db);
      }
    });

    if (count % batchSize !== 0) chunks.push(batch);

    trackUsage(
      "delete",
      `[admin] [очищення локації: ${type} в ${cityId}]`,
      count,
      "spawned_objects/",
    );
    await Promise.all(chunks.map((b) => b.commit()));

    // Write-Through Cache: Remove deleted objects
    const idsToDelete = new Set(snapshot.docs.map((d) => d.id));
    _spawnedObjectsCache = _spawnedObjectsCache.filter(
      (o) => !idsToDelete.has(o.id),
    );

    // Clear Packed State (force re-pack on next load)
    const packedRef = doc(db, "world_chunks", cityId);
    deleteDoc(packedRef).catch((err) =>
      console.error("Failed to clear packed:", err),
    );

    console.log(
      `✅ Cleared ${count} old objects and updated cache/packed state.`,
    );
    return true;
  } catch (e) {
    console.error("Error clearing objects:", e);
    return false;
  }
}

/**
 * Batch save generated objects
 * @param {Array} objects List of objects to save
 */
export async function saveGeneratedObjects(objects) {
  if (!isAdmin()) return false;
  console.log(`💾 Saving ${objects.length} generated objects...`);

  try {
    const batchSize = 500;
    let batch = writeBatch(db);
    let count = 0;
    const chunks = [];

    for (const obj of objects) {
      const ref = doc(collection(db, "spawned_objects")); // Auto-ID
      batch.set(ref, {
        ...obj,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;

      if (count % batchSize === 0) {
        chunks.push(batch);
        batch = writeBatch(db);
      }
    }

    if (count % batchSize !== 0) chunks.push(batch);

    trackUsage(
      "write",
      `[admin] [масове збереження об'єктів]`,
      count,
      "spawned_objects/",
    );
    console.log(`📦 Committing ${chunks.length} batches...`);
    await Promise.all(chunks.map((b) => b.commit()));

    // Template-Sync: Do NOT clear the spawned objects cache here.
    // Auto-generated IDs mean we can't append precisely, but clearing causes
    // the admin's world view to blank unnecessarily. The packed-state invalidation
    // below (world_metadata timestamp) ensures all game clients delta-sync correctly.
    // The cache will be naturally refreshed on next full page load.
    // _spawnedObjectsCache = []; // REMOVED — preserves admin cache across toggles

    // Clear Packed State (force re-pack for all cities since we don't know which changed)
    // For simplicity, we just clear 'berlin' or we could clear all.
    // Since most current usage is Berlin:
    deleteDoc(doc(db, "world_chunks", "berlin")).catch((err) =>
      console.error("Failed to clear packed:", err),
    );
    deleteDoc(doc(db, "world_chunks", "kyiv")).catch((err) =>
      console.error("Failed to clear packed kyiv:", err),
    );
    await setDoc(
      doc(db, "world_metadata", "current_state"),
      {
        last_global_update: serverTimestamp(),
        world_data: null,
        version_hash: null,
      },
      { merge: true },
    );

    console.log(
      `✅ Successfully saved ${count} objects and invalidated packed state.`,
    );
    return true;
  } catch (e) {
    console.error("Error batch saving objects:", e);
    return false;
  }
}

/**
 * Subscribe to spawned objects in a city
 * @param {string} cityId
 * @param {function} onUpdate Callback(objects)
 */
/**
 * Fetch ALL spawned objects once (One-time read for cost optimization)
 */
export async function fetchSpawnedObjectsOnce() {
  if (_spawnedObjectsCache.length > 0) return _spawnedObjectsCache;

  if (_worldFetchPromise) {
    console.log("⏳ Joining existing world fetch operation...");
    return _worldFetchPromise;
  }

  _worldFetchPromise = (async () => {
    try {
      // INTEGRATION: Use SyncEngine for optimized loading
      // Strategy: 1 Read (Meta) -> IndexedDB (0 Reads) or Delta (N Reads)
      console.log("🌍 Using SyncEngine for World Load...");
      const objects = await SyncEngine.syncWorld(db);

      if (objects && objects.length > 0) {
        _spawnedObjectsCache = objects;
        return objects;
      }

      // Fallback if SyncEngine returns empty (shouldn't happen if initialized correctly)
      console.warn("⚠️ SyncEngine returned empty. Doing legacy fetch.");

      // 2. FALLBACK: Fetch individual objects (Legacy: N Reads)
      const { collection, getDocs } =
        await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
      const q = query(collection(db, "spawned_objects"));
      const snapshot = await getDocs(q);
      const fallbackObjects = snapshot.docs.map((d) => ({
        id: doc.id,
        ...doc.data(),
      }));
      _spawnedObjectsCache = fallbackObjects;
      return fallbackObjects;
    } catch (err) {
      console.error("❌ World Load Error:", err);
      return [];
    } finally {
      _worldFetchPromise = null;
    }
  })();

  return _worldFetchPromise;
}

export function subscribeToSpawnedObjects(cityId, onUpdate) {
  if (_spawnedObjectsCache.length > 0) {
    // console.log(`📦 Using Cache for city: ${cityId} (${_spawnedObjectsCache.length} total objects)`);
    onUpdate(_spawnedObjectsCache.filter((o) => o.cityId === cityId));
    return () => {}; // No need to subscribe, return dummy unsub functionality
  }

  console.log(`📡 Fetching objects for ${cityId} (Fallback Sub)...`);
  const q = query(
    collection(db, "spawned_objects"),
    where("cityId", "==", cityId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      trackUsage(
        "read",
        "[world] [оновлення об'єктів світу (монстри/замки)]",
        snapshot.size,
        `spawned_objects/${cityId}`,
      );
      const objects = [];
      snapshot.forEach((doc) => {
        objects.push({ id: doc.id, ...doc.data() });
      });
      onUpdate(objects);
    },
    (error) => {
      console.warn(`⚠️ Spawned Objects Sync Error for ${cityId}:`, error);
    },
  );
}

/**
 * Invalidate the in-memory spawned objects cache.
 * Used when world_metadata changes indicate objects were added/removed by template toggling.
 */
export function invalidateSpawnedObjectsCache() {
  _spawnedObjectsCache = [];
  _worldFetchPromise = null;
  console.log(
    "🗑️ Spawned objects cache invalidated (template toggle detected)",
  );
}

/**
 * Subscribe to real-time changes on world_metadata/current_state.
 * Fires callback whenever last_global_update changes (i.e. template toggled).
 * Skips the initial snapshot to avoid unnecessary re-render on startup.
 * @param {Function} callback - called with metadata object on each change
 * @returns {Function} unsubscribe function
 */
export function subscribeToWorldMetadata(callback) {
  let firstCall = true;
  const metaRef = doc(db, "world_metadata", "current_state");

  return onSnapshot(
    metaRef,
    (snap) => {
      if (firstCall) {
        firstCall = false;
        return;
      }
      if (snap.exists()) {
        console.log("📡 World metadata changed — template toggle detected");
        callback(snap.data());
      }
    },
    (error) => {
      console.warn("⚠️ World metadata listener error:", error);
    },
  );
}

/**
 * Update fields on a spawned object (write-through: Firestore + cache)
 * @param {string} objectId - spawned_objects document ID
 * @param {Object} updates - fields to merge (e.g. { defeatedAt: Date.now() })
 */
export async function updateSpawnedObject(objectId, updates) {
  if (!db || !objectId) return;

  try {
    const objRef = doc(db, "spawned_objects", objectId);
    await updateDoc(objRef, updates);
    trackUsage(
      "write",
      `[world] [update spawned object ${objectId}]`,
      1,
      `spawned_objects/${objectId}`,
      updates,
    );

    // Write-through cache update
    const cachedObj = _spawnedObjectsCache.find((o) => o.id === objectId);
    if (cachedObj) {
      Object.assign(cachedObj, updates);
    }
  } catch (err) {
    console.error(`❌ Failed to update spawned object ${objectId}:`, err);
  }
}

// ==================== CASTLE SYSTEM ====================

/**
 * Claim a castle in Firestore
 */
/**
 * Save a newly discovered castle to Firestore (H3 Discovery System)
 * @param {Object} castleData The castle object to save
 */
export async function saveDiscoveredCastle(castleData) {
  try {
    const cid = String(castleData.id);
    const castleRef = doc(db, "castles", cid);
    await setDoc(castleRef, castleData, { merge: true });

    // Add to local cache
    if (_castlesCache) {
      _castlesCache[cid] = castleData;
    }

    console.log(`🏰 Castle saved to Firestore: ${cid}`);
    return true;
  } catch (e) {
    console.error("Error saving discovered castle:", e);
    throw e;
  }
}

export async function claimCastle(castleId, castleData) {
  if (!db) return;

  try {
    const { doc, setDoc, serverTimestamp, updateDoc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    // Ensure ID is string
    const cid = String(castleId);
    const castleRef = doc(db, "castles", cid);

    await setDoc(
      castleRef,
      {
        ...castleData,
        capturedAt: serverTimestamp(),
        lastPayAndCheck: serverTimestamp(),
      },
      { merge: true },
    );

    trackUsage(
      "write",
      `[world] [захоплення замку: ${castleData.name}]`,
      1,
      `castles/${cid}`,
      castleData,
    );

    // EXTRA READ CONSOLIDATION: Directly update the cache to avoid re-reading
    const spawnRef = doc(db, "spawned_objects", cid);
    const updateData = {
      ownerId: castleData.ownerId,
      ownerName: castleData.ownerName,
      ownerAvatar: castleData.ownerAvatar,
      capturedAt: Date.now(),
    };
    await updateDoc(spawnRef, updateData);
    trackUsage(
      "write",
      `[world] [оновлення власника замку на мапі]`,
      1,
      `spawned_objects/${cid}`,
      updateData,
    );

    // Write-Through Cache Update
    const cachedObj = _spawnedObjectsCache.find((o) => o.id === cid);
    if (cachedObj) {
      Object.assign(cachedObj, updateData);
      console.log(`📦 Cache Updated (Write-Through): Castle ${cid}`);

      // 4. Update Packed State (maintain 1-read consistency)
      const packedRef = doc(db, "world_chunks", "berlin");
      setDoc(
        packedRef,
        {
          objects: _spawnedObjectsCache,
          packedAt: serverTimestamp(),
          count: _spawnedObjectsCache.length,
        },
        { merge: true },
      ).catch((err) => console.error("Failed to update packed state:", err));
    }

    console.log(`🏰 Castle claimed: ${cid} by ${castleData.ownerName}`);
    return true;
  } catch (e) {
    console.error("Error claiming castle:", e);
    return false;
  }
}

/**
 * Abandon a castle (called when player leaves the zone)
 */
export async function abandonCastle(castleId) {
  if (!db) return;
  try {
    const { doc, setDoc, deleteDoc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    const cid = String(castleId);

    // Remove from castles collection
    await deleteDoc(doc(db, "castles", cid));

    // Update spawned_objects to clear owner
    const spawnRef = doc(db, "spawned_objects", cid);
    await setDoc(
      spawnRef,
      {
        ownerId: null,
        ownerName: null,
        capturedAt: null,
      },
      { merge: true },
    );

    trackUsage(
      "write",
      `[world] [залишення замку: ${cid}]`,
      2,
      `castles/${cid}`,
    );
    console.log(`🏰 Castle abandoned: ${cid}`);
    return true;
  } catch (e) {
    console.error("Error abandoning castle:", e);
    return false;
  }
}

/**
 * Subscribe to all castle updates
 */
export function subscribeToCastles(onUpdate) {
  if (!db) return () => {};

  try {
    const q = query(collection(db, "castles"));

    return monitoredOnSnapshot(
      q,
      (snapshot) => {
        // trackUsage is handled by monitoredOnSnapshot now
        const castles = {};
        snapshot.forEach((doc) => {
          castles[doc.id] = doc.data();
        });
        onUpdate(castles);
      },
      (error) => {
        console.error("Castle subscription error:", error);
      },
      "castles/ (subscribeToCastles)",
    );
  } catch (e) {
    console.error("Castle sync error:", e);
    return () => {};
  }
}

// ==================== WORLD SNAPSHOTS ====================

/**
 * Subscribe to world snapshots in real-time (Admin UI).
 * Uses onSnapshot to push updates when snapshots are created, modified, or deleted.
 * @param {function} onUpdate Callback(snapshots[]) called on every change
 * @returns {function} Unsubscribe function
 */
export function subscribeToWorldSnapshots(onUpdate) {
  if (!isAdmin()) return () => {};

  try {
    const q = query(
      collection(db, "world_snapshots"),
      where("createdAt", "!=", null), // ensures ordering index exists
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const results = [];
        snapshot.forEach((d) => {
          const data = d.data();
          const created =
            data.createdAt && data.createdAt.toDate
              ? data.createdAt.toDate()
              : new Date();
          results.push({ ...data, id: d.id, created });
        });

        // Sort by created descending (newest first)
        results.sort((a, b) => b.created - a.created);

        // Invalidate localStorage cache so polling fallback stays consistent
        localStorage.removeItem("admin_snapshots_list");

        console.log(
          `📡 Snapshot listener: ${results.length} templates (${snapshot.docChanges().length} changes)`,
        );
        onUpdate(results);
      },
      (error) => {
        console.error("❌ Snapshot listener error:", error);
        // Self-annealing: fall back to one-time fetch
        console.log("🔄 Falling back to one-time snapshot fetch...");
        getWorldSnapshots()
          .then(onUpdate)
          .catch((e) => console.error("Fallback also failed:", e));
      },
    );
  } catch (e) {
    console.error("Failed to create snapshot listener:", e);
    return () => {};
  }
}

/**
 * Save current generation as a Snapshot (Template)
 * @param {Object} snapshotData
 * @param {Function} [computeSnapshotStats] - Optional stats calculator (accepts objects array, returns stats object)
 */
export async function saveWorldSnapshot(snapshotData, computeSnapshotStats) {
  if (!isAdmin()) return false;
  try {
    const { doc, setDoc, serverTimestamp } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    const id = snapshotData.id || `snap_${Date.now()}`;
    const ref = doc(db, "world_snapshots", id);

    // Remove the id from data if it's there to avoid overlap issues
    const { id: _, ...cleanedData } = snapshotData;
    cleanedData.isActive = false; // Initialize as inactive

    // AC1: Pre-calculate entity stats for instant sidebar rendering (Issue #13)
    if (computeSnapshotStats && cleanedData.objects && Array.isArray(cleanedData.objects)) {
      cleanedData.stats = computeSnapshotStats(cleanedData.objects);
    }

    // Check for total size (approximate)
    const sizeApprox = JSON.stringify(cleanedData).length;
    console.log(
      `📊 Snapshot data size: ~${(sizeApprox / 1024).toFixed(1)} KB`,
    );

    if (sizeApprox > 900000) {
      logConsole(
        `⚠️ WARNING: Snapshot is very large (${(sizeApprox / 1024).toFixed(1)} KB). Near 1MB limit!`,
      );
    }

    if (sizeApprox > 1040000) {
      alert(
        `❌ Error: Snapshot is too large for Firestore (Limit 1MB).\nPlease reduce the monster capacity.`,
      );
      return false;
    }

    await setDoc(ref, {
      ...cleanedData,
      createdAt: serverTimestamp(),
      createdBy:
        currentUser && currentUser.email
          ? currentUser.email
          : "admin@fightcraft.com",
    });

    trackUsage(
      "write",
      `[admin] [збереження знімку світу: ${id}]`,
      1,
      `world_snapshots/${id}`,
      cleanedData,
    );
    console.log(`📸 World Snapshot saved: ${id}`);
    localStorage.removeItem("admin_snapshots_list");
    return true;
  } catch (e) {
    console.error("Snapshot save error:", e);
    return false;
  }
}

export async function getWorldSnapshots() {
  // Cache Check
  const CACHE_KEY = "admin_snapshots_list";
  const CACHE_TTL = 1000 * 60 * 5; // 5 Minutes
  const cachedRaw = localStorage.getItem(CACHE_KEY);

  if (cachedRaw) {
    try {
      const { data, timestamp } = JSON.parse(cachedRaw);
      if (Date.now() - timestamp < CACHE_TTL) {
        console.log("📂 Loaded Snapshots from Cache (0 Reads)");
        // Restore Date objects if needed (though UI might simple use strings)
        return data.map((d) => ({
          ...d,
          created: d.created ? new Date(d.created) : new Date(),
        }));
      }
    } catch (e) {
      console.warn("Snapshot cache invalid");
    }
  }

  try {
    const { collection, getDocs, query, orderBy, limit } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    const q = query(
      collection(db, "world_snapshots"),
      orderBy("createdAt", "desc"),
      limit(50),
    );
    const snap = await getDocs(q);
    trackUsage(
      "read",
      "[admin] [список знімків світу]",
      snap.size,
      "world_snapshots/",
    );

    const results = snap.docs.map((d) => {
      const data = d.data();
      const created =
        data.createdAt && data.createdAt.toDate
          ? data.createdAt.toDate()
          : new Date();
      return { ...data, id: d.id, created };
    });

    // Save to Cache
    try {
      // Store 'created' as string for JSON
      const cacheData = results.map((r) => ({
        ...r,
        created: r.created.toISOString(),
      }));
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ data: cacheData, timestamp: Date.now() }),
      );
    } catch (e) {
      console.warn("Failed to cache snapshots (quota?)");
    }

    return results;
  } catch (e) {
    console.error("Snapshot fetch error:", e);
    return [];
  }
}

/**
 * Save a world snapshot split into country-based chunks (subcollections).
 * Metadata doc: world_snapshots/{id} (name, seed, config, chunk list — small)
 * Chunk docs:   world_snapshots/{id}/chunks/{countryCode} (objects array — each <1MB)
 *
 * @param {Object} metadata - Snapshot metadata (name, seed, zoneConfig, cityId, etc.)
 * @param {Object} objectsByCountry - { 'DE': [...objects], 'US': [...objects], ... }
 * @param {Function} [computeSnapshotStats] - Optional stats calculator (accepts objects array, returns stats object)
 * @returns {boolean} success
 */
export async function saveWorldSnapshotChunked(metadata, objectsByCountry, computeSnapshotStats) {
  if (!isAdmin()) return false;
  try {
    const { doc, setDoc, collection, serverTimestamp, writeBatch } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    const id = metadata.id || "snap_" + Date.now();
    const countries = Object.keys(objectsByCountry);
    const totalObjects = Object.values(objectsByCountry).reduce(
      (s, arr) => s + arr.length,
      0,
    );

    // 1. Save metadata document (no objects — lightweight)
    const metaDoc = {
      name: metadata.name || "World Snapshot",
      cityId: metadata.cityId || "global",
      type: metadata.type || "mixed",
      seed: metadata.seed || Math.floor(Math.random() * 2147483647),
      zoneConfig: metadata.zoneConfig || null,
      isActive: false,
      chunked: true,
      chunkCount: countries.length,
      totalObjects: totalObjects,
      // AC1: Pre-calculate entity stats for instant sidebar rendering (Issue #13)
      stats: computeSnapshotStats ? computeSnapshotStats(Object.values(objectsByCountry).flat()) : null,
      countries: countries,
      createdAt: serverTimestamp(),
      createdBy:
        currentUser && currentUser.email
          ? currentUser.email
          : "admin@fightcraft.com",
    };

    const metaRef = doc(db, "world_snapshots", id);
    await setDoc(metaRef, metaDoc);
    console.log(
      "📄 Metadata saved: " +
        id +
        " (" +
        countries.length +
        " chunks, " +
        totalObjects +
        " objects)",
    );

    // 2. Save chunks in batches (Firestore batch limit: 500 ops)
    let batchOps = 0;
    let batch = writeBatch(db);
    let batchCount = 0;

    for (const countryCode of countries) {
      const objects = objectsByCountry[countryCode];
      const chunkRef = doc(
        collection(db, "world_snapshots", id, "chunks"),
        countryCode,
      );

      batch.set(chunkRef, {
        country: countryCode,
        count: objects.length,
        objects: objects,
      });
      batchOps++;

      // Flush batch every 450 ops (safety margin under 500 limit)
      if (batchOps >= 450) {
        await batch.commit();
        batchCount++;
        console.log(
          "📦 Batch " + batchCount + " committed (" + batchOps + " chunks)",
        );
        batch = writeBatch(db);
        batchOps = 0;
      }
    }

    // Commit remaining
    if (batchOps > 0) {
      await batch.commit();
      batchCount++;
      console.log("📦 Final batch committed (" + batchOps + " chunks)");
    }

    trackUsage(
      "write",
      "[admin] [chunked snapshot: " + id + "]",
      1 + countries.length,
      "world_snapshots/" + id,
    );
    console.log(
      "✅ Chunked snapshot saved: " +
        id +
        " (" +
        batchCount +
        " batches, " +
        countries.length +
        " country chunks)",
    );
    localStorage.removeItem("admin_snapshots_list");
    return true;
  } catch (e) {
    console.error("Chunked snapshot save error:", e);
    return false;
  }
}

/**
 * Load all chunks for a chunked snapshot (admin use — loads everything).
 * @param {string} snapshotId
 * @returns {Array} all objects from all chunks
 */
export async function loadSnapshotChunks(snapshotId) {
  try {
    const { collection, getDocs } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    const chunksRef = collection(db, "world_snapshots", snapshotId, "chunks");
    const snap = await getDocs(chunksRef);
    trackUsage(
      "read",
      "[admin] [load chunks: " + snapshotId + "]",
      snap.size,
      "world_snapshots/" + snapshotId + "/chunks",
    );

    const allObjects = [];
    snap.docs.forEach((d) => {
      const data = d.data();
      if (data.objects && Array.isArray(data.objects)) {
        allObjects.push(...data.objects);
      }
    });

    console.log(
      "📥 Loaded " +
        allObjects.length +
        " objects from " +
        snap.size +
        " chunks",
    );
    return allObjects;
  } catch (e) {
    console.error("Error loading snapshot chunks:", e);
    return [];
  }
}

/**
 * Load a single country chunk for a player (lightweight — 1 read).
 * @param {string} snapshotId
 * @param {string} countryCode
 * @returns {Array} objects for that country
 */
export async function loadSnapshotChunkByCountry(snapshotId, countryCode) {
  try {
    const { doc, getDoc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    const chunkRef = doc(
      db,
      "world_snapshots",
      snapshotId,
      "chunks",
      countryCode,
    );
    const snap = await getDoc(chunkRef);
    trackUsage(
      "read",
      "[player] [chunk: " + countryCode + "]",
      1,
      "world_snapshots/" + snapshotId + "/chunks/" + countryCode,
    );

    if (!snap.exists()) {
      console.log("No chunk found for country: " + countryCode);
      return [];
    }

    const data = snap.data();
    console.log(
      "🌍 Loaded " + (data.count || 0) + " objects for " + countryCode,
    );
    return data.objects || [];
  } catch (e) {
    console.error("Error loading country chunk:", e);
    return [];
  }
}

export async function getSnapshotById(id) {
  if (!isAdmin()) return null;
  try {
    const { doc, getDoc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    const d = await getDoc(doc(db, "world_snapshots", id));
    trackUsage(
      "read",
      `[admin] [завантаження знімку світу: ${id}]`,
      1,
      `world_snapshots/${id}`,
    );
    return d.exists() ? { id: d.id, ...d.data() } : null;
  } catch (e) {
    return null;
  }
}

export async function applyWorldSnapshot(snapshotId) {
  if (!isAdmin()) return false;

  const snap = await getSnapshotById(snapshotId);
  if (!snap) return false;

  const { cityId, type } = snap;
  if (!cityId || !type) return false;

  console.log(`➕ Activating template: ${snapshotId}`);

  try {
    const { doc, updateDoc, serverTimestamp } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    await updateDoc(doc(db, "world_snapshots", snapshotId), {
      isActive: true,
    });

    await updateDoc(doc(db, "world_metadata", "current_state"), {
      last_global_update: serverTimestamp(),
      world_data: null,
      version_hash: snapshotId,
    });

    localStorage.removeItem("admin_snapshots_list");
    return true;
  } catch (e) {
    console.error("Failed to apply snapshot", e);
    return false;
  }
}

/**
 * One-time migration: tag legacy untagged spawned_objects with sourceTemplateId.
 * Matches objects to active templates by exact lat/lng coordinates.
 * After this runs, deactivateWorldSnapshot() can find objects by sourceTemplateId.
 *
 * @param {Array} loadedObjects - objects already loaded from SyncEngine (with .id)
 * @param {Array} activeSnapshots - snapshots from getWorldSnapshots() that have isActive===true
 * @returns {number} count of objects tagged
 */
export async function tagLegacySpawnedObjects(loadedObjects, activeSnapshots) {
  if (!isAdmin() || !db) return 0;

  // 1. Find untagged objects
  const untagged = loadedObjects.filter((o) => !o.sourceTemplateId);
  if (untagged.length === 0) return 0;

  // 2. Build coordinate → templateId lookup from active template objects
  const coordToTemplate = new Map();
  for (const snap of activeSnapshots) {
    if (!snap.objects || snap.objects.length === 0) continue;
    for (const obj of snap.objects) {
      if (obj.lat != null && obj.lng != null) {
        // Round to 6 decimals to avoid floating-point mismatch
        const key = `${parseFloat(obj.lat).toFixed(6)}_${parseFloat(obj.lng).toFixed(6)}`;
        coordToTemplate.set(key, snap.id);
      }
    }
  }

  if (coordToTemplate.size === 0) {
    console.warn(
      "⚠️ tagLegacy: active templates have no objects with coordinates.",
    );
    return 0;
  }

  // 3. Match untagged objects to templates and batch-update Firestore
  const { doc, writeBatch } =
    await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

  let batch = writeBatch(db);
  let count = 0;
  let unmatched = 0;

  for (const obj of untagged) {
    if (!obj.id || obj.lat == null || obj.lng == null) continue;

    const key = `${parseFloat(obj.lat).toFixed(6)}_${parseFloat(obj.lng).toFixed(6)}`;
    const templateId = coordToTemplate.get(key);

    if (templateId) {
      batch.update(doc(db, "spawned_objects", obj.id), {
        sourceTemplateId: templateId,
      });
      // Also update in-memory cache
      obj.sourceTemplateId = templateId;
      count++;

      if (count % 500 === 0) {
        await batch.commit();
        batch = writeBatch(db);
        console.log(
          `🔧 tagLegacy: committed batch (${count} tagged so far)...`,
        );
      }
    } else {
      unmatched++;
    }
  }

  if (count % 500 !== 0) await batch.commit();

  console.log(
    `✅ tagLegacy: tagged ${count} objects, ${unmatched} unmatched (orphaned).`,
  );
  return count;
}

export async function deactivateWorldSnapshot(snapshotId) {
  if (!isAdmin()) return false;
  try {
    const { collection, query, where, getDocs, writeBatch, doc, updateDoc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");

    // 1. Try fast path: find objects tagged with sourceTemplateId
    const q = query(
      collection(db, "spawned_objects"),
      where("sourceTemplateId", "==", snapshotId),
    );
    const querySnapshot = await getDocs(q);

    if (!querySnapshot.empty) {
      // ── Fast path: tagged objects found — delete them directly ──
      console.log(
        `🧹 Removing ${querySnapshot.size} tagged objects for template ${snapshotId}...`,
      );
      let batch = writeBatch(db);
      let count = 0;

      for (const document of querySnapshot.docs) {
        batch.delete(document.ref);
        count++;
        if (count % 500 === 0) {
          await batch.commit();
          batch = writeBatch(db);
        }
      }
      if (count % 500 !== 0) await batch.commit();

      // Write-through cache
      const idsToDelete = new Set(querySnapshot.docs.map((d) => d.id));
      _spawnedObjectsCache = _spawnedObjectsCache.filter(
        (o) => !idsToDelete.has(o.id),
      );
      console.log(`🧹 Removed ${count} tagged objects.`);
    } else {
      // ── Nuclear rebuild: objects are untagged (legacy data) ──
      // Strategy: clear ALL spawned_objects, then re-apply remaining active templates with proper tagging
      console.warn(
        `⚠️ No tagged objects found for ${snapshotId}. Using nuclear rebuild for untagged legacy data...`,
      );

      // 1a. Get all remaining active templates (exclude the one being deactivated)
      const snapshotsQ = query(
        collection(db, "world_snapshots"),
        where("isActive", "==", true),
      );
      const activeSnaps = await getDocs(snapshotsQ);
      const remainingTemplates = [];
      activeSnaps.forEach((d) => {
        if (d.id !== snapshotId) {
          const data = d.data();
          if (data.objects && data.objects.length > 0) {
            remainingTemplates.push({ id: d.id, objects: data.objects });
          }
        }
      });

      console.log(
        `🔄 Nuclear rebuild: ${remainingTemplates.length} templates to keep, clearing all spawned_objects...`,
      );

      // 1b. Delete ALL spawned_objects
      const allObjSnap = await getDocs(collection(db, "spawned_objects"));
      if (!allObjSnap.empty) {
        let delBatch = writeBatch(db);
        let delCount = 0;
        for (const d of allObjSnap.docs) {
          delBatch.delete(d.ref);
          delCount++;
          if (delCount % 500 === 0) {
            await delBatch.commit();
            delBatch = writeBatch(db);
          }
        }
        if (delCount % 500 !== 0) await delBatch.commit();
        console.log(`🧹 Cleared ${delCount} untagged objects from Firestore.`);
      }

      // 1c. Re-apply remaining active templates with sourceTemplateId tagging
      for (const tmpl of remainingTemplates) {
        const tagged = tmpl.objects.map((obj) => ({
          ...obj,
          sourceTemplateId: tmpl.id,
        }));
        console.log(
          `➕ Re-applying template ${tmpl.id}: ${tagged.length} objects (now tagged)...`,
        );
        await saveGeneratedObjects(tagged);
      }

      // Clear in-memory cache (will be rebuilt on next fetch)
      _spawnedObjectsCache = [];
      console.log(
        `✅ Nuclear rebuild complete. ${remainingTemplates.length} templates re-applied with tagging.`,
      );
    }

    // 2. Invalidate all cache layers so game clients see the removal
    const cityIds = ["berlin", "kyiv", "lviv", "warsaw", "prague", "vienna"];
    cityIds.forEach((cid) => {
      deleteDoc(doc(db, "world_chunks", cid)).catch(() => {});
    });

    await setDoc(
      doc(db, "world_metadata", "current_state"),
      {
        last_global_update: serverTimestamp(),
        world_data: null,
        version_hash: null,
      },
      { merge: true },
    );

    localStorage.removeItem("fightcraft_monsters_cache_v3");

    // 3. Mark snapshot as inactive
    await updateDoc(doc(db, "world_snapshots", snapshotId), {
      isActive: false,
    });
    localStorage.removeItem("admin_snapshots_list");
    console.log(
      `✅ Template ${snapshotId} deactivated. All caches invalidated.`,
    );
    return true;
  } catch (e) {
    console.error("Error deactivating snapshot:", e);
    return false;
  }
}

export async function forceSnapshotActiveState(snapshotId, state = true) {
  if (!isAdmin()) return false;
  try {
    const { doc, updateDoc } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    await updateDoc(doc(db, "world_snapshots", snapshotId), {
      isActive: state,
    });
    console.log(`✅ Template ${snapshotId} active state forced to ${state}.`);
    localStorage.removeItem("admin_snapshots_list");
    return true;
  } catch (e) {
    console.error("Error forcing snapshot active state:", e);
    return false;
  }
}

export async function deleteSnapshot(snapshotId) {
  if (!isAdmin()) return false;
  try {
    const { doc, getDoc, deleteDoc, collection, getDocs, writeBatch } =
      await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
    const snapRef = doc(db, "world_snapshots", snapshotId);

    // Safety check: Deactivate before delete
    const snapDoc = await getDoc(snapRef);
    if (snapDoc.exists() && snapDoc.data().isActive === true) {
      console.log(`⚠️ Snapshot ${snapshotId} is active. Deactivating first...`);
      await deactivateWorldSnapshot(snapshotId);
    }

    // Delete chunks subcollection first (if chunked snapshot)
    if (snapDoc.exists() && snapDoc.data().chunked) {
      const chunksRef = collection(db, "world_snapshots", snapshotId, "chunks");
      const chunksSnap = await getDocs(chunksRef);
      if (chunksSnap.size > 0) {
        let batch = writeBatch(db);
        let ops = 0;
        for (const chunkDoc of chunksSnap.docs) {
          batch.delete(chunkDoc.ref);
          ops++;
          if (ops >= 450) {
            await batch.commit();
            batch = writeBatch(db);
            ops = 0;
          }
        }
        if (ops > 0) await batch.commit();
        console.log("Deleted " + chunksSnap.size + " chunks for " + snapshotId);
      }
    }

    await deleteDoc(snapRef);
    trackUsage(
      "delete",
      `[admin] [видалення знімку світу: ${snapshotId}]`,
      1,
      `world_snapshots/${snapshotId}`,
    );
    localStorage.removeItem("admin_snapshots_list");
    console.log(`🗑️ Snapshot deleted: ${snapshotId}`);
    return true;
  } catch (e) {
    console.error("Error deleting snapshot:", e);
    return false;
  }
}

// ==================== TERRITORY ZONES ====================

/**
 * Helper to remove undefined values for Firestore
 */
export async function saveCityZones(cityId, geoJson) {
  if (!isAdmin()) return false;
  try {
    // Firestore DOES NOT support nested arrays (Arrays of Arrays), which GeoJSON uses for coordinates.
    // We must store the GeoJSON as a serialized JSON string.
    const serialized = JSON.stringify(geoJson);

    await setDoc(doc(db, "city_zones", cityId), {
      cityId,
      geoJson: serialized,
      updatedAt: serverTimestamp(),
    });
    trackUsage(
      "write",
      `[admin] [збереження зон міста: ${cityId}]`,
      1,
      `city_zones/${cityId}`,
      geoJson,
    );

    // Auto-update zones timestamp
    await setDoc(
      doc(db, "world_metadata", "current_state"),
      {
        last_zones_update: serverTimestamp(),
      },
      { merge: true },
    );

    return true;
  } catch (e) {
    console.error("Error saving city zones:", e);

    return false;
  }
}

/**
 * Fetch zones for a city
 */
export async function getCityZones(cityId) {
  if (_cityZonesCache[cityId]) return _cityZonesCache[cityId];

  try {
    console.log(`🌍 Using SyncEngine for City Zones (${cityId})...`);
    const data = await SyncEngine.syncCityZones(db, cityId);

    if (data) {
      // Parse cached GeoJSON if needed (SyncEngine returns object, checking if IDB stored it parsed or stringified)
      // IDB stores what we put in. Firestore returns stringified geoJson usually?
      // Let's check `saveCityZonesToIDB` -> It saves `zoneSnap.data()`.
      // If Firestore has string, IDB has string.

      if (typeof data.geoJson === "string") {
        try {
          data.geoJson = JSON.parse(data.geoJson);
        } catch (parseErr) {
          console.error("Failed to parse cached GeoJSON:", parseErr);
          return null;
        }
      }
      _cityZonesCache[cityId] = data;
      return data;
    }
    return null;
  } catch (e) {
    console.error("Error fetching city zones:", e);
    return null;
  }
}

// ==================== OPTIMIZED GEOSPATIAL QUERIES ====================

/**
 * Fetch objects within a radius using efficient Latitude filtering
 * Reduces reads by only querying a horizontal "strip" of the world
 * @param {string} collectionName - Firestore collection name to query
 * @param {number} centerLat - Center Latitude
 * @param {number} centerLng - Center Longitude
 * @param {number} radiusKm - Radius in Kilometers
 * @returns {Promise<Array>} - Array of objects with IDs
 */
export async function fetchNearbyObjects(
  collectionName,
  centerLat,
  centerLng,
  radiusKm,
) {
  if (!db) return [];

  // 1 degree lat is approx 110.574 km
  const latBuffer = radiusKm / 110.574;
  const minLat = centerLat - latBuffer;
  const maxLat = centerLat + latBuffer;

  // Longitude buffer varies by latitude, but we use a specialized check later.
  // Ideally we could filter lng here too if not wrap-around, but Lat filter is sufficient for 90% optimization.

  try {
    console.log(
      `📡 Fetching ${collectionName} nearby (${minLat.toFixed(4)} to ${maxLat.toFixed(4)})...`,
    );

    // Query only the Latitude Strip
    // Note: Requires field 'position.lat' to exist and be indexed (automatic in Firestore)
    const q = query(
      collection(db, collectionName),
      where("position.lat", ">=", minLat),
      where("position.lat", "<=", maxLat),
    );

    const snapshot = await getDocs(q);
    trackUsage(
      "read",
      `[world] [пошук об'єктів поруч (${collectionName})]`,
      snapshot.size,
      `${collectionName}/`,
    );
    const results = [];

    snapshot.forEach((doc) => {
      const data = doc.data();
      if (data.position && data.position.lng) {
        // Client-side Longitude & Distance Filter
        // Simple distance check is cheap on client compared to DB Reads/Transfer
        const dist = getDistanceFromLatLonInKm(
          centerLat,
          centerLng,
          data.position.lat,
          data.position.lng,
        );
        if (dist <= radiusKm) {
          results.push({ id: doc.id, ...data });
        }
      }
    });

    console.log(
      `✅ Loaded ${results.length} ${collectionName} within ${radiusKm}km (Filtered from ${snapshot.size})`,
    );
    return results;
  } catch (error) {
    console.error(`Error fetching nearby ${collectionName}:`, error);
    return [];
  }
}

// Helper: Haversine Distance
function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
  var R = 6371; // Radius of the earth in km
  var dLat = deg2rad(lat2 - lat1);
  var dLon = deg2rad(lon2 - lon1);
  var a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) *
      Math.cos(deg2rad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  var d = R * c; // Distance in km
  return d;
}
