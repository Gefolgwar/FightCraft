// Snapshot Activation — Activate/deactivate chunked snapshots
// Extracted from snapshot-service.js for the < 500 line split target.

import {
  doc,
  getDoc,
  getDocs,
  updateDoc,
  collection,
  query,
  where,
  writeBatch,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
  getDB,
  isAdmin,
  trackUsage,
  saveCityZones,
  getTemplates,
} from "../firebase/firebase-service.js";
import { generateObjectsFromConfig } from "../firebase/entity-config-generator.js";
import {
  SNAPSHOT_VERSION,
  BATCH_OP_LIMIT,
  ACTIVATION_CONCURRENCY,
  commitBatchesWithLimit,
  loadZoneChunks,
} from "./snapshot-service.js";

// ==================== ACTIVATION ====================

/**
 * Activate a v3 chunked snapshot:
 * 1. Validate + set status = "activating"
 * 2. Deactivate previous active snapshot
 * 3. For each city: load chunks -> write zones to city_zones -> write objects to spawned_objects
 * 4. Cleanup old snapshot objects (background)
 * 5. Set status = "active"
 *
 * @param {string} snapshotId
 * @param {(msg: string, progress?: number) => void} [onProgress]
 * @returns {Promise<boolean>}
 */
export async function activateSnapshot(snapshotId, onProgress) {
  if (!isAdmin()) return false;

  const db = getDB();
  if (!db) return false;

  const progress = onProgress || (() => {});

  try {
    // Step 1: Read metadata and validate
    progress("Loading snapshot metadata...", 0);
    const metaRef = doc(db, "world_snapshots", snapshotId);
    const metaSnap = await getDoc(metaRef);

    if (!metaSnap.exists()) {
      console.error(`Snapshot ${snapshotId} not found`);
      return false;
    }
    trackUsage(
      "read",
      `[activate] snapshot meta: ${snapshotId}`,
      1,
      `world_snapshots/${snapshotId}`,
    );

    const metadata = metaSnap.data();
    if (metadata.version !== SNAPSHOT_VERSION) {
      console.error(
        `Cannot activate: version ${metadata.version}, expected ${SNAPSHOT_VERSION}`,
      );
      return false;
    }

    if (metadata.status === "active") {
      console.warn(`Snapshot ${snapshotId} is already active`);
      return true;
    }

    // Step 2: Set status = "activating"
    await updateDoc(metaRef, { status: "activating" });
    trackUsage(
      "write",
      `[activate] status=activating: ${snapshotId}`,
      1,
      `world_snapshots/${snapshotId}`,
    );
    progress("Status: activating", 0.05);

    // Step 3: Deactivate any currently active snapshot
    await deactivatePreviousSnapshot(snapshotId);
    progress("Previous snapshot deactivated", 0.1);

    // Step 4: Check for entityConfig-based generation vs legacy chunks
    const hasEntityConfig =
      metadata.entityConfig &&
      Object.keys(metadata.entityConfig).some(
        (key) =>
          Array.isArray(metadata.entityConfig[key]) &&
          metadata.entityConfig[key].length > 0,
      );

    if (hasEntityConfig) {
      // -- EntityConfig-based activation (new workflow) --
      progress(
        "EntityConfig detected — generating objects from config...",
        0.12,
      );

      // Step 4a: Load zones from zone_chunks
      let zoneFeatures = [];
      if (metadata.zoneConfig && metadata.zoneConfig.chunkCount > 0) {
        progress("Loading zone chunks...", 0.15);
        const zonesGeoJson = await loadZoneChunks(
          snapshotId,
          metadata.zoneConfig.chunkCount,
        );
        if (zonesGeoJson && zonesGeoJson.features) {
          zoneFeatures = zonesGeoJson.features;
        }
        progress(`Loaded ${zoneFeatures.length} zone features`, 0.25);
      }

      // Also process zones from chunks if present (for city_zones)
      const manifest = metadata.manifest;
      if (manifest) {
        const cityIds = Object.keys(manifest);
        for (const cityId of cityIds) {
          const cityManifest = manifest[cityId];
          const firstPartId = cityManifest.parts[0];
          const partSnap = await getDoc(
            doc(db, "world_snapshots", snapshotId, "chunks", firstPartId),
          );
          trackUsage(
            "read",
            `[activate] city part0: ${cityId}`,
            1,
            `world_snapshots/${snapshotId}/chunks`,
          );

          if (partSnap.exists()) {
            const data = partSnap.data();
            if (data.zones != null) {
              await saveCityZones(cityId, data.zones);
              // If no zone_chunks, use chunk zones as features
              if (zoneFeatures.length === 0 && data.zones.features) {
                zoneFeatures.push(...data.zones.features);
              }
            }
          }
        }
      }

      // Step 4b: Load templates for all entity types
      progress("Loading templates...", 0.3);
      const entityTypes = ["monster", "shop", "vault", "castle", "citadel"];
      const templatesByType = {};
      const typeToKey = {
        monster: "monsters",
        shop: "shops",
        vault: "vaults",
        castle: "castles",
        citadel: "citadels",
      };

      for (const type of entityTypes) {
        const key = typeToKey[type];
        const configEntries = metadata.entityConfig[key];
        if (configEntries && configEntries.length > 0) {
          try {
            templatesByType[key] = await getTemplates(type);
            progress(
              `Loaded ${templatesByType[key].length} ${type} templates`,
              0.35,
            );
          } catch (e) {
            console.warn(`Failed to load ${type} templates:`, e);
            templatesByType[key] = [];
          }
        } else {
          templatesByType[key] = [];
        }
      }

      // Step 4c: Generate objects from entityConfig
      progress("Generating objects from entityConfig...", 0.4);
      const generatedObjects = generateObjectsFromConfig(
        metadata.entityConfig,
        zoneFeatures,
        templatesByType,
        snapshotId,
      );

      progress(`Generated ${generatedObjects.length} objects from config`, 0.6);
      console.log(
        `EntityConfig generation: ${generatedObjects.length} objects from config`,
      );

      // Step 4d: Write generated objects to spawned_objects
      if (generatedObjects.length > 0) {
        progress(
          `Writing ${generatedObjects.length} objects to spawned_objects...`,
          0.65,
        );
        await writeObjectsToSpawnedObjects(db, generatedObjects, snapshotId);
        progress(`All ${generatedObjects.length} objects written`, 0.85);
      }
    } else {
      // -- Legacy chunks-based activation (backward compatibility) --
      const manifest = metadata.manifest;
      const cityIds = Object.keys(manifest);
      let citiesProcessed = 0;

      for (const cityId of cityIds) {
        const cityProgress = 0.1 + (0.8 * citiesProcessed) / cityIds.length;
        progress(`Loading chunks for ${cityId}...`, cityProgress);

        // Load all chunks for this city
        const cityManifest = manifest[cityId];
        const partPromises = cityManifest.parts.map((partId) =>
          getDoc(doc(db, "world_snapshots", snapshotId, "chunks", partId)),
        );
        const partSnaps = await Promise.all(partPromises);
        trackUsage(
          "read",
          `[activate] city chunks: ${cityId}`,
          cityManifest.parts.length,
          `world_snapshots/${snapshotId}/chunks`,
        );

        // Merge chunks
        let zones = null;
        const allObjects = [];

        for (const snap of partSnaps) {
          if (!snap.exists()) continue;
          const data = snap.data();

          // Extract zones (only in part0)
          if (data.zones != null && zones == null) {
            zones = data.zones;
          }

          // Collect all game objects
          for (const type of [
            "citadels",
            "shops",
            "vaults",
            "castles",
            "monsters",
          ]) {
            if (Array.isArray(data[type])) {
              for (const obj of data[type]) {
                allObjects.push({ ...obj, objectType: type, snapshotId });
              }
            }
          }
        }

        // Write zones to city_zones/{cityId}
        if (zones != null) {
          progress(`Writing zones for ${cityId}...`, cityProgress + 0.02);
          await saveCityZones(cityId, zones);
        }

        // Write objects to spawned_objects in batches
        if (allObjects.length > 0) {
          progress(
            `Writing ${allObjects.length} objects for ${cityId}...`,
            cityProgress + 0.04,
          );
          await writeObjectsToSpawnedObjects(db, allObjects, snapshotId);
        }

        citiesProcessed++;
        progress(
          `${cityId} done (${allObjects.length} objects)`,
          0.1 + (0.8 * citiesProcessed) / cityIds.length,
        );
      }
    }

    // Step 5: Background cleanup of old snapshot objects
    progress("Cleaning up old snapshot objects...", 0.92);
    await cleanupOldSnapshotObjects(snapshotId);

    // Step 6: Set status = "active"
    await updateDoc(metaRef, { status: "active" });
    trackUsage(
      "write",
      `[activate] status=active: ${snapshotId}`,
      1,
      `world_snapshots/${snapshotId}`,
    );

    progress(`Snapshot ${snapshotId} activated successfully`, 1.0);
    console.log(
      `Snapshot ${snapshotId} activated: ${metadata.totalObjects} objects across ${Object.keys(metadata.manifest || {}).length} cities`,
    );
    return true;
  } catch (e) {
    console.error("activateSnapshot error:", e);
    progress(`Activation failed: ${e.message}`, -1);

    // Try to reset status back so admin can retry
    try {
      await updateDoc(doc(db, "world_snapshots", snapshotId), {
        status: "inactive",
      });
    } catch (resetErr) {
      console.error("Could not reset status:", resetErr);
    }

    return false;
  }
}

// ==================== INTERNAL HELPERS ====================

/**
 * Write an array of objects to `spawned_objects` using setDoc (upsert).
 * Each object must have a stable `id` field.
 * Batches are committed with concurrency limit.
 *
 * @param {*} db — Firestore instance
 * @param {Array<object>} objects — objects with `id` and `snapshotId` fields
 * @param {string} snapshotId — for tracking
 */
async function writeObjectsToSpawnedObjects(db, objects, snapshotId) {
  const batches = [];
  let batch = writeBatch(db);
  let opsInBatch = 0;

  for (const obj of objects) {
    const objId = obj.id;
    if (!objId) {
      console.warn("Skipping object without id:", obj);
      continue;
    }

    const objRef = doc(db, "spawned_objects", objId);
    batch.set(objRef, {
      ...obj,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    opsInBatch++;

    if (opsInBatch >= BATCH_OP_LIMIT) {
      batches.push(batch);
      batch = writeBatch(db);
      opsInBatch = 0;
    }
  }
  if (opsInBatch > 0) batches.push(batch);

  await commitBatchesWithLimit(batches, ACTIVATION_CONCURRENCY);

  trackUsage(
    "write",
    `[activate] spawned_objects for snapshot ${snapshotId}`,
    objects.length,
    "spawned_objects/*",
  );
}

/**
 * Deactivate any currently active snapshot (set its status to "inactive").
 * Does NOT delete its objects — that's done by tag-and-replace cleanup.
 *
 * @param {string} excludeSnapshotId — the snapshot being activated (skip it)
 */
async function deactivatePreviousSnapshot(excludeSnapshotId) {
  const db = getDB();
  if (!db) return;

  try {
    const q = query(
      collection(db, "world_snapshots"),
      where("status", "==", "active"),
    );
    const snap = await getDocs(q);
    trackUsage(
      "read",
      "[activate] find active snapshots",
      snap.size,
      "world_snapshots",
    );

    for (const snapDoc of snap.docs) {
      if (snapDoc.id === excludeSnapshotId) continue;
      await updateDoc(snapDoc.ref, { status: "inactive" });
      trackUsage(
        "write",
        `[activate] deactivate old: ${snapDoc.id}`,
        1,
        `world_snapshots/${snapDoc.id}`,
      );
      console.log(`Deactivated previous snapshot: ${snapDoc.id}`);
    }
  } catch (e) {
    console.error("Error deactivating previous snapshot:", e);
  }
}

/**
 * Delete spawned_objects that belong to an old snapshot.
 * Queries for objects where `snapshotId` exists and != excludeSnapshotId.
 * Deletes in batches of BATCH_OP_LIMIT.
 *
 * @param {string} excludeSnapshotId — keep objects with this snapshotId
 */
export async function cleanupOldSnapshotObjects(excludeSnapshotId) {
  const db = getDB();
  if (!db) return;

  try {
    // Query objects that have a snapshotId field but it's not the current one
    const q = query(
      collection(db, "spawned_objects"),
      where("snapshotId", "!=", excludeSnapshotId),
    );

    const snap = await getDocs(q);
    trackUsage(
      "read",
      "[cleanup] old snapshot objects",
      snap.size,
      "spawned_objects",
    );

    if (snap.empty) {
      console.log("No old snapshot objects to clean up");
      return;
    }

    console.log(`Cleaning up ${snap.size} old snapshot objects...`);

    const batches = [];
    let batch = writeBatch(db);
    let opsInBatch = 0;

    for (const objDoc of snap.docs) {
      batch.delete(objDoc.ref);
      opsInBatch++;

      if (opsInBatch >= BATCH_OP_LIMIT) {
        batches.push(batch);
        batch = writeBatch(db);
        opsInBatch = 0;
      }
    }
    if (opsInBatch > 0) batches.push(batch);

    await commitBatchesWithLimit(batches, ACTIVATION_CONCURRENCY);

    trackUsage(
      "delete",
      "[cleanup] old snapshot objects",
      snap.size,
      "spawned_objects/*",
    );
    console.log(`Cleaned up ${snap.size} old snapshot objects`);
  } catch (e) {
    console.error("cleanupOldSnapshotObjects error:", e);
  }
}
