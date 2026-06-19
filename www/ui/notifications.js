import { gameState } from '../player/index.js';
import { bus } from '../core/event-bus.js';

let eventLog = [];
const MAX_LOG_ENTRIES = 100;

export function addEventLog(message, type = 'info') {
    const timestamp = new Date().toLocaleTimeString('en-GB');
    const icons = {
        info: 'ℹ️', success: '✅', warning: '⚠️', error: '❌',
        move: '🚶', combat: '⚔️', item: '🎒', level: '⭐', gold: '💰'
    };

    eventLog.unshift({
        time: timestamp,
        message,
        type,
        icon: icons[type] || icons.info
    });

    if (eventLog.length > MAX_LOG_ENTRIES) {
        eventLog = eventLog.slice(0, MAX_LOG_ENTRIES);
    }

    if (typeof updateEventLogDisplay === 'function') {
        updateEventLogDisplay();
    }
}

export function showNotification(message, type = 'info') {
    bus.emit('ui:notify', { message, type });
    if (!gameState.settings.notifications) return;

    let container = document.getElementById('notifications') || document.getElementById('notification-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'notification-container';
        container.className = 'fixed top-4 left-1/2 -translate-x-1/2 z-[9999] flex flex-col items-center gap-2 pointer-events-none w-full max-w-sm px-4';
        document.body.appendChild(container);
    }

    const colors = { info: 'bg-blue-600', success: 'bg-green-600', warning: 'bg-yellow-600', error: 'bg-red-600' };
    const notification = document.createElement('div');
    notification.className = `notification px-4 py-2 rounded-lg text-white text-sm ${colors[type]} shadow-lg`;
    notification.textContent = message;

    container.appendChild(notification);
    setTimeout(() => notification.remove(), 3000);

    addEventLog(message, type);

    if (gameState.settings.vibration && 'vibrate' in navigator) {
        if (navigator.userActivation && navigator.userActivation.hasBeenActive) {
            try { navigator.vibrate(type === 'error' ? [50, 30, 50] : 50); } catch (e) { }
        }
    }
}

export function updateEventLogDisplay() {
    const content = document.getElementById('event-log-content');
    if (!content) return;

    const colors = {
        info: 'text-blue-400', success: 'text-green-400', warning: 'text-yellow-400',
        error: 'text-red-400', move: 'text-purple-400', combat: 'text-orange-400',
        item: 'text-cyan-400', level: 'text-yellow-300', gold: 'text-yellow-400'
    };

    content.innerHTML = eventLog.map(entry => {
        const color = colors[entry.type] || colors.info;
        return `<div class="flex gap-2 text-xs">
            <span class="text-gray-500">${entry.time}</span>
            <span class="${color}">${entry.icon} ${entry.message}</span>
        </div>`;
    }).join('');
}

export function toggleEventLog() {
    const panel = document.getElementById('event-log-panel');
    if (panel) panel.classList.toggle('hidden');
}

export function clearEventLog() {
    const content = document.getElementById('event-log-content');
    if (content) content.innerHTML = '';
}

// Delegated click handler for Event Log actions
document.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    if (action === 'toggle-event-log') {
        toggleEventLog();
    } else if (action === 'clear-event-log') {
        clearEventLog();
    }
});
