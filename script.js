// Universal Fabric website interactions and Discord sign-in.
const menuButton = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');

if (menuButton && nav) {
  menuButton.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menuButton.setAttribute('aria-expanded', String(open));
  });

  nav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      nav.classList.remove('open');
      menuButton.setAttribute('aria-expanded', 'false');
    });
  });
}

const year = document.querySelector('#year');
if (year) year.textContent = new Date().getFullYear();

const toast = document.querySelector('.toast');
function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(window.__ufToastTimer);
  window.__ufToastTimer = window.setTimeout(() => toast.classList.remove('show'), 3600);
}

document.querySelectorAll('[data-placeholder]').forEach((button) => {
  button.addEventListener('click', () => {
    showToast('Checkout is not connected yet. No payment has been taken.');
  });
});

// Only the publishable key belongs in browser code. Never place a Supabase
// secret/service-role key or the Discord client secret in this file.
const SUPABASE_URL = 'https://lqkpqmhlfpjljrvbfrtv.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_rf6y3iO5sgz6Eo-vLfshFQ_iN3L4kZx';

const loginButton = document.querySelector('#discord-login');
const accountState = document.querySelector('#account-state');
const accountName = document.querySelector('#account-name');
const accountAvatar = document.querySelector('#account-avatar');
const logoutButton = document.querySelector('#discord-logout');

if (window.supabase?.createClient && loginButton) {
  const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const redirectUrl = window.location.origin + window.location.pathname;

  function renderAccount(user) {
    if (user) {
      const metadata = user.user_metadata || {};
      const displayName = metadata.global_name || metadata.full_name || metadata.name || user.email || 'Discord member';
      loginButton.hidden = true;
      accountState.hidden = false;
      accountName.textContent = displayName;
      const avatar = metadata.avatar_url || metadata.picture;
      if (avatar) {
        accountAvatar.src = avatar;
        accountAvatar.hidden = false;
      } else {
        accountAvatar.removeAttribute('src');
        accountAvatar.hidden = true;
      }
    } else {
      loginButton.hidden = false;
      accountState.hidden = true;
      accountName.textContent = '';
      accountAvatar.removeAttribute('src');
    }
  }

  loginButton.addEventListener('click', async () => {
    loginButton.disabled = true;
    loginButton.textContent = 'Connecting…';
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'discord',
      options: {
        redirectTo: redirectUrl,
        scopes: 'identify email'
      }
    });

    if (error) {
      showToast('Discord sign-in could not start: ' + error.message);
      loginButton.disabled = false;
      loginButton.innerHTML = 'Sign in with Discord <span>↗</span>';
    }
  });

  logoutButton?.addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) showToast('Sign-out failed: ' + error.message);
    else showToast('You have been signed out.');
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    renderAccount(session?.user || null);
  });

  supabase.auth.getSession().then(({ data, error }) => {
    if (error) showToast('Could not restore your sign-in session.');
    renderAccount(data?.session?.user || null);
  });
} else if (loginButton) {
  loginButton.addEventListener('click', () => {
    showToast('Sign-in is temporarily unavailable. Please refresh and try again.');
  });
}
