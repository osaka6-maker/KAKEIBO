import { escapeHTML, isShoppingListTodo, SHOPPING_TAG } from './cycle.js';

export const renderTodoHTML = ({ appData, gasConfigured, isTodoistSyncing }) => {
  const todos = (appData.todoList || []).filter((t) => isShoppingListTodo(t));

  const listHTML =
    todos.length === 0
      ? `<li class="card-surface p-8 text-center text-sm text-[#6B7280] leading-relaxed">
          「${SHOPPING_TAG}」の項目はまだありません。<br>
          ここで追加すると Todoist の「${SHOPPING_TAG}」プロジェクトへ自動登録されます。
        </li>`
      : todos
          .map(
            (todo) => `
      <li id="todo-item-${escapeHTML(todo.id)}" class="todo-item flex items-center justify-between p-4 card-surface mb-3 gap-3" data-id="${escapeHTML(todo.id)}">
        <div class="todo-drag-handle p-1 text-[#9CA3AF] cursor-grab touch-none shrink-0"><i data-lucide="grip-vertical" class="w-5 h-5 pointer-events-none"></i></div>
        <label class="flex items-center flex-1 cursor-pointer min-w-0">
          <input type="checkbox" class="todo-check w-5 h-5 text-[#0A6C3B] rounded border-[#D1D5DB] mr-3.5 shrink-0" data-id="${escapeHTML(todo.id)}">
          <div class="min-w-0 flex-1">
            <span class="text-[15px] text-[#111827] font-semibold block truncate">${escapeHTML(todo.text)}</span>
            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1">
              <span class="text-xs font-medium text-[#0A6C3B]">#${SHOPPING_TAG}</span>
              ${todo.todoistId ? `<span class="text-xs text-[#6B7280]">Todoist連携済</span>` : `<span class="text-xs text-amber-600 font-medium">Todoist未連携</span>`}
              ${todo.dueString ? `<span class="text-xs text-[#6B7280]">期限: ${escapeHTML(todo.dueString)}</span>` : ''}
            </div>
          </div>
        </label>
      </li>`
          )
          .join('');

  return `
    <div class="flex items-center justify-between gap-2 px-1">
      <div>
        <h2 class="text-lg font-bold text-[#111827]">買い物リスト</h2>
        <div class="text-xs font-medium mt-0.5 ${gasConfigured ? 'text-[#0A6C3B]' : 'text-[#6B7280]'}">
          ${
            !gasConfigured
              ? 'GAS設定後にTodoist自動反映が有効になります'
              : isTodoistSyncing
                ? `Todoist「${SHOPPING_TAG}」と同期中...`
                : `Todoist「${SHOPPING_TAG}」と開くたびに自動同期`
          }
        </div>
      </div>
      <button type="button" id="pull-todoist-btn" ${isTodoistSyncing ? 'disabled' : ''} class="shrink-0 card-surface hover:bg-[#F7F8FA] text-[#111827] text-xs font-semibold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 disabled:opacity-50">
        <i data-lucide="refresh-cw" class="w-4 h-4 ${isTodoistSyncing ? 'animate-spin' : ''}"></i>
        <span>${isTodoistSyncing ? '同期中' : 'Todoist同期'}</span>
      </button>
    </div>

    <form id="add-todo-form" class="card-surface p-5 space-y-3">
      <input type="text" id="new-todo-text" placeholder="買うものを入力（Todoist「${SHOPPING_TAG}」へ自動反映）" class="w-full p-3.5 text-base rounded-2xl bg-[#F7F8FA] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" required />
      <div class="flex items-center justify-between gap-3">
        <select id="new-todo-due" class="p-3 rounded-xl bg-[#F7F8FA] text-sm font-medium text-[#374151] flex-1">
          <option value="">期限なし</option>
          <option value="today">期限：今日</option>
          <option value="tomorrow">期限：明日</option>
          <option value="this weekend">期限：今週末</option>
        </select>
        <button type="submit" class="bg-[#0A6C3B] hover:bg-[#07532D] text-white px-6 py-3 rounded-xl text-sm font-semibold shrink-0 transition-colors">追加</button>
      </div>
    </form>

    <ul id="todo-list-container" class="todo-container">${listHTML}</ul>
  `;
};
