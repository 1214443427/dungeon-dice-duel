// Landing modal: mode selection, lobby create/join, and the auth forms.
// Game-flow side effects are delegated to the handlers passed to setupLanding.

const landingOverlay = document.querySelector('#landing-overlay');
const landingGreeting = document.querySelector('#landing-greeting');
const landingViews = document.querySelectorAll('.landing-view');
const landingAccountGuest = document.querySelector('#landing-account-guest');
const landingAccountUser = document.querySelector('#landing-account-user');
const landingLogoutBtn = document.querySelector('#landing-logout-btn');
const singlePlayerBtn = document.querySelector('#single-player-btn');
const multiplayerBtn = document.querySelector('#multiplayer-btn');
const createLobbyBtn = document.querySelector('#create-lobby-btn');
const joinLobbyBtn = document.querySelector('#join-lobby-btn');
const homeStatus = document.querySelector('#home-status');
const createMatchStatus = document.querySelector('#create-match-status');
const joinForm = document.querySelector('#join-form');
const inviteCodeInput = document.querySelector('#invite-code');
const joinStatus = document.querySelector('#join-status');
const modalLoginForm = document.querySelector('#modal-login-form');
const modalLoginStatus = document.querySelector('#modal-login-status');
const modalRegisterForm = document.querySelector('#modal-register-form');
const modalRegisterStatus = document.querySelector('#modal-register-status');
const inviteCodeDisplay = document.querySelector('#invite-code-display');
const inviteStatus = document.querySelector('#invite-status');
const copyInviteBtn = document.querySelector('#copy-invite-btn');

export function showLandingView(view) {
  landingViews.forEach((section) => {
    section.classList.toggle('is-hidden', section.dataset.view !== view);
  });
  if (view === 'join') inviteCodeInput?.focus();
}

export function openOverlay() {
  if (!landingOverlay) return;
  landingOverlay.classList.add('is-open');
  landingOverlay.setAttribute('aria-hidden', 'false');
  showLandingView('home');
}

export function closeOverlay() {
  if (!landingOverlay) return;
  landingOverlay.classList.remove('is-open');
  landingOverlay.setAttribute('aria-hidden', 'true');
}

export function setInviteStatus(text) {
  if (inviteStatus) inviteStatus.textContent = text;
}

export function showInviteCode(code) {
  inviteCodeDisplay.textContent = code || '------';
  setInviteStatus('Waiting for an opponent to join…');
  showLandingView('invite');
}

export function reflectAuthState(name) {
  const loggedIn = Boolean(name);
  if (landingGreeting) {
    landingGreeting.textContent = loggedIn
      ? `Welcome back, ${name}! Ready to duel?`
      : 'Roll the dice. Battle for glory.';
  }
  landingAccountGuest?.classList.toggle('is-hidden', loggedIn);
  landingAccountUser?.classList.toggle('is-hidden', !loggedIn);
}

/**
 * Wire up the modal. Handlers: { onSinglePlayer, onCreateLobby, onJoinLobby, onLogout }.
 * Each may throw — errors land in the relevant status line.
 */
export function setupLanding({ onSinglePlayer, onCreateLobby, onJoinLobby, onLogout }) {
  // Back / account navigation buttons inside the modal.
  landingOverlay?.addEventListener('click', (e) => {
    const navButton = e.target.closest('[data-go]');
    if (!navButton || !landingOverlay.contains(navButton)) return;
    showLandingView(navButton.dataset.go);
  });

  singlePlayerBtn?.addEventListener('click', async () => {
    singlePlayerBtn.disabled = true;
    if (homeStatus) homeStatus.textContent = 'Starting game...';
    try {
      await onSinglePlayer();
      if (homeStatus) homeStatus.textContent = '';
    } catch (error) {
      if (homeStatus) homeStatus.textContent = error.message;
    } finally {
      singlePlayerBtn.disabled = false;
    }
  });

  multiplayerBtn?.addEventListener('click', () => {
    if (homeStatus) homeStatus.textContent = '';
    if (createMatchStatus) createMatchStatus.textContent = '';
    showLandingView('multi');
  });

  createLobbyBtn?.addEventListener('click', async () => {
    createLobbyBtn.disabled = true;
    if (joinLobbyBtn) joinLobbyBtn.disabled = true;
    createMatchStatus.textContent = 'Creating lobby...';
    try {
      await onCreateLobby();
      createMatchStatus.textContent = '';
    } catch (error) {
      createMatchStatus.textContent = error.message;
    } finally {
      createLobbyBtn.disabled = false;
      if (joinLobbyBtn) joinLobbyBtn.disabled = false;
    }
  });

  joinLobbyBtn?.addEventListener('click', () => {
    joinStatus.textContent = '';
    showLandingView('join');
  });

  joinForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = inviteCodeInput.value.trim().toUpperCase();
    if (!code) return;

    const submitBtn = joinForm.querySelector('button');
    submitBtn.disabled = true;
    joinStatus.textContent = 'Joining match...';

    try {
      await onJoinLobby(code);
      joinStatus.textContent = '';
    } catch (error) {
      joinStatus.textContent = error.message;
    } finally {
      submitBtn.disabled = false;
    }
  });

  copyInviteBtn?.addEventListener('click', async () => {
    const code = inviteCodeDisplay.textContent?.trim();
    if (!code || code === '------') return;
    try {
      await navigator.clipboard.writeText(code);
      copyInviteBtn.textContent = 'Copied!';
      setTimeout(() => { copyInviteBtn.textContent = 'Copy code'; }, 1500);
    } catch {
      copyInviteBtn.textContent = 'Press Ctrl+C to copy';
    }
  });

  landingLogoutBtn?.addEventListener('click', onLogout);

  modalLoginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.querySelector('#modal-login-username').value.trim();
    const password = document.querySelector('#modal-login-password').value.trim();
    const submitBtn = modalLoginForm.querySelector('button');

    modalLoginStatus.textContent = '';
    submitBtn.disabled = true;

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        window.location.reload();
      } else {
        modalLoginStatus.textContent = data.message || 'Login failed. Please try again.';
        submitBtn.disabled = false;
      }
    } catch (error) {
      modalLoginStatus.textContent = 'Unable to connect. Please try again.';
      submitBtn.disabled = false;
    }
  });

  modalRegisterForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.querySelector('#modal-register-name').value.trim();
    const username = document.querySelector('#modal-register-username').value.trim();
    const password = document.querySelector('#modal-register-password').value.trim();
    const submitBtn = modalRegisterForm.querySelector('button');

    modalRegisterStatus.textContent = '';
    submitBtn.disabled = true;

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name, username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        window.location.reload();
      } else {
        modalRegisterStatus.textContent = data.message || 'Registration failed. Please try again.';
        submitBtn.disabled = false;
      }
    } catch (error) {
      modalRegisterStatus.textContent = 'Unable to connect. Please try again.';
      submitBtn.disabled = false;
    }
  });
}
