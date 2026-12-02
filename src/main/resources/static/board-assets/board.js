'use strict';
// BoardController의 REST API와 동일한 경로. Spring Boot에서 같은 origin으로 요청합니다.
const API = '/api/boards';
const $ = id => document.getElementById(id);
const state = { page: 1, size: 10, keyword: '', current: null, editing: false, busy: false, sequence: 0, authMode: 'login', authBusy: false, returnTo: '#list', comments: null, commentBusy: false };
const SESSION_KEY = 'board.session';
let session = null;
try { session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (_) { /* 저장소 사용 불가 */ }
let authEpoch = 0;
let refreshFlight = null;

function activeSession() {
  if (session && (!session.accessToken || !session.nickname || !Number.isFinite(session.expiresAt) ||
      (session.expiresAt <= Date.now() && !session.refreshToken))) clearSession();
  return session;
}
function clearSession() {
  authEpoch++;
  session = null;
  try { sessionStorage.removeItem(SESSION_KEY); } catch (_) {}
  renderAuth();
}
function saveSession(data, refreshing = false) {
  if (typeof data?.accessToken !== 'string' || !data.accessToken ||
      typeof data.refreshToken !== 'string' || !data.refreshToken ||
      typeof data.nickname !== 'string' || !Number.isFinite(data.expiresIn) ||
      data.expiresIn <= 0) throw new Error('로그인 응답 형식이 올바르지 않습니다.');
  if (!refreshing) authEpoch++;
  session = { accessToken: data.accessToken, refreshToken: data.refreshToken, nickname: data.nickname,
    username: data.username, expiresAt: Date.now() + data.expiresIn * 1000 };
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (_) {}
  renderAuth();
}
function renderAuth() {
  const loggedIn = !!session;
  $('auth-user').hidden = !loggedIn;
  $('auth-user').textContent = loggedIn ? session.nickname + ' 님' : '';
  $('login-link').hidden = loggedIn;
  $('signup-link').hidden = loggedIn;
  $('logout-link').hidden = !loggedIn;
  const own = loggedIn && state.current && state.current.writer === session.nickname;
  $('edit-post').hidden = !own;
  $('delete-post').hidden = !own;
  $('comment-form').hidden = !loggedIn || !state.current;
  $('comment-login').hidden = loggedIn || !state.current;
  $('save-comment').disabled = state.commentBusy;
  if (state.current && Array.isArray(state.comments)) renderComments();
}
function requireLogin(target = '#list') {
  if (activeSession()) return true;
  state.returnTo = target;
  navigate('#login');
  notice('로그인이 필요한 기능입니다.');
  return false;
}

async function refreshSession() {
  const old = activeSession();
  const epoch = authEpoch;
  if (!old?.refreshToken) {
    if (old) clearSession();
    throw new Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
  }
  // 동시에 여러 요청이 만료되어도 Refresh Token은 한 번만 사용한다.
  if (refreshFlight?.epoch === epoch) return refreshFlight.promise;
  const flight = { epoch, promise: null };
  refreshFlight = flight;
  flight.promise = (async () => {
    try {
      const data = await request('/refresh', {
        method: 'POST', body: JSON.stringify({ refreshToken: old.refreshToken })
      }, '/api/auth');
      if (authEpoch !== epoch || session !== old) throw new Error('로그인 상태가 변경되었습니다.');
      saveSession(data, true);
      return session;
    } catch (error) {
      if (authEpoch === epoch && session === old && [400, 401, 403].includes(error.status)) {
        clearSession();
        throw new Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
      }
      throw error;
    } finally {
      if (refreshFlight === flight) refreshFlight = null;
    }
  })();
  return flight.promise;
}

async function request(path = '', options = {}, base = API) {
  const method = (options.method || 'GET').toUpperCase();
  const protectedRequest = (base === API && method !== 'GET') ||
    base === '/api/comments' || base === '/uploads/';
  const epoch = authEpoch;
  let auth = protectedRequest ? activeSession() : null;
  if (protectedRequest) {
    if (!auth) throw new Error('로그인이 필요합니다. 다시 로그인해 주세요.');
    if (auth.expiresAt <= Date.now()) auth = await refreshSession();
    if (authEpoch !== epoch) throw new Error('로그인 상태가 변경되었습니다.');
  }
  const { responseType, headers: extraHeaders, ...fetchOptions } = options;
  const send = async token => {
    const headers = new Headers(extraHeaders || {});
    headers.set('Accept', responseType === 'blob' ? '*/*' : 'application/json');
    if (options.body instanceof FormData) headers.delete('Content-Type');
    else if (options.body != null && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', 'Bearer ' + token.accessToken);
    try {
      return await fetch(base + path, { ...fetchOptions, headers });
    } catch (_) {
      throw new Error('서버에 연결할 수 없습니다. Spring Boot 실행 상태를 확인하세요.');
    }
  };
  let response = await send(auth);
  // 만료 등으로 401을 받은 인증 요청만 새 토큰으로 한 번 재시도한다.
  if (protectedRequest && response.status === 401 && authEpoch === epoch) {
    if (session && session !== auth && session.expiresAt > Date.now()) auth = session;
    else auth = await refreshSession();
    if (authEpoch !== epoch) throw new Error('로그인 상태가 변경되었습니다.');
    response = await send(auth);
    if (response.status === 401 && authEpoch === epoch && session === auth) clearSession();
  }
  if (protectedRequest && authEpoch !== epoch) throw new Error('로그인 상태가 변경되었습니다.');
  if (response.ok && responseType === 'blob') return response.blob();
  if (response.status === 204 || (response.status === 201 && base === '/api/auth')) return null;
  let data = null;
  try { data = await response.json(); } catch (_) { /* JSON이 아닌 응답 처리 */ }
  if (!response.ok) {
    const details = Array.isArray(data?.errors) ? data.errors.join('\n') : '';
    const error = new Error([data?.message || ('요청에 실패했습니다. (HTTP ' + response.status + ')'), details].filter(Boolean).join('\n'));
    error.status = response.status;
    throw error;
  }
  if (data === null) throw new Error('서버 응답 형식이 올바르지 않습니다.');
  return data;
}
function show(view) {
  ['list', 'detail', 'form', 'auth'].forEach(name => { $(`${name}-view`).hidden = name !== view; });
  $('notice').hidden = true;
}
function notice(message, error = false) {
  $('notice').textContent = message; $('notice').classList.toggle('error', error); $('notice').hidden = false;
}
function dateText(value, time = false) {
  if (!value) return '—';
  // LocalDateTime은 시간대가 없는 서버의 날짜/시간 문자열입니다.
  const date = String(value).replace('T', ' ');
  return date.slice(0, time ? 16 : 10).replaceAll('-', '.');
}
function cell(row, value) {
  const td = document.createElement('td'); td.textContent = value ?? '—'; row.append(td); return td;
}
function empty(message) {
  const row = document.createElement('tr'); const td = cell(row, message); td.colSpan = 5; td.className = 'empty'; $('rows').replaceChildren(row);
}
function renderRows(items) {
  if (!items.length) { empty(state.keyword ? '검색 결과가 없습니다.' : '아직 게시글이 없습니다. 첫 글을 작성해 보세요.'); return; }
  const fragment = document.createDocumentFragment();
  items.forEach(board => {
    const row = document.createElement('tr'); cell(row, board.id);
    const title = cell(row, ''); const link = document.createElement('a');
    link.className = 'post-link'; link.href = `#post/${encodeURIComponent(board.id)}`; link.textContent = board.title; title.append(link);
    cell(row, board.writer); cell(row, dateText(board.createdAt)); cell(row, board.viewCount); fragment.append(row);
  });
  $('rows').replaceChildren(fragment);
}
function renderPages(result) {
  const total = Math.max(0, Number(result.totalPages) || 0); const page = Number(result.page) || 1;
  const nav = $('pages'); nav.replaceChildren();
  const add = (label, target, disabled = false, current = false) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'page-button'; button.textContent = label; button.disabled = disabled;
    if (current) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => { if (target !== state.page) loadList(target); }); nav.append(button);
  };
  if (total > 0) {
    add('‹', page - 1, page <= 1);
    const start = Math.max(1, Math.min(page - 2, total - 4)); const end = Math.min(total, start + 4);
    for (let i = start; i <= end; i++) add(String(i), i, i === page, i === page);
    add('›', page + 1, page >= total);
  }
  $('page-info').textContent = total ? `${page} / ${total} 페이지` : '0 페이지';
}
async function loadList(page = state.page, message = '') {
  const seq = ++state.sequence; state.page = page; show('list');
  $('keyword').value = state.keyword; $('page-size').value = String(state.size); $('reset-search').hidden = !state.keyword;
  $('count').textContent = '게시글을 불러오는 중'; $('pages').replaceChildren(); $('page-info').textContent = ''; empty('불러오는 중…');
  try {
    const params = new URLSearchParams({ page: String(page), size: String(state.size) });
    if (state.keyword) params.set('keyword', state.keyword);
    const data = await request(`?${params}`); if (seq !== state.sequence) return;
    if (!Array.isArray(data.content)) throw new Error('목록 응답 형식이 올바르지 않습니다.');
    if (page > Math.max(1, data.totalPages)) { await loadList(Math.max(1, data.totalPages), message); return; }
    state.page = data.page; $('count').textContent = `전체 ${Number(data.totalElements).toLocaleString('ko-KR')}개${state.keyword ? ' · 검색 결과' : ''}`;
    renderRows(data.content); renderPages(data); if (message) notice(message);
  } catch (error) { if (seq === state.sequence) { $('count').textContent = '목록 조회 실패'; empty('게시글 목록을 표시할 수 없습니다.'); notice(error.message, true); } }
}
function renderDetail(board) {
  state.current = board; show('detail'); $('detail-id').textContent = `#${board.id}`;
  $('detail-title').textContent = board.title; $('detail-writer').textContent = `작성자 ${board.writer}`;
  $('detail-date').textContent = `작성일 ${dateText(board.createdAt, true)}`; $('detail-views').textContent = `조회 ${board.viewCount ?? 0}`;
  $('detail-updated').textContent = board.updatedAt && board.updatedAt !== board.createdAt ? `수정 ${dateText(board.updatedAt, true)}` : '';
  $('detail-content').textContent = board.content; $('edit-post').disabled = false; $('delete-post').disabled = false;
  renderAttachments(board.attachments);
  $('comment-section').hidden = false;
  $('comment-content').value = ''; updateCommentLength();
  state.comments = null; activeSession(); renderAuth();
  loadComments(board.id, state.sequence);
}
async function loadDetail(id) {
  const seq = ++state.sequence; state.current = null; state.comments = null; show('detail');
  $('comment-section').hidden = true; $('attachment-section').hidden = true;
  $('detail-id').textContent = `#${id}`; $('detail-title').textContent = '불러오는 중…';
  ['detail-writer', 'detail-date', 'detail-views', 'detail-updated', 'detail-content'].forEach(key => $(key).textContent = '');
  $('edit-post').disabled = true; $('delete-post').disabled = true; renderAuth();
  try { const board = await request(`/${encodeURIComponent(id)}`); if (seq === state.sequence) renderDetail(board); }
  catch (error) { if (seq === state.sequence) { $('detail-title').textContent = '게시글을 불러올 수 없습니다.'; notice(error.message, true); } }
}
function openForm(editing) {
  if (!requireLogin(editing && state.current ? '#post/' + state.current.id : '#new')) return;
  if (editing && (!state.current || state.current.writer !== session.nickname)) return;
  ++state.sequence; state.editing = editing; show('form'); $('form-error').hidden = true;
  const board = editing ? state.current : null;
  $('form-heading').textContent = editing ? '게시글 수정' : '게시글 작성';
  $('form-description').textContent = editing ? '제목과 내용을 수정할 수 있습니다.' : '새로운 이야기를 등록해 보세요.';
  $('title').value = board?.title ?? ''; $('writer').value = board?.writer ?? session.nickname; $('content').value = board?.content ?? '';
  $('attachment-field').hidden = editing;
  $('post-files').value = ''; renderSelectedFiles();
  $('save-post').textContent = editing ? '수정하기' : '등록하기'; updateLength(); $('title').focus();
}
function updateLength() { $('title-length').textContent = `${$('title').value.length} / 200`; }
function navigate(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
function goList() { navigate('#list'); }
function route() {
  const hash = location.hash;
  if (hash === '#login' || hash === '#signup') { openAuth(hash === '#signup'); return; }
  if (hash === '#new') { openForm(false); return; }
  const match = /^#post\/(\d+)$/.exec(hash);
  if (match) { loadDetail(match[1]); return; }
  loadList();
}
$('search-form').addEventListener('submit', event => { event.preventDefault(); state.keyword = $('keyword').value.trim(); loadList(1); });
$('reset-search').addEventListener('click', () => { state.keyword = ''; loadList(1); });
$('page-size').addEventListener('change', () => { state.size = Number($('page-size').value); loadList(1); });
$('new-post').addEventListener('click', () => navigate('#new'));
document.querySelectorAll('[data-list]').forEach(button => button.addEventListener('click', goList));
$('edit-post').addEventListener('click', () => { if (state.current && !state.busy) openForm(true); });
function cancelForm() { if (state.busy) return; if (state.editing && state.current) renderDetail(state.current); else goList(); }
$('cancel-post').addEventListener('click', cancelForm); $('form-back').addEventListener('click', cancelForm);
$('title').addEventListener('input', updateLength);
$('post-form').addEventListener('submit', async event => {
  event.preventDefault(); if (state.busy) return; $('form-error').hidden = true;
  const title = $('title').value.trim(); const content = $('content').value;
  if (!title || !content.trim()) { $('form-error').textContent = '필수 항목을 입력하세요.'; $('form-error').hidden = false; return; }
  const editing = state.editing; const id = state.current?.id; const seq = state.sequence;
  state.busy = true; $('save-post').disabled = true;
  try {
    const payload = { title, content };
    let body = JSON.stringify(payload);
    if (!editing) {
      const files = Array.from($('post-files').files);
      validateFiles(files);
      body = new FormData();
      body.append('board', new Blob([JSON.stringify(payload)], { type: 'application/json' }));
      for (const file of files) body.append('files', file);
    }
    const result = await request(editing ? `/${encodeURIComponent(id)}` : '', { method: editing ? 'PUT' : 'POST', body });
    if (seq !== state.sequence) return;
    if (editing) { renderDetail({ ...result, attachments: state.current?.attachments }); notice('게시글을 수정했습니다.'); }
    else { state.page = 1; state.keyword = ''; if (result?.id == null) throw new Error('게시글 ID를 받지 못했습니다. 서버 저장 상태를 확인하세요.'); navigate('#post/' + result.id); }
  } catch (error) { if (seq === state.sequence) { $('form-error').textContent = error.message; $('form-error').hidden = false; } }
  finally { state.busy = false; $('save-post').disabled = false; }
});
$('delete-post').addEventListener('click', async () => {
  if (!state.current || state.busy || !requireLogin('#post/' + state.current.id) || state.current.writer !== session.nickname || !confirm('게시글을 삭제할까요? 삭제한 글은 복구할 수 없습니다.')) return;
  const id = state.current.id; const seq = state.sequence; state.busy = true; $('delete-post').disabled = true; $('edit-post').disabled = true;
  try { await request(`/${encodeURIComponent(id)}`, { method: 'DELETE' }); if (seq === state.sequence) { state.current = null; goList(); } }
  catch (error) { if (seq === state.sequence) { notice(error.message, true); $('delete-post').disabled = false; $('edit-post').disabled = false; } }
  finally { state.busy = false; }
});
function openAuth(signup) {
  ++state.sequence;
  state.authMode = signup ? 'signup' : 'login';
  show('auth');
  $('auth-form').reset();
  $('auth-error').hidden = true;
  $('auth-heading').textContent = signup ? '회원가입' : '로그인';
  $('auth-description').textContent = signup ? '아이디와 닉네임으로 계정을 만드세요.' : '게시글을 작성하려면 로그인하세요.';
  $('auth-nickname-field').hidden = !signup;
  $('auth-nickname').required = signup;
  $('auth-username').pattern = signup ? '[a-zA-Z0-9]{4,20}' : '.*';
  $('auth-password').minLength = signup ? 4 : 1;
  $('auth-password').autocomplete = signup ? 'new-password' : 'current-password';
  $('auth-submit').textContent = signup ? '가입하기' : '로그인';
  $('auth-switch').textContent = signup ? '이미 계정이 있나요? 로그인' : '계정이 없나요? 회원가입';
}
$('login-link').addEventListener('click', () => { state.returnTo = '#list'; navigate('#login'); });
$('signup-link').addEventListener('click', () => { state.returnTo = '#list'; navigate('#signup'); });
$('auth-switch').addEventListener('click', () => navigate(state.authMode === 'signup' ? '#login' : '#signup'));
$('logout-link').addEventListener('click', () => {
  if (state.busy || state.authBusy) return;
  clearSession();
  goList();
});
$('auth-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (state.authBusy) return;
  const signup = state.authMode === 'signup';
  const seq = state.sequence;
  const username = $('auth-username').value.trim();
  const password = $('auth-password').value;
  const nickname = $('auth-nickname').value.trim();
  $('auth-error').hidden = true;
  state.authBusy = true;
  $('auth-submit').disabled = true;
  try {
    if (signup) {
      await request('/signup', { method: 'POST', body: JSON.stringify({ username, password, nickname }) }, '/api/auth');
      if (seq !== state.sequence) return;
      history.replaceState(null, '', '#login');
      openAuth(false);
      $('auth-username').value = username;
      notice('회원가입이 완료되었습니다. 로그인해 주세요.');
    } else {
      const data = await request('/login', { method: 'POST', body: JSON.stringify({ username, password }) }, '/api/auth');
      if (seq !== state.sequence) return;
      saveSession(data);
      $('auth-form').reset();
      const target = state.returnTo || '#list';
      state.returnTo = '#list';
      navigate(target);
    }
  } catch (error) {
    if (seq === state.sequence) {
      $('auth-error').textContent = error.message;
      $('auth-error').hidden = false;
    }
  } finally {
    state.authBusy = false;
    $('auth-submit').disabled = false;
  }
});

function fileSize(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size < 0) return '—';
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  return (size / (1024 * 1024)).toFixed(1) + ' MB';
}
function validateFiles(files) {
  const mb = 1024 * 1024;
  if (files.some(file => file.size > 10 * mb)) throw new Error('파일당 최대 10MB까지 업로드할 수 있습니다.');
  if (files.reduce((sum, file) => sum + file.size, 0) >= 30 * mb) throw new Error('전체 요청은 30MB 미만이어야 합니다.');
}
function renderSelectedFiles() {
  const list = $('selected-files');
  list.replaceChildren();
  for (const file of $('post-files').files) {
    const item = document.createElement('li');
    item.textContent = file.name + ' (' + fileSize(file.size) + ')';
    list.append(item);
  }
}
function renderAttachments(attachments) {
  const list = $('attachment-list');
  const items = Array.isArray(attachments) ? attachments : [];
  list.replaceChildren();
  $('attachment-error').hidden = true;
  $('attachment-section').hidden = !items.length;
  for (const file of items) {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = (file.originalName || '첨부파일') + ' (' + fileSize(file.fileSize) + ')';
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'secondary'; button.textContent = '다운로드';
    button.addEventListener('click', () => downloadAttachment(file, button));
    item.append(label, button); list.append(item);
  }
}
async function downloadAttachment(file, button) {
  if (!state.current || !requireLogin('#post/' + state.current.id)) return;
  const seq = state.sequence;
  const path = String(file.filePath || '');
  const name = path.startsWith('/uploads/') ? path.slice('/uploads/'.length) : '';
  $('attachment-error').hidden = true;
  button.disabled = true;
  try {
    // 서버가 발급한 uploads 경로만 요청하며 파일은 새 탭에서 실행하지 않고 다운로드한다.
    if (!name || name === '.' || name === '..' || /[\/\\]/.test(name)) throw new Error('첨부파일 경로가 올바르지 않습니다.');
    const blob = await request(encodeURIComponent(name), { responseType: 'blob' }, '/uploads/');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = file.originalName || 'attachment';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    if (seq === state.sequence) {
      $('attachment-error').textContent = error.message; $('attachment-error').hidden = false;
    }
  } finally { button.disabled = false; }
}
function updateCommentLength() {
  $('comment-length').textContent = $('comment-content').value.length + ' / 1000';
}
function renderComments() {
  const list = $('comment-list');
  list.replaceChildren();
  if (!Array.isArray(state.comments)) { $('comment-count').textContent = ''; list.textContent = '댓글을 불러오는 중…'; return; }
  $('comment-count').textContent = '(' + state.comments.length + ')';
  if (!state.comments.length) { list.textContent = '아직 댓글이 없습니다.'; return; }
  for (const comment of state.comments) {
    const item = document.createElement('article'); item.className = 'comment-item';
    const header = document.createElement('div'); header.className = 'comment-meta';
    const author = document.createElement('strong'); author.textContent = comment.writer || '—';
    const date = document.createElement('span'); date.textContent = dateText(comment.createdAt, true);
    header.append(author, date);
    if (session && comment.writer === session.nickname) {
      const del = document.createElement('button'); del.type = 'button'; del.className = 'danger comment-delete'; del.textContent = '삭제';
      del.disabled = state.commentBusy;
      del.addEventListener('click', () => deleteComment(comment.id)); header.append(del);
    }
    const content = document.createElement('p'); content.className = 'comment-content'; content.textContent = comment.content;
    item.append(header, content); list.append(item);
  }
}
function commentError(message) {
  $('comment-error').textContent = message; $('comment-error').hidden = !message;
}
async function loadComments(id, seq = state.sequence) {
  state.comments = null; renderComments(); commentError('');
  try {
    const comments = await request('/' + encodeURIComponent(id) + '/comments');
    if (seq !== state.sequence || String(state.current?.id) !== String(id)) return;
    if (!Array.isArray(comments)) throw new Error('댓글 응답 형식이 올바르지 않습니다.');
    state.comments = comments; renderComments();
  } catch (error) {
    if (seq === state.sequence && String(state.current?.id) === String(id)) {
      $('comment-list').textContent = '댓글 목록을 불러올 수 없습니다.';
      commentError(error.message);
    }
  }
}
async function deleteComment(id) {
  if (!state.current || state.commentBusy || !requireLogin('#post/' + state.current.id) ||
      !confirm('댓글을 삭제할까요?')) return;
  const boardId = state.current.id, seq = state.sequence;
  state.commentBusy = true; renderAuth(); commentError('');
  try {
    await request('/' + encodeURIComponent(id), { method: 'DELETE' }, '/api/comments');
    if (seq === state.sequence) await loadComments(boardId, seq);
  } catch (error) { if (seq === state.sequence) commentError(error.message); }
  finally { state.commentBusy = false; renderAuth(); }
}
$('post-files').addEventListener('change', renderSelectedFiles);
$('comment-content').addEventListener('input', updateCommentLength);
$('comment-login').addEventListener('click', () => {
  if (state.current) requireLogin('#post/' + state.current.id);
});
$('comment-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.current || state.commentBusy || !requireLogin('#post/' + state.current.id)) return;
  const content = $('comment-content').value;
  if (!content.trim() || content.length > 1000) { commentError('댓글은 1~1000자로 입력해 주세요.'); return; }
  const id = state.current.id, seq = state.sequence;
  state.commentBusy = true; renderAuth(); commentError('');
  try {
    await request('/' + encodeURIComponent(id) + '/comments', { method: 'POST', body: JSON.stringify({ content }) });
    if (seq === state.sequence) {
      $('comment-content').value = ''; updateCommentLength();
      await loadComments(id, seq);
    }
  } catch (error) { if (seq === state.sequence) commentError(error.message); }
  finally { state.commentBusy = false; renderAuth(); }
});

window.addEventListener('hashchange', route); activeSession(); renderAuth(); route();
