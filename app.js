const SUPABASE_URL = 'https://qjjzejagziqpjwqtnfes.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_SBeK9Dm1zvzPsl9H1kt8fg_6pFGf_LV';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const PAGE_SIZE = 30;

const state = {
  user: null,
  profile: null,
  authMode: 'login',
  activeTab: 'chats',
  chats: [],
  activeChatId: null,
  activePeer: null,
  messages: [],
  hasMoreMessages: false,
  loadingMore: false,
  realtimeChannel: null
};

const screens = {
  loader: document.getElementById('view-loader'),
  fatal: document.getElementById('view-fatal-error'),
  auth: document.getElementById('view-auth'),
  main: document.getElementById('view-main'),
  chat: document.getElementById('view-chat')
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

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

function formatShortTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}

function formatMessageTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function isUserOnline(lastSeen) {
  if (!lastSeen) return false;
  return (Date.now() - new Date(lastSeen).getTime()) < 5 * 60 * 1000;
}

// --- Авторизация ---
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

      if (!fullName) throw new Error('Введите ваше имя');
      if (!/^[a-z0-9_]{3,24}$/.test(username)) {
        throw new Error('Username должен содержать 3–24 символа: строчные латинские буквы, цифры или _');
      }

      const { data: existing } = await supabaseClient
        .from('profiles')
        .select('id')
        .eq('username', username)
        .maybeSingle();

      if (existing) throw new Error('Этот @username уже занят');

      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, username }
        }
      });

      if (error) throw error;
      if (!data.session) {
        throw new Error('Аккаунт создан, но в Supabase включено подтверждение email.');
      }

      state.user = data.user;
      await enterApp();
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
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

// --- Профиль ---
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

    supabaseClient
      .from('profiles')
      .update({ last_seen: new Date().toISOString() })
      .eq('id', state.user.id)
      .then(() => {});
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

// --- Поиск пользователей (Контакты) ---
const searchInput = document.getElementById('search-input');
const searchLoading = document.getElementById('search-loading');
const searchError = document.getElementById('search-error');
const searchEmpty = document.getElementById('search-empty');
const searchResults = document.getElementById('search-results');
let searchTimer = null;

async function performSearch(rawQuery) {
  const cleanQuery = rawQuery.trim().replace(/^@+/, '').toLowerCase();

  searchError.classList.add('hidden');
  searchResults.classList.add('hidden');

  if (cleanQuery.length < 2) {
    searchLoading.classList.add('hidden');
    document.getElementById('search-empty-title').textContent = 'Найти пользователя';
    document.getElementById('search-empty-desc').textContent = 'Введите минимум 2 символа @username собеседника.';
    searchEmpty.classList.remove('hidden');
    return;
  }

  searchEmpty.classList.add('hidden');
  searchLoading.classList.remove('hidden');

  try {
    const { data, error } = await supabaseClient
      .from('profiles')
      .select('id, username, full_name, last_seen')
      .ilike('username', `%${cleanQuery}%`)
      .neq('id', state.user.id)
      .limit(20);

    if (error) throw error;

    if (!data || data.length === 0) {
      document.getElementById('search-empty-title').textContent = 'Никого не найдено';
      document.getElementById('search-empty-desc').textContent = `По запросу @${cleanQuery} пользователей нет.`;
      searchEmpty.classList.remove('hidden');
      return;
    }

    renderSearchResults(data);
    searchResults.classList.remove('hidden');
  } catch (err) {
    document.getElementById('search-error-text').textContent = err.message || 'Не удалось выполнить поиск';
    searchError.classList.remove('hidden');
  } finally {
    searchLoading.classList.add('hidden');
  }
}

function renderSearchResults(users) {
  searchResults.innerHTML = '';
  users.forEach(u => {
    const item = document.createElement('div');
    item.className = 'list-item';

    const letter = (u.full_name || 'U').charAt(0).toUpperCase();
    const onlineHtml = isUserOnline(u.last_seen) ? '<span class="online-dot"></span>' : '';

    item.innerHTML = `
      <div class="avatar-wrap">
        <div class="avatar">${escapeHtml(letter)}</div>
        ${onlineHtml}
      </div>
      <div class="item-body">
        <div class="item-title">${escapeHtml(u.full_name)}</div>
        <div class="item-handle">@${escapeHtml(u.username)}</div>
      </div>
      <button type="button" class="btn btn-primary btn-sm">Написать</button>
    `;

    const btn = item.querySelector('button');
    btn.addEventListener('click', () => startDirectChat(u, btn));

    searchResults.appendChild(item);
  });
}

searchInput.addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => performSearch(e.target.value), 350);
});

document.getElementById('btn-retry-search').addEventListener('click', () => {
  performSearch(searchInput.value);
});

async function startDirectChat(peerUser, btnEl) {
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = '...';
  }

  try {
    const { data: chatId, error } = await supabaseClient.rpc('get_or_create_direct_chat', {
      target_user_id: peerUser.id
    });

    if (error) throw error;

    await loadChats(true);
    openChat(chatId, peerUser);
  } catch (err) {
    alert('Ошибка создания чата: ' + err.message);
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = 'Написать';
    }
  }
}

// --- Список чатов ---
async function loadChats(silent = false) {
  const chatsLoading = document.getElementById('chats-loading');
  const chatsError = document.getElementById('chats-error');
  const chatsEmpty = document.getElementById('chats-empty');
  const chatsList = document.getElementById('chats-list');

  if (!silent) {
    chatsLoading.classList.remove('hidden');
    chatsError.classList.add('hidden');
    chatsEmpty.classList.add('hidden');
    chatsList.classList.add('hidden');
  }

  try {
    const { data: myMemberships, error: memErr } = await supabaseClient
      .from('conversation_members')
      .select('conversation_id')
      .eq('user_id', state.user.id);

    if (memErr) throw memErr;

    if (!myMemberships || myMemberships.length === 0) {
      state.chats = [];
      chatsList.classList.add('hidden');
      chatsEmpty.classList.remove('hidden');
      return;
    }

    const chatIds = myMemberships.map(m => m.conversation_id);

    const [convRes, membersRes, msgsRes] = await Promise.all([
      supabaseClient
        .from('conversations')
        .select('id, updated_at')
        .in('id', chatIds)
        .order('updated_at', { ascending: false }),
      supabaseClient
        .from('conversation_members')
        .select('conversation_id, user_id, profiles(id, username, full_name, last_seen)')
        .in('conversation_id', chatIds)
        .neq('user_id', state.user.id),
      supabaseClient
        .from('messages')
        .select('conversation_id, content, created_at, sender_id')
        .in('conversation_id', chatIds)
        .order('created_at', { ascending: false })
        .limit(100)
    ]);

    if (convRes.error) throw convRes.error;
    if (membersRes.error) throw membersRes.error;
    if (msgsRes.error) throw msgsRes.error;

    const peerByChat = {};
    (membersRes.data || []).forEach(row => {
      if (row.profiles) {
        peerByChat[row.conversation_id] = row.profiles;
      }
    });

    const lastMsgByChat = {};
    (msgsRes.data || []).forEach(m => {
      if (!lastMsgByChat[m.conversation_id]) {
        lastMsgByChat[m.conversation_id] = m;
      }
    });

    state.chats = (convRes.data || []).map(c => ({
      id: c.id,
      updated_at: c.updated_at,
      peer: peerByChat[c.id] || { full_name: 'Пользователь', username: 'unknown' },
      lastMessage: lastMsgByChat[c.id] || null
    }));

    if (state.chats.length === 0) {
      chatsList.classList.add('hidden');
      chatsEmpty.classList.remove('hidden');
      return;
    }

    renderChats();
    chatsEmpty.classList.add('hidden');
    chatsList.classList.remove('hidden');
  } catch (err) {
    if (!silent) {
      document.getElementById('chats-error-text').textContent = err.message || 'Ошибка загрузки чатов';
      chatsError.classList.remove('hidden');
    }
  } finally {
    if (!silent) {
      chatsLoading.classList.add('hidden');
    }
  }
}

function renderChats() {
  const chatsList = document.getElementById('chats-list');
  chatsList.innerHTML = '';

  state.chats.forEach(chat => {
    const peer = chat.peer;
    const letter = (peer.full_name || 'U').charAt(0).toUpperCase();
    const onlineHtml = isUserOnline(peer.last_seen) ? '<span class="online-dot"></span>' : '';

    let previewText = `@${peer.username} • Нет сообщений`;
    let timeText = formatShortTime(chat.updated_at);

    if (chat.lastMessage) {
      const prefix = chat.lastMessage.sender_id === state.user.id ? 'Вы: ' : '';
      previewText = prefix + chat.lastMessage.content;
      timeText = formatShortTime(chat.lastMessage.created_at);
    }

    const item = document.createElement('div');
    item.className = 'list-item clickable';
    item.innerHTML = `
      <div class="avatar-wrap">
        <div class="avatar">${escapeHtml(letter)}</div>
        ${onlineHtml}
      </div>
      <div class="item-body">
        <div class="item-top">
          <div class="item-title">${escapeHtml(peer.full_name)}</div>
          <div class="item-time">${escapeHtml(timeText)}</div>
        </div>
        <div class="item-sub">${escapeHtml(previewText)}</div>
      </div>
    `;

    item.addEventListener('click', () => openChat(chat.id, peer));
    chatsList.appendChild(item);
  });
}

document.getElementById('btn-retry-chats').addEventListener('click', () => loadChats(false));

// --- Экран личного диалога и сообщения ---
const chatMessagesArea = document.getElementById('chat-messages-area');
const chatLoading = document.getElementById('chat-loading');
const chatError = document.getElementById('chat-error');
const chatEmpty = document.getElementById('chat-empty');
const btnLoadMore = document.getElementById('btn-load-more');
const messagesListEl = document.getElementById('messages-list');
const messageInput = document.getElementById('message-input');
const btnSendMessage = document.getElementById('btn-send-message');

async function openChat(chatId, peer) {
  state.activeChatId = chatId;
  state.activePeer = peer;
  state.messages = [];
  state.hasMoreMessages = false;

  const letter = (peer.full_name || 'U').charAt(0).toUpperCase();
  document.getElementById('chat-peer-avatar').textContent = letter;
  document.getElementById('chat-peer-name').textContent = peer.full_name;

  const online = isUserOnline(peer.last_seen);
  const dotEl = document.getElementById('chat-peer-online');
  const statusEl = document.getElementById('chat-peer-status');

  if (online) {
    dotEl.classList.remove('hidden');
    statusEl.textContent = `@${peer.username} • в сети`;
    statusEl.classList.add('is-online');
  } else {
    dotEl.classList.add('hidden');
    statusEl.textContent = `@${peer.username}`;
    statusEl.classList.remove('is-online');
  }

  messageInput.value = '';
  messageInput.style.height = 'auto';
  showScreen('chat');
  initIcons();

  await loadInitialMessages();
}

async function loadInitialMessages() {
  chatLoading.classList.remove('hidden');
  chatError.classList.add('hidden');
  chatEmpty.classList.add('hidden');
  btnLoadMore.classList.add('hidden');
  messagesListEl.classList.add('hidden');

  try {
    const { data, error } = await supabaseClient
      .from('messages')
      .select('id, conversation_id, sender_id, content, created_at')
      .eq('conversation_id', state.activeChatId)
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE + 1);

    if (error) throw error;

    const rows = data || [];
    state.hasMoreMessages = rows.length > PAGE_SIZE;
    const pageRows = state.hasMoreMessages ? rows.slice(0, PAGE_SIZE) : rows;
    state.messages = pageRows.reverse();

    renderMessages(true);
  } catch (err) {
    document.getElementById('chat-error-text').textContent = err.message || 'Ошибка загрузки сообщений';
    chatError.classList.remove('hidden');
  } finally {
    chatLoading.classList.add('hidden');
  }
}

async function loadOlderMessages() {
  if (state.loadingMore || !state.hasMoreMessages || state.messages.length === 0) return;

  state.loadingMore = true;
  btnLoadMore.disabled = true;
  btnLoadMore.textContent = 'Загрузка...';

  const oldestCreatedAt = state.messages[0].created_at;
  const prevScrollHeight = chatMessagesArea.scrollHeight;

  try {
    const { data, error } = await supabaseClient
      .from('messages')
      .select('id, conversation_id, sender_id, content, created_at')
      .eq('conversation_id', state.activeChatId)
      .lt('created_at', oldestCreatedAt)
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE + 1);

    if (error) throw error;

    const rows = data || [];
    state.hasMoreMessages = rows.length > PAGE_SIZE;
    const pageRows = state.hasMoreMessages ? rows.slice(0, PAGE_SIZE) : rows;
    const olderOrdered = pageRows.reverse();

    const existingIds = new Set(state.messages.map(m => m.id));
    const uniqueOlder = olderOrdered.filter(m => !existingIds.has(m.id));

    state.messages = [...uniqueOlder, ...state.messages];
    renderMessages(false);

    // Сохраняем позицию скролла после подгрузки старых сообщений
    chatMessagesArea.scrollTop = chatMessagesArea.scrollHeight - prevScrollHeight;
  } catch (err) {
    alert('Не удалось загрузить ранние сообщения: ' + err.message);
  } finally {
    state.loadingMore = false;
    btnLoadMore.disabled = false;
    btnLoadMore.textContent = 'Загрузить ранние сообщения';
  }
}

function renderMessages(scrollToBottom) {
  if (state.messages.length === 0) {
    messagesListEl.classList.add('hidden');
    btnLoadMore.classList.add('hidden');
    chatEmpty.classList.remove('hidden');
    return;
  }

  chatEmpty.classList.add('hidden');
  btnLoadMore.classList.toggle('hidden', !state.hasMoreMessages);
  messagesListEl.classList.remove('hidden');
  messagesListEl.innerHTML = '';

  state.messages.forEach(msg => {
    const isOwn = msg.sender_id === state.user.id;
    const row = document.createElement('div');
    row.c
