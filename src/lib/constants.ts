export const TASK_TYPES = [
  { id: "EPIC", label: "Epic" },
  { id: "STORY", label: "Story" },
  { id: "TASK", label: "Task" },
  { id: "SUBTASK", label: "Subtask" },
  { id: "BUG", label: "Bug" },
  { id: "FEATURE", label: "Feature" },
] as const;

export const PRIORITIES = [
  { id: "HIGHEST", label: "Highest" },
  { id: "HIGH", label: "High" },
  { id: "MEDIUM", label: "Medium" },
  { id: "LOW", label: "Low" },
  { id: "LOWEST", label: "Lowest" },
] as const;

export const PROJECT_STATUSES = [
  { id: "PLANNED", label: "Planned" },
  { id: "ACTIVE", label: "Active" },
  { id: "ON_HOLD", label: "On hold" },
  { id: "COMPLETED", label: "Completed" },
  { id: "ARCHIVED", label: "Archived" },
] as const;

export const CATEGORIES = [
  { id: "TODO", label: "To Do", color: "#64748b" },
  { id: "IN_PROGRESS", label: "In Progress", color: "#2563eb" },
  { id: "REVIEW", label: "In Review", color: "#7c3aed" },
  { id: "TESTING", label: "Testing", color: "#d97706" },
  { id: "DONE", label: "Done", color: "#059669" },
  { id: "BLOCKED", label: "Blocked", color: "#e11d48" },
] as const;

export const DEFAULT_STATUSES = CATEGORIES.map((category, position) => ({
  name: category.label,
  category: category.id,
  color: category.color,
  position,
}));

export const WORKSPACE_ROLES = [
  { id: "OWNER", label: "Organization admin" },
  { id: "ADMIN", label: "Organization admin" },
  { id: "MEMBER", label: "Team member" },
  { id: "VIEWER", label: "Viewer" },
] as const;

export const PROJECT_ROLES = [
  { id: "ADMIN", label: "Project admin" },
  { id: "MANAGER", label: "Project manager" },
  { id: "MEMBER", label: "Team member" },
  { id: "VIEWER", label: "Viewer" },
] as const;

export const TIMEZONES = [
  "Asia/Colombo",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
];

export const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "si", label: "Sinhala" },
];

export const TEMPLATES = [
  { id: "scrum", label: "Scrum", detail: "Backlog, sprints, and a staged workflow" },
  { id: "kanban", label: "Kanban", detail: "Continuous flow without a required sprint" },
  { id: "bugs", label: "Bug tracking", detail: "Severity labels and a triage workflow" },
  { id: "blank", label: "Blank", detail: "Statuses only, ready for your own process" },
];

export function priorityRank(priority: string) {
  return PRIORITIES.findIndex((item) => item.id === priority);
}
