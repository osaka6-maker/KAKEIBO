import { escapeHTML } from './cycle.js';

export const renderTodoHTML = ({ appData, gasConfigured, isTodoistSyncing }) => {
  const todos = appData.todoList || [];
  const listHTML =
    todos.length === 0
      ? `<li class="text-center text-gray-400 text-xs py-10">リストは空です。ここに追加するとTodoistへも自動反映されます。</li>`
      : todos
          .map(
            (todo) => `
      <li id="todo-item-${escapeHTML(todo.id)}" class="todo-item flex items-center justify-between p-3 bg-white rounded-xl shadow-sm border border-gray-100 mb-2 gap-2" data-id="${escapeHTML(todo.id)}">
        <div class="todo-drag-handle p-1.5 text-gray-400 cursor-grab touch-none -ml-1 shrink-0"><i data-lucide="grip-vertical" class="w-4 h-4 pointer-events-none"></i></div>
        <label class="flex items-center flex-1 cursor-pointer min-w-0">
          <input type="checkbox" class="todo-check w-5 h-5 text-emerald-500 rounded border-gray-300 mr-3 shrink-0" data-id="${escapeHTML(todo.id)}">
          <div class="min-w-0">
            <span class="text-sm text-gray-800 font-bold block truncate">${escapeHTML(todo.text)}</span>
            <div class="flex items-center gap-1.5 mt-0.5">
              ${
                todo.todoistId
                  ? `<span class="text-[9px] font-bold bg-rose-50 text-rose-600 border border-rose-200 px-1.5 py-0.5 rounded">Todoist同期済</span>`
                  : `<span class="text-[9px] font-bold bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">ローカルのみ</span>`
              }
              ${todo.dueString ? `<span class="text-[10px] text-gray-400">期限: ${escapeHTML(todo.dueString)}</span>` : ''}
            </div>
          </div>
        </label>
      </li>`
          )
          .join('');

  return `
    <div class="flex items-center justify-between mb-3 gap-2">
      <div>
        <h2 class="text-base font-extrabold text-gray-800">買い物・チェックリスト</h2>
        <div class="text-[11px] font-bold ${gasConfigured ? 'text-rose-600' : 'text-gray-400'}">
          ${gasConfigured ? '● Todoist 自動双方向連携 ON' : '○ GAS設定後にTodoist自動反映が有効になります'}
        </div>
      </div>
      <button type="button" id="pull-todoist-btn" ${isTodoistSyncing ? 'disabled' : ''} class="shrink-0 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1 disabled:opacity-50">
        <i data-lucide="refresh-cw" class="w-3.5 h-3.5 ${isTodoistSyncing ? 'animate-spin' : ''}"></i>
        Todoist取得
      </button>
    </div>

    <p class="text-[11px] text-gray-500 mb-3 leading-relaxed">
      スーパーに行く前に「本当に買う物」だけ書いておくと、ついで買い防止＆Todoistにも即反映されます。完了チェックもTodoist側へ同期します。
    </p>

    <form id="add-todo-form" class="space-y-2 mb-5 bg-white p-3 rounded-2xl border border-gray-100 shadow-sm">
      <div class="flex space-x-2">
        <input type="text" id="new-todo-text" placeholder="買うもの・タスクを入力" class="flex-1 p-2.5 text-sm border border-gray-200 rounded-xl bg-gray-50 focus:outline-none focus:ring-2 focus:ring-emerald-500" required />
        <button type="submit" class="bg-emerald-600 text-white px-4 py-2.5 rounded-xl text-sm font-bold hover:bg-emerald-700 shadow-sm shrink-0">追加</button>
      </div>
      <div class="flex items-center gap-2 text-xs">
        <span class="text-[11px] font-bold text-gray-500">Todoist期限:</span>
        <select id="new-todo-due" class="p-1.5 border border-gray-200 rounded-lg bg-gray-50 text-xs font-bold text-gray-700">
          <option value="">指定なし</option>
          <option value="today">今日</option>
          <option value="tomorrow">明日</option>
          <option value="this weekend">今週末</option>
        </select>
      </div>
    </form>

    <ul id="todo-list-container" class="todo-container">${listHTML}</ul>
  `;
};
