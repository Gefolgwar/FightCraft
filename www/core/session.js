// Shared session state — identity of the current user/character.
// Set by app.js and online-players.js (switchToPlayer/returnToSelf).
// Imported by any module that needs the current user/character ID.

export const session = {
  currentUserId: null,
  currentCharacterId: null,
  currentlyPlayingCharacterId: null,
  controllingPlayer: null,
  originalPlayer: null,
  isSwitching: false,
  cachedPlayersList: [],
  cachedOnlinePlayersCount: 0,
  adminUiRetry: false,
};
