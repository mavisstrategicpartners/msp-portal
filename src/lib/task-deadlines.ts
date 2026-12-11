// Deadline rules for staff tasks, shared by the server and every dashboard view
// (employee workspace, department manager pages, CEO/executive views) so they all agree.
//
// - A task counts as submitted once it is "Submitted for Review" or "Completed".
//   "Changes Requested" means the reviewer sent it back, so it is outstanding again.
// - A due date is a calendar day in South African time: the task is overdue from the
//   start of the following day (00:00 SAST), never part-way through its due day.
// - Only tasks that are past their due day AND not submitted are overdue.

export const TASK_TIME_ZONE = "Africa/Johannesburg";

type TaskLike = {
  status?: string | null;
  dueDate?: string | null;
  submittedAt?: string | null;
};

const SUBMITTED_STATUSES = new Set(["Submitted for Review", "Completed", "Accepted Complete"]);

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TASK_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The calendar day (YYYY-MM-DD) of a moment, in South African time. */
export function zaDay(value: Date | string | number = new Date()): string {
  const d = value instanceof Date ? value : new Date(value);
  return dayFormat.format(d);
}

/** Add whole days to a YYYY-MM-DD day. */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The task's due day (YYYY-MM-DD), or null when no due date is set. */
export function taskDueDay(t: TaskLike): string | null {
  const raw = t.dueDate ? String(t.dueDate).trim() : "";
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : zaDay(parsed);
}

export function isTaskSubmitted(t: TaskLike): boolean {
  return SUBMITTED_STATUSES.has(String(t.status ?? ""));
}

/** Past its due day and not yet submitted. */
export function isTaskOverdue(t: TaskLike, now: Date = new Date()): boolean {
  if (isTaskSubmitted(t)) return false;
  const due = taskDueDay(t);
  return Boolean(due && due < zaDay(now));
}

/** Whether the recorded submission was on or before the due day, or after it. */
export function submissionTiming(t: TaskLike): "on_time" | "late" | null {
  const due = taskDueDay(t);
  if (!t.submittedAt || !due) return null;
  return zaDay(t.submittedAt) > due ? "late" : "on_time";
}

/** e.g. "11 Dec 2026, 09:14" in South African time. */
export function formatSubmittedAt(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-ZA", {
    timeZone: TASK_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * The latest submission time for a task, from its evidence records (for tasks submitted
 * before the task itself carried a submittedAt). Drafts are ignored.
 */
export function latestSubmissionAt(
  evidence: Array<{ taskId?: string; status?: string; submittedAt?: string }>,
  taskId: string,
): string | null {
  let latest: string | null = null;
  for (const e of evidence) {
    if (e.taskId !== taskId || !e.submittedAt || e.status === "Draft") continue;
    if (!latest || e.submittedAt > latest) latest = e.submittedAt;
  }
  return latest;
}

export type DeadlineBuckets<T> = {
  overdue: T[];
  dueToday: T[];
  dueThisWeek: T[];
  upcoming: T[];
  submitted: T[];
  completed: T[];
  noDueDate: T[];
};

/**
 * Groups tasks for the employee workspace. Completed and submitted tasks never appear in the
 * deadline groups; Overdue holds only tasks past their due day that have not been submitted.
 */
export function categorizeTasksByDeadline<T extends TaskLike>(tasks: T[], now: Date = new Date()): DeadlineBuckets<T> {
  const today = zaDay(now);
  const weekAhead = addDays(today, 7);
  const b: DeadlineBuckets<T> = { overdue: [], dueToday: [], dueThisWeek: [], upcoming: [], submitted: [], completed: [], noDueDate: [] };
  for (const t of tasks) {
    if (t.status === "Completed") b.completed.push(t);
    else if (t.status === "Submitted for Review") b.submitted.push(t);
    else {
      const due = taskDueDay(t);
      if (!due) b.noDueDate.push(t);
      else if (isTaskOverdue(t, now)) b.overdue.push(t);
      else if (due === today) b.dueToday.push(t);
      else if (due <= weekAhead) b.dueThisWeek.push(t);
      else b.upcoming.push(t);
    }
  }
  b.submitted.sort((x, y) => String(y.submittedAt || "").localeCompare(String(x.submittedAt || "")));
  return b;
}
