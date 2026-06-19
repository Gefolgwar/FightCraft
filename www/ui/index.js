// UI Module Barrel File - re-exports all decomposed UI functions
export {
    formatBigInt,
    updateHUD,
    updateDistrictHUD
} from './hud.js';

export {
    addEventLog,
    showNotification,
    updateEventLogDisplay,
    toggleEventLog,
    clearEventLog
} from './notifications.js';

export {
    openMenu,
    closeMenu,
    toggleSetting,
    updateCharacterPanel,
    refreshSettingsVisibility
} from './panels.js';

export {
    updateEquipmentDisplay,
    updateInventoryStats,
    renderInventory,
    filterInventory,
    handleEquipSlot,
    showItemDetails,
    equipItem,
    useItem,
    closeItemModal,
    openStorage,
    closeStorage,
    moveItemToStorage,
    retrieveItemFromStorage,
    depositGold,
    withdrawGold,
    showVaultDialog
} from './modals.js';

export {
    toggleOnlinePlayersList,
    renderOnlinePlayersList,
    showGroupInviteDialog,
    updateMultiplayerDebugUI,
    refreshPlayersList,
    updateAdminPlayersList
} from './online-players.js';
