export interface DashboardTotals {
  total: number;
  pending: number;
  inProgress: number;
  completed: number;
  remaining: number;
}

export interface AssigneeWorkload extends DashboardTotals {
  assigneeId: string;
  assigneeName: string;
}

export interface DashboardResponse {
  totals: DashboardTotals;
  assignees: AssigneeWorkload[];
}
