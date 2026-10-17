import type { CRMTask } from "@/lib/api";
import { parseCrmDate, localDay } from "./crmDates";

export type TaskBucket =
  | "all"
  | "pending"
  | "overdue"
  | "today"
  | "upcoming"
  | "completed"
  | "undated";
export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"];
export function taskDay(task: CRMTask): string {
  if (!task.due_date) return "";
  const date = parseCrmDate(task.due_date);
  return Number.isNaN(date.getTime()) ? "" : localDay(date);
}
export function taskInBucket(
  task: CRMTask,
  bucket: TaskBucket,
  today = localDay(),
) {
  if (bucket === "all") return true;
  if (bucket === "completed") return task.status === "completed";
  if (task.status === "completed") return false;
  if (bucket === "pending") return true;
  const day = taskDay(task);
  if (bucket === "undated") return !day;
  if (!day) return false;
  return bucket === "overdue"
    ? day < today
    : bucket === "today"
      ? day === today
      : day > today;
}
export function taskCounts(
  tasks: CRMTask[],
  today = localDay(),
): Record<TaskBucket, number> {
  const count = (bucket: TaskBucket) =>
    tasks.filter((task) => taskInBucket(task, bucket, today)).length;
  return {
    all: tasks.length,
    pending: count("pending"),
    overdue: count("overdue"),
    today: count("today"),
    upcoming: count("upcoming"),
    completed: count("completed"),
    undated: count("undated"),
  };
}
export function filterTasks(
  tasks: CRMTask[],
  bucket: TaskBucket,
  search: string,
  priority: string,
  pinned: number[],
  today = localDay(),
) {
  const query = search.trim().toLowerCase();
  return tasks
    .filter(
      (task) =>
        (taskInBucket(task, bucket, today) || pinned.includes(task.id)) &&
        (!priority || task.priority === priority) &&
        (!query ||
          [
            task.title,
            task.description,
            task.lead_name,
            task.assigned_user_name,
          ].some((value) => value?.toLowerCase().includes(query))),
    )
    .sort(
      (a, b) =>
        Number(a.status === "completed" && !pinned.includes(a.id)) -
          Number(b.status === "completed" && !pinned.includes(b.id)) ||
        (a.due_date ? parseCrmDate(a.due_date).getTime() : Infinity) -
          (b.due_date ? parseCrmDate(b.due_date).getTime() : Infinity) ||
        b.id - a.id,
    );
}
export interface TaskFormValues {
  lead_id?: number;
  assigned_user_id?: number;
  title: string;
  description: string;
  priority: string;
  status: string;
  due_date: string;
}
export const taskForm = (task?: CRMTask): TaskFormValues => ({
  lead_id: task?.lead_id ?? undefined,
  assigned_user_id: task?.assigned_user_id ?? undefined,
  title: task?.title ?? "",
  description: task?.description ?? "",
  priority: task?.priority ?? "medium",
  status: task?.status ?? "pending",
  due_date: task ? taskDay(task) : localDay(),
});
export function taskPayload(values: TaskFormValues): Partial<CRMTask> {
  if (!values.title.trim()) throw new Error("Enter a task title.");
  let due_date: string | null = null;
  if (values.due_date) {
    const date = new Date(`${values.due_date}T00:00:00`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(values.due_date) ||
      Number.isNaN(date.getTime()) ||
      localDay(date) !== values.due_date
    )
      throw new Error("Choose a valid due date.");
    due_date = date.toISOString();
  }
  return { ...values, title: values.title.trim(), due_date, assigned_user_id: values.assigned_user_id };
}
