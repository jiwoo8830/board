'use strict';
// BoardController의 REST API와 동일한 경로. Spring Boot에서 같은 origin으로 요청합니다.
const API = '/api/boards';
const $ = id => document.getElementById(id);
const state = { page: 1, size: 10, keyword: '', current: null, editing: false, busy: false, sequence: 0 };

async function request(path = '', options = {}) {
  let response;
  try {
    response = await fetch(API + path, {
      ...options,
      headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch (error) {
    throw new Error('서버에 연결할 수 없습니다. Spring Boot 실행 상태를 확인하세요.');
  }
  if (response.status === 204) return null;
  let data = null;
  try { data = await response.json(); } catch (_) { /* JSON이 아닌 응답 처리 */ }
  if (!response.ok) {
    const details = Array.isArray(data?.errors) ? data.errors.join('\n') : '';
    throw new Error([data?.message || `요청에 실패했습니다. (HTTP ${response.status})`, details].filter(Boolean).join('\n'));
  }
  if (data === null) throw new Error('서버 응답 형식이 올바르지 않습니다.');
  return data;
}
function show(view) {
  ['list', 'detail', 'form'].forEach(name => { $(`${name}-view`).hidden = name !== view; });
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
}
async function loadDetail(id) {
  const seq = ++state.sequence; state.current = null; show('detail');
  $('detail-id').textContent = `#${id}`; $('detail-title').textContent = '불러오는 중…';
  ['detail-writer', 'detail-date', 'detail-views', 'detail-updated', 'detail-content'].forEach(key => $(key).textContent = '');
  $('edit-post').disabled = true; $('delete-post').disabled = true;
  try { const board = await request(`/${encodeURIComponent(id)}`); if (seq === state.sequence) renderDetail(board); }
  catch (error) { if (seq === state.sequence) { $('detail-title').textContent = '게시글을 불러올 수 없습니다.'; notice(error.message, true); } }
}
function openForm(editing) {
  ++state.sequence; state.editing = editing; show('form'); $('form-error').hidden = true;
  const board = editing ? state.current : null;
  $('form-heading').textContent = editing ? '게시글 수정' : '게시글 작성';
  $('form-description').textContent = editing ? '제목과 내용을 수정할 수 있습니다.' : '새로운 이야기를 등록해 보세요.';
  $('title').value = board?.title ?? ''; $('writer').value = board?.writer ?? ''; $('content').value = board?.content ?? '';
  $('writer').readOnly = editing; $('writer').required = !editing;
  $('save-post').textContent = editing ? '수정하기' : '등록하기'; updateLength(); $('title').focus();
}
function updateLength() { $('title-length').textContent = `${$('title').value.length} / 200`; }
function navigate(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
function goList() { navigate('#list'); }
function route() {
  const hash = location.hash;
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
  const title = $('title').value.trim(); const content = $('content').value; const writer = $('writer').value.trim();
  if (!title || !content.trim() || (!state.editing && !writer)) { $('form-error').textContent = '필수 항목을 입력하세요.'; $('form-error').hidden = false; return; }
  const editing = state.editing; const id = state.current?.id; const seq = state.sequence;
  state.busy = true; $('save-post').disabled = true;
  try {
    const payload = editing ? { title, content } : { title, content, writer };
    const result = await request(editing ? `/${encodeURIComponent(id)}` : '', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(payload) });
    if (seq !== state.sequence) return;
    if (editing) { renderDetail(result); notice('게시글을 수정했습니다.'); }
    else { state.page = 1; state.keyword = ''; location.hash = '#list'; }
  } catch (error) { if (seq === state.sequence) { $('form-error').textContent = error.message; $('form-error').hidden = false; } }
  finally { state.busy = false; $('save-post').disabled = false; }
});
$('delete-post').addEventListener('click', async () => {
  if (!state.current || state.busy || !confirm('게시글을 삭제할까요? 삭제한 글은 복구할 수 없습니다.')) return;
  const id = state.current.id; const seq = state.sequence; state.busy = true; $('delete-post').disabled = true; $('edit-post').disabled = true;
  try { await request(`/${encodeURIComponent(id)}`, { method: 'DELETE' }); if (seq === state.sequence) { state.current = null; goList(); } }
  catch (error) { if (seq === state.sequence) { notice(error.message, true); $('delete-post').disabled = false; $('edit-post').disabled = false; } }
  finally { state.busy = false; }
});
window.addEventListener('hashchange', route); route();
