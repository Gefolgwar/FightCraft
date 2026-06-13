// auth/login.js — login page utilities
// The login page (login.html) is standalone HTML with inline Firebase auth.
// This module provides a programmatic API for navigation.

export const LOGIN_PATH = '../auth/login.html';

export function redirectToLogin() {
    window.location.href = LOGIN_PATH;
}
