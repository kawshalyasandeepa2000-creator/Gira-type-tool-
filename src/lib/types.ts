export type ActionResult =
  | { ok: true; message?: string; id?: string; href?: string }
  | { ok: false; error: string; href?: string };

export type Person = {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  title: string | null;
};

export type LabelDTO = { id: string; name: string; color: string };

export type StatusDTO = {
  id: string;
  name: string;
  category: string;
  color: string;
  position: number;
  projectId: string;
};

export type TaskDTO = {
  id: string;
  key: string;
  title: string;
  description: string;
  type: string;
  priority: string;
  statusId: string;
  statusName: string;
  category: string;
  assigneeId: string | null;
  assigneeName: string | null;
  reporterId: string;
  reporterName: string;
  projectId: string;
  projectKey: string;
  projectName: string;
  projectColor: string;
  sprintId: string | null;
  sprintName: string | null;
  epicId: string | null;
  parentId: string | null;
  startDate: string | null;
  dueDate: string | null;
  completedAt: string | null;
  points: number | null;
  estimateMin: number | null;
  spentMin: number;
  rank: number;
  labels: LabelDTO[];
  updatedAt: string;
};

export type SprintDTO = {
  id: string;
  projectId: string;
  projectName: string;
  projectKey: string;
  name: string;
  goal: string;
  state: string;
  startDate: string | null;
  endDate: string | null;
  taskCount: number;
  doneCount: number;
  points: number;
  donePoints: number;
};
