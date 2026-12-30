import { Select } from '@/components/web/ui/select';

import type { TaskSortOrder } from './task-sort';

export function TaskSortSelect({
  value,
  onChange,
}: {
  value: TaskSortOrder;
  onChange: (value: TaskSortOrder) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="task-sort" className="shrink-0 text-xs font-medium text-slate-600">
        정렬
      </label>
      <Select
        id="task-sort"
        className="h-8 w-36 py-1 text-xs"
        value={value}
        onChange={(event) => onChange(event.target.value === 'createdAt' ? 'createdAt' : 'dueDate')}
      >
        <option value="dueDate">마감일 임박순</option>
        <option value="createdAt">등록일 최신순</option>
      </Select>
    </div>
  );
}
