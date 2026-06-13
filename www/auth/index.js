// auth/ module barrel — public API re-exports

export {
    initCharacterSelection,
    selectCharacter,
    loadCharactersList,
} from './character-selection.js';

export {
    LOGIN_PATH,
    redirectToLogin,
} from './login.js';
