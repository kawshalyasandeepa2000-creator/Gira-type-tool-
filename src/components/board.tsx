"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import { moveTask, moveTaskToCategory, createTask } from "@/server/actions";
import type { TaskDTO } from "@/lib/types";
import { Avatar } from "./ui";

type Column = { id: string; name: string; color: string };

export function Board({
  tasks,
  columns,
  mode,
  projectId,
  canWrite,
}: {
  tasks: TaskDTO[];
  columns: Column[];
  mode: "status" | "category";
  projectId?: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [assignee, setAssignee] = useState("all");
  const [label, setLabel] = useState("all");
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const people = [...new Set(tasks.map((task) => task.assigneeName).filter(Boolean))] as string[];
  const labels = [...new Map(tasks.flatMap((task) => task.labels).map((item) => [item.id, item])).values()];
  const visible = tasks.filter((task) => (assignee === "all" || task.assigneeName === assignee) && (label === "all" || task.labels.some((item) => item.id === label)));

  function columnId(task: TaskDTO) {
    return mode === "status" ? task.statusId : task.category;
  }

  function onDragEnd(event: DragEndEvent) {
    if (!canWrite) return;
    const overId = event.over ? String(event.over.id) : "";
    const taskId = String(event.active.id);
    if (!overId) return;
    const target = overId.startsWith("col:") ? overId.slice(4) : columnId(visible.find((task) => task.id === overId) || tasks.find((task) => task.id === taskId)!);
    const beforeId = overId.startsWith("col:") ? null : overId;
    start(async () => {
      const result = mode === "status"
        ? await moveTask({ taskId, statusId: target, beforeId })
        : await moveTaskToCategory({ taskId, category: target as "TODO", beforeId });
      if (!result.ok) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="page">
      <div className="spread">
        <div className="row">
          <select className="field" style={{ width: 180 }} value={assignee} onChange={(event) => setAssignee(event.target.value)} aria-label="Filter by assignee">
            <option value="all">All people</option>
            {people.map((name) => <option key={name}>{name}</option>)}
          </select>
          <select className="field" style={{ width: 160 }} value={label} onChange={(event) => setLabel(event.target.value)} aria-label="Filter by label">
            <option value="all">All labels</option>
            {labels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </div>
        {pending && <span className="muted">Saving…</span>}
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}>
        <div className="board">
          {columns.map((column) => {
            const items = visible.filter((task) => columnId(task) === column.id).sort((a, b) => a.rank - b.rank);
            const hidden = collapsed.includes(column.id);
            return (
              <ColumnDrop key={column.id} id={column.id} name={column.name} color={column.color} count={items.length} collapsed={hidden} onToggle={() => setCollapsed((curr) => curr.includes(column.id) ? curr.filter((id) => id !== column.id) : [...curr, column.id])}>
                {!hidden && (
                  <SortableContext items={items.map((task) => task.id)} strategy={verticalListSortingStrategy}>
                    {items.map((task) => <Card key={task.id} task={task} onOpen={() => router.push(`/tasks/${task.id}`)} />)}
                    {canWrite && projectId && mode === "status" && <QuickAdd projectId={projectId} statusId={column.id} />}
                  </SortableContext>
                )}
              </ColumnDrop>
            );
          })}
        </div>
      </DndContext>
    </div>
  );
}

function ColumnDrop({ id, name, color, count, collapsed, onToggle, children }: { id: string; name: string; color: string; count: number; collapsed: boolean; onToggle: () => void; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${id}` });
  return (
    <section ref={setNodeRef} className="column" style={{ outline: isOver ? `2px solid ${color}` : undefined }}>
      <button className="spread" type="button" onClick={onToggle} style={{ width: "100%", background: "transparent", border: 0, cursor: "pointer", marginBottom: 8 }}>
        <strong className="row"><i style={{ width: 8, height: 8, borderRadius: 99, background: color, display: "inline-block" }} /> {name}</strong>
        <span className="chip">{count}</span>
      </button>
      {!collapsed && <div style={{ display: "grid", gap: 8 }}>{children}</div>}
    </section>
  );
}

function Card({ task, onOpen }: { task: TaskDTO; onOpen: () => void }) {
  const sortable = useSortable({ id: task.id });
  const style = { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition, opacity: sortable.isDragging ? 0.6 : 1 };
  return (
    <article ref={sortable.setNodeRef} style={style} className="task-card" {...sortable.attributes} {...sortable.listeners}>
      <button type="button" onClick={onOpen} style={{ background: "transparent", border: 0, padding: 0, textAlign: "left", display: "grid", gap: 8, cursor: "pointer" }}>
        <span className="row"><span className="chip">{task.type}</span><span className="mono muted">{task.key}</span></span>
        <strong>{task.title}</strong>
        <span className="spread">
          <span className="chip">{task.priority}</span>
          <span className="row">
            {task.points ? <span className="muted">{task.points} pts</span> : null}
            {task.assigneeName ? <Avatar name={task.assigneeName} color={task.projectColor} /> : <span className="muted">Open</span>}
          </span>
        </span>
      </button>
    </article>
  );
}

function QuickAdd({ projectId, statusId }: { projectId: string; statusId: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  return (
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (!title.trim()) return;
      const result = await createTask({ projectId, title, statusId });
      if (!result.ok) toast.error(result.error);
      else { setTitle(""); router.refresh(); }
    }}>
      <input className="field" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Add a task" aria-label="Add a task" />
    </form>
  );
}

export function useColumnTasks(tasks: TaskDTO[], columnId: string, mode: "status" | "category") {
  return useMemo(() => tasks.filter((task) => (mode === "status" ? task.statusId : task.category) === columnId), [tasks, columnId, mode]);
}
