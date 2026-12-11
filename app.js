const SUPABASE_URL = 'https://qjjzejagziqpjwqtnfes.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_SBeK9Dm1zvzPsl9H1kt8fg_6pFGf_LV';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const state = {
  user: null,
  profile: null,
  authMode: 'login',
  activeTab: 'chats'
};

// Элементы экранов
const screens = {
  loader: document.getElementById('view-loader'),
  fatal: document.getElementById('view-fatal-error'),
  auth: document.getElementById('view-auth'),
  main: document.getElementById('view-main')
};

function showScreen(name) {
  Object.values(screens).forEach(el => el.classList.remove('active'));
  screens[name].classList.add('active');
}

function initIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

// Переключение Вход / Регистрация
const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const registerFields = document.getElementById('register-fields');
const authSubmit = document.getElementById('auth-submit');
const authError = document.getElementById('auth-error');

function setAuthMode(mode) {
  state.authMode = mode;
  authError.classList.add('hidden');
  if (mode === 'login') {
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    registerFields.classList.add('hidden');
    authSubmit.textContent = 'Войти';
  } else {
    tabRegister.classList.add('active');
    tabLogin.classList.remove('active');
    registerFields.classList.remove('hidden');
    authSubmit.textContent = 'Создать аккаунт';
  }
}

tabLogin.addEventListener('click', () => setAuthMode('login'));
tabRegister.addEventListener('click', () => setAuthMode('register'));

// Обработка формы входа/регистрации
document.getElementById('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.classList.add('hidden');

  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;

  authSubmit.disabled = true;
  authSubmit.textContent = 'Подождите...';

  try {
    if (state.authMode === 'register') {
      const fullName = document.getElementById('auth-fullname').value.trim();
      const username = document.getElementById('auth-username').value.trim().toLowerCase();

      if (!fullName) {
        throw new Error('Введите ваше имя');
      }
      if (!/^[a-z0-9_]{3,24}$/.test(username)) {
        throw new Error('Username должен содержать 3–24 символа: строчные латинские буквы, цифры или _');
      }

      // Проверяем, не занят ли username
      const { data: existing } = await supabaseClient
        .from('profiles')
        .select('id')
        .eq('username', username)
        .maybeSingle();

      if (existing) {
        throw new Error('Этот @username уже занят');
      }

      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            username: username
          }
        }
      });

      if (error) throw error;
      if (!data.session) {
        throw new Error('Аккаунт создан, но требуется подтверждение email в настройках Supabase.');
      }

      state.user = data.user;
      await enterApp();
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;
      state.user = data.user;
      await enterApp();
    }
  } catch (err) {
    authError.textContent = translateError(err.message);
    authError.classList.remove('hidden');
  } finally {
    authSubmit.disabled = false;
    authSubmit.textContent = state.authMode === 'login' ? 'Войти' : 'Создать аккаунт';
  }
});

function translateError(msg) {
  if (!msg) return 'Произошла ошибка';
  if (msg.includes('Invalid login credentials')) return 'Неверный email или пароль';
  if (msg.includes('User already registered')) return 'Пользователь с таким email уже зарегистрирован';
  if (msg.includes('Password should be at least')) return 'Пароль должен быть не короче 6 символов';
  return msg;
}

// Загрузка профиля
async function loadProfile() {
  const settingsLoading = document.getElementById('settings-loading');
  const settingsError = document.getElementById('settings-error');
  const settingsContent = document.getElementById('settings-content');

  settingsLoading.classList.remove('hidden');
  settingsError.classList.add('hidden');
  settingsContent.classList.add('hidden');

  try {
    const { data, error } = await supabaseClient
      .from('profiles')
      .select('*')
      .eq('id', state.user.id)
      .single();

    if (error) throw error;

    state.profile = data;
    renderProfile();
    settingsContent.classList.remove('hidden');
  } catch (err) {
    document.getElementById('settings-error-text').textContent = err.message || 'Ошибка загрузки профиля';
    settingsError.classList.remove('hidden');
  } finally {
    settingsLoading.classList.add('hidden');
  }
}

function renderProfile() {
  if (!state.profile) return;
  const letter = (state.profile.full_name || 'U').charAt(0).toUpperCase();
  document.getElementById('profile-avatar').textContent = letter;
  document.getElementById('profile-display-name').textContent = state.profile.full_name;
  document.getElementById('profile-display-username').textContent = '@' + state.profile.username;
  document.getElementById('settings-fullname').value = state.profile.full_name;
}

document.getElementById('btn-retry-profile').addEventListener('click', loadProfile);

// Сохранение нового имени
document.getElementById('profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('settings-fullname');
  const btn = document.getElementById('btn-save-profile');
  const msg = document.getElementById('profile-msg');
  const newName = input.value.trim();

  if (!newName) return;

  btn.disabled = true;
  msg.classList.add('hidden');

  try {
    const { data, error } = await supabaseClient
      .from('profiles')
      .update({ full_name: newName })
      .eq('id', state.user.id)
      .select()
      .single();

    if (error) throw error;

    state.profile = data;
    renderProfile();
    msg.textContent = 'Имя обновлено';
    msg.classList.remove('hidden');
    setTimeout(() => msg.classList.add('hidden'), 2500);
  } catch (err) {
    alert('Ошибка сохранения: ' + err.message);
  } finally {
    btn.disabled = false;
  }
});

// Выход
document.getElementById('btn-logout').addEventListener('click', async () => {
  await supabaseClient.auth.signOut();
  state.user = null;
  state.profile = null;
  document.getElementById('auth-form').reset();
  setAuthMode('login');
  showScreen('auth');
});

// Нижняя навигация
const tabTitles = {
  chats: 'Чаты',
  contacts: 'Контакты',
  settings: 'Настройки'
};

document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.target;
    state.activeTab = target;

    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    document.getElementById('tab-' + target).classList.add('active');

    document.getElementById('topbar-title').textContent = tabTitles[target];
  });
});

async function enterApp() {
  showScreen('main');
  await loadProfile();
}

// Инициализация приложения
async function initApp() {
  initIcons();
  showScreen('loader');

  try {
    if (!SUPABASE_URL.startsWith('http')) {
      throw new Error('Укажите SUPABASE_URL и SUPABASE_ANON_KEY в начале файла app.js');
    }

    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;

    if (data.session && data.session.user) {
      state.user = data.session.user;
      await enterApp();
    } else {
      showScreen('auth');
    }
  } catch (err) {
    document.getElementById('fatal-error-text').textContent = err.message;
    showScreen('fatal');
  }
}

document.getElementById('btn-fatal-retry').addEventListener('click', initApp);

initApp();
ф
