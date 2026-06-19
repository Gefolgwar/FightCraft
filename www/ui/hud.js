import { gameState, recalculateStats } from '../player/index.js';
import { bus } from '../core/event-bus.js';
import { session } from '../core/session.js';


export function formatBigInt(value) {
    const val = Number(value);
    if (val >= 1e12) return (val / 1e12).toFixed(2) + 'T';
    if (val >= 1e9) return (val / 1e9).toFixed(2) + 'B';
    if (val >= 1e6) return (val / 1e6).toFixed(2) + 'M';
    if (val >= 1e3) return (val / 1e3).toFixed(1) + 'K';
    return val.toString();
}

export function updateHUD() {
    const p = gameState.player;
    if (!p) return;

    const setText = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };
    const setStyle = (id, prop, val) => {
        const el = document.getElementById(id);
        if (el) el.style[prop] = val;
    };

    setText('player-level', p.level);
    setStyle('player-hp', 'width', (p.hp / p.maxHp * 100) + '%');
    setText('player-hp-text', `${Math.max(0, Math.floor(p.hp))}/${p.maxHp}`);

    const xpPercent = (Number(p.xp) / Number(p.xpToNext)) * 100;
    setStyle('player-xp', 'width', Math.min(100, xpPercent) + '%');
    setText('player-xp-text', `${formatBigInt(p.xp)} / ${formatBigInt(p.xpToNext)}`);

    setText('player-gold', (p.gold || 0).toLocaleString());
    setText('player-storage-gold', (gameState.storageGold || 0).toLocaleString());
    setText('points-inline', p.statPoints);
    setText('stat-points', p.statPoints);

    bus.emit('map:player-marker-icon-update', {
        avatar: p.avatar || '🧙',
        level: p.level || 1,
        name: p.name || 'YOU',
    });

    if (session.cachedPlayersList) {
        const currentCharId = session.currentCharacterId || session.currentlyPlayingCharacterId;
        const selfInCache = session.cachedPlayersList.find(player => player.id === currentCharId || player.isSelf);
        if (selfInCache && Number(selfInCache.level) !== Number(p.level)) {
            console.log(`[OPTIMISTIC] ⭐ Updating Admin UI level locally: ${selfInCache.level} -> ${p.level}`);
            selfInCache.level = p.level;
        }
    }

    updateDistrictHUD();
}

export function updateDistrictHUD() {
    const hud = document.getElementById('district-hud');
    if (!hud) return;

    const district = gameState.currentDistrict;

    if (district) {
        hud.classList.remove('hidden');
        document.getElementById('district-name').textContent = district.name;
        document.getElementById('district-king').textContent = district.kingName || 'No King';

        const taxVal = district.taxRate ? (district.taxRate * 100) + '%' : (district.rawTags?.tax || '5%');
        const taxEl = document.getElementById('district-tax');
        if (taxEl) taxEl.textContent = taxVal;

        const statusEl = document.getElementById('district-status');
        if (statusEl) {
            statusEl.textContent = '🛡️ Secure';
            statusEl.className = 'text-xs text-green-400';
        }

    } else {
        hud.classList.add('hidden');
    }
}

// Event Bus Subscriptions
bus.on('player:stats-changed', () => {
    updateHUD();
});

bus.on('combat:started', () => {
    updateHUD();
});

bus.on('combat:ended', () => {
    updateHUD();
});

