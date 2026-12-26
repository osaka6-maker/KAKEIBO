import { escapeHTML } from './cycle.js';

export const renderTodoHTML = ({ appData, gasConfigured, isTodoistSyncing }) => {
  const todos = appData.todoList || [];
  const listHTML =
    todos.length === 0
      ? `<li class="bg-white rounded-2xl p-8 text-center text-sm text-slate-500 border border-slate-200">リストは空です。追加するとTodoistへ自動反映されます。</li>`
      : todos
          .map(
            (todo) => `
      <li id="todo-item-${escapeHTML(todo.id)}" class="todo-item flex items-center justify-between p-4 bg-white rounded-2xl shadow-sm border border-slate-200 mb-2.5 gap-3" data-id="${escapeHTML(todo.id)}">
        <div class="todo-drag-handle p-1 text-slate-400 cursor-grab touch-none shrink-0"><i data-lucide="grip-vertical" class="w-5 h-5 pointer-events-none"></i></div>
        <label class="flex items-center flex-1 cursor-pointer min-w-0">
          <input type="checkbox" class="todo-check w-5 h-5 text-[#0b6e4f] rounded border-slate-300 mr-3.5 shrink-0" data-id="${escapeHTML(todo.id)}">
          <div class="min-w-0">
            <span class="text-[15px] text-slate-900 font-bold block truncate">${escapeHTML(todo.text)}</span>
            <div class="flex items-center gap-2 mt-1">
              <span class="text-xs font-medium ${todo.todoistId ? 'text-red-700 bg-red-50 border border-red-200' : 'text-slate-500 bg-slate-100'} px-2 py-0.5 rounded">
                ${todo.todoistId ? 'Todoist同期済' : 'ローカルのみ'}
              </span>
              ${todo.dueString ? `<span class="text-xs text-slate-500">期限: ${escapeHTML(todo.dueString)}</span>` : ''}
            </div>
          </div>
        </label>
      </li>`
          )
          .join('');

  return `
    <div class="flex items-center justify-between gap-2">
      <div>
        <h2 class="text-lg font-bold text-slate-900">買い物・タスクリスト</h2>
        <div class="text-xs font-medium mt-0.5 ${gasConfigured ? 'text-emerald-700' : 'text-slate-500'}">
          ${gasConfigured ? 'Todoist 自動双方向連携 有効' : 'GAS設定後にTodoist自動反映が有効になります'}
        </div>
      </div>
      <button type="button" id="pull-todoist-btn" ${isTodoistSyncing ? 'disabled' : ''} class="shrink-0 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 disabled:opacity-50">
        <i data-lucide="refresh-cw" class="w-4 h-4 ${isTodoistSyncing ? 'animate-spin' : ''}"></i>
        <span>Todoist取得</span>
      </button>
    </div>

    <form id="add-todo-form" class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
      <input type="text" id="new-todo-text" placeholder="買うもの・タスクを入力" class="w-full p-3.5 text-base border border-slate-300 rounded-xl bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0b6e4f]" required />
      <div class="flex items-center justify-between gap-3">
        <select id="new-todo-due" class="p-2.5 border border-slate-300 rounded-xl bg-slate-50 text-sm font-medium text-slate-700 flex-1">
          <option value="">期限なし</option>
          <option value="today">期限：今日</option>
          <option value="tomorrow">期限：明日</option>
          <option value="this weekend">期限：今週末</option>
        </select>
        <button type="submit" class="bg-[#0b6e4f] hover:bg-[#07503a] text-white px-6 py-2.5 rounded-xl text-base font-bold shrink-0">追加</button>
      </div>
    </form>

    <ul id="todo-list-container" class="todo-container">${listHTML}</ul>
  `;
};
