// markers.js — Player marker creation, updates, avatar
import {
  gameState,
} from "../player/index.js";
import {
  map, playerMarker, otherPlayerMarkers,
} from "./map-init.js";
import { session } from "../core/session.js";
import { bus } from "../core/event-bus.js";

// ==================== MULTIPLAYER ====================

export function getPlayerAvatar(playerId, playerName) {
  const avatars = [
    "😊", "😎", "🤠", "👨‍🚀", "👨‍🔬", "👨‍🎨",
    "👨‍🍳", "👨‍💻", "🧙‍♂️", "🦸‍♂️", "🥷", "👨‍⚕️",
  ];

  let hash = 0;
  for (let i = 0; i < playerId.length; i++) {
    hash = (hash << 5) - hash + playerId.charCodeAt(i);
    hash = hash & hash;
  }
  const index = Math.abs(hash) % avatars.length;
  return avatars[index];
}

export function updateOtherPlayers(players) {
  if (!map) return;

  const isAdmin = gameState.player.role === "admin";
  const playerPos = gameState.player.position;
  const playerPoint = turf.point([playerPos.lng, playerPos.lat]);

  players = players.filter((p) => {
    if (isAdmin || p.isSelf) return true;
    if (!p.lng || !p.lat) return false;
    const pPoint = turf.point([p.lng, p.lat]);
    const distance = turf.distance(playerPoint, pPoint, {
      units: "kilometers",
    });
    return distance <= 100;
  });
  if (!map) return;

  // Get current controlled character ID
  const currentCharId =
    session.currentlyPlayingCharacterId ||
    session.currentCharacterId ||
    (session.controllingPlayer ? session.controllingPlayer.id : null);

  const activeIds = new Set(
    players.filter((p) => p.id !== currentCharId).map((p) => p.id),
  );

  // Remove markers for players no longer online (excluding test players and self)
  Object.keys(otherPlayerMarkers).forEach((id) => {
    if (!activeIds.has(id)) {
      const marker = otherPlayerMarkers[id];
      const isTestPlayer =
        marker && marker.options && marker.options.isTestPlayer;

      if (!isTestPlayer) {
        if (marker.combatArena) {
          marker.combatArena.remove();
        }
        marker.remove();
        delete otherPlayerMarkers[id];
      }
    }
  });

  // Update or create markers for online players
  players.forEach((p) => {
    try {
      // SKIP SELF: Your own marker is handled by updatePlayerPosition
      if (p.id === currentCharId) {
        if (typeof updatePlayerMarkerIcon === "function") {
          updatePlayerMarkerIcon(
            p.avatar || "🧙",
            p.level || 1,
            p.name || "YOU",
          );
        }
        return;
      }

      const myGroupId = gameState.currentGroup?.id;
      const isGroupMember = !!p.groupId;
      const isInCombat = p.status === "in_combat";

      if (otherPlayerMarkers[p.id]) {
        const marker = otherPlayerMarkers[p.id];
        marker.setLatLng([p.position.lat, p.position.lng]);

        // Manage combat arena for other players
        if (isInCombat) {
          if (!marker.combatArena) {
            marker.combatArena = L.circle([p.position.lat, p.position.lng], {
              color: "#ef4444",
              fillColor: "#ef4444",
              fillOpacity: 0.1,
              radius: 100,
            }).addTo(map);
          } else {
            marker.combatArena.setLatLng([p.position.lat, p.position.lng]);
          }
        } else {
          if (marker.combatArena) {
            marker.combatArena.remove();
            marker.combatArena = null;
          }
        }

        // Update level/visuals if changed
        const currentLevel = Number(p.level || 1);
        const lastLevel = Number(marker.options.lastLevel || 0);
        const lastStatus = marker.options.playerData?.status;
        const lastGroupId = marker.options.playerData?.groupId;

        if (
          currentLevel !== lastLevel ||
          p.status !== lastStatus ||
          p.groupId !== lastGroupId
        ) {
          let borderStyle = "border-yellow-500/50";
          let extraClass = "";
          let borderCss = "";

          if (isInCombat) {
            borderStyle = "border-red-500";
            extraClass = "combat-marker-pulse";
          } else if (isGroupMember) {
            const groupColor = gameState.currentGroup?.color || "#22c55e";
            borderStyle = "";
            extraClass = "group-member-glow";
            borderCss = `border-color: ${groupColor}; box-shadow: 0 0 8px ${groupColor}80;`;
          }

          const iconHtml = `<div class="relative">
                        <div class="player-marker ${extraClass}" style="${borderCss}">${p.avatar || "🧙"}</div>
                        <div class="absolute -top-5 left-1/2 -translate-x-1/2 bg-black/60 text-yellow-300 text-[10px] px-2 py-0.5 rounded-full border ${borderStyle} whitespace-nowrap shadow-sm font-bold backdrop-blur-sm" style="z-index: 1000; ${borderCss}">
                            ${p.name} (Lv.${currentLevel})${isInCombat ? " ⚔️" : ""}
                        </div>
                    </div>`;

          marker.setIcon(
            L.divIcon({
              html: iconHtml,
              className: "custom-div-icon",
              iconSize: [40, 40],
              iconAnchor: [20, 20],
            }),
          );
          marker.options.lastLevel = currentLevel;
          marker.options.playerData = { status: p.status, groupId: p.groupId };
        }
      } else {
        // CREATE NEW MARKER
        const newMarker = createPlayerMarker(
          p.position.lat,
          p.position.lng,
          p.name,
          p.avatar || "🧙",
          p.id,
          p.level || 1,
          p.isTestPlayer,
          p.userId,
          { groupId: p.groupId, status: p.status },
        );

        if (newMarker) {
          otherPlayerMarkers[p.id] = newMarker;
        }
      }
    } catch (e) {
      console.error(`Error updating player ${p.id}:`, e);
    }
  });
}

export function refreshAllPlayerMarkers() {
  if (!map) return;

  Object.entries(otherPlayerMarkers).forEach(([id, marker]) => {
    try {
      const p = marker.options.playerData || {};
      marker.options.playerData.groupId = "FORCE_REFRESH";
    } catch (e) {
      console.error(`Error refreshing marker for ${id}`, e);
    }
  });

  // Also force update of own player marker (so we get the green glow)
  if (playerMarker && typeof updatePlayerMarkerIcon === "function") {
    updatePlayerMarkerIcon(
      gameState.player.avatar || "🧙",
      gameState.player.level || 1,
      gameState.player.name || "YOU",
    );
  }
}

export function createPlayerMarker(
  lat,
  lng,
  name = "Unknown",
  avatar,
  playerId,
  level = 1,
  isTestPlayer = false,
  userId = null,
  playerData = {},
) {
  if (!map) return null;

  const groupId = playerData.groupId || null;
  const status = playerData.status || "idle";
  const isGroupMember = !!groupId;
  const isInCombat = status === "in_combat";

  let borderStyle = "border-yellow-500/50";
  let extraClass = "";
  if (isInCombat) {
    borderStyle = "border-red-500";
    extraClass = "combat-marker-pulse";
  } else if (isGroupMember) {
    borderStyle = "";
    extraClass = "group-member-glow";
  }

  const groupColor = isGroupMember
    ? gameState.currentGroup?.color || "#22c55e"
    : "";
  const borderCss = groupColor
    ? `border-color: ${groupColor}; box-shadow: 0 0 8px ${groupColor}80;`
    : "";

  const icon = L.divIcon({
    html: `<div class="relative">
                <div class="player-marker ${extraClass}" style="width: 40px; height: 40px; ${borderCss}">${avatar || "🧙"}</div>
                <div class="absolute -top-5 left-1/2 -translate-x-1/2 bg-black/60 text-yellow-300 text-[10px] px-2 py-0.5 rounded-full border ${borderStyle} whitespace-nowrap shadow-sm font-bold backdrop-blur-sm" style="z-index: 1000; ${borderCss}">
                    ${name} (Lv.${level})${isInCombat ? " ⚔️" : ""}
                </div>
               </div>`,
    className: "custom-div-icon",
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });

  const marker = L.marker([lat, lng], {
    icon: icon,
    zIndexOffset: 500,
    isTestPlayer: isTestPlayer,
    lastLevel: Number(level),
    playerData: playerData,
  }).addTo(map);

  if (isInCombat) {
    marker.combatArena = L.circle([lat, lng], {
      color: "#ef4444",
      fillColor: "#ef4444",
      fillOpacity: 0.1,
      radius: 100,
    }).addTo(map);
  }

  marker.on("click", async () => {
    const currentStatus = marker.options.playerData?.status || "idle";
    if (currentStatus === "in_combat") {
      import("../ui/index.js").then((m) =>
        m.showNotification("⚔️ This player is in combat!", "warning"),
      );
      return;
    }

    const curPos = marker.getLatLng();
    const from = turf.point([
      gameState.player.position.lng,
      gameState.player.position.lat,
    ]);
    const to = turf.point([curPos.lng, curPos.lat]);
    const dist = turf.distance(from, to, { units: "kilometers" }) * 1000;

    if (dist > 50) {
      import("../ui/index.js").then((m) =>
        m.showNotification(`❌ Too far! (${Math.round(dist)}m)`, "warning"),
      );
      return;
    }

    const latestGroupId =
      marker.options.playerData?.groupId || playerData.groupId;
    const myGroupId = gameState.currentGroup?.id;
    const isSameGroup =
      myGroupId && latestGroupId && latestGroupId === myGroupId;

    import("../combat/index.js").then((m) => {
      if (m.showPlayerInteractionMenu) {
        m.showPlayerInteractionMenu(
          userId,
          playerId,
          name,
          level,
          avatar,
          isSameGroup,
        );
      }
    });
  });

  if (name && name.includes("TestPlayer103")) {
    console.warn("👻 GHOST DETECTED: TestPlayer103 created!");
    console.trace();
  }

  // Force visibility after DOM renders
  setTimeout(() => {
    if (marker._icon) {
      marker._icon.style.opacity = "1";
      marker._icon.style.visibility = "visible";
    }
  }, 100);

  console.log(
    `✅ Created marker for ${name} with avatar ${avatar}${isTestPlayer ? " (TEST PLAYER)" : ""}`,
  );
  return marker;
}

export function updatePlayerMarkerIcon(
  avatar = "🧙",
  level = 1,
  name = "Player",
) {
  if (!playerMarker) return;

  const groupColor = gameState.currentGroup?.color || "";
  const extraClass = groupColor ? "group-member-glow" : "";
  const borderCss = groupColor
    ? `border-color: ${groupColor}; box-shadow: 0 0 8px ${groupColor}80;`
    : "";
  const borderStyle = groupColor ? "" : "border-yellow-500/50";

  const iconHtml = `<div class="relative">
        <div class="player-marker ${extraClass}" style="${borderCss}">${avatar}</div>
        <div class="absolute -top-5 left-1/2 -translate-x-1/2 bg-black/60 text-yellow-300 text-[10px] px-2 py-0.5 rounded-full border ${borderStyle} whitespace-nowrap shadow-sm font-bold backdrop-blur-sm" style="z-index: 1000; ${borderCss}">
            ${name} (Lv.${level})
        </div>
    </div>`;

  const newIcon = L.divIcon({
    html: iconHtml,
    className: "custom-div-icon",
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });

  playerMarker.setIcon(newIcon);
}

bus.on('map:player-marker-icon-update', ({ avatar, level, name }) => {
  updatePlayerMarkerIcon(avatar, level, name);
});
