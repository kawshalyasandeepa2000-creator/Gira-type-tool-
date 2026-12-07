"use client";

import { useEffect, useRef } from "react";
import { renderMarkdown } from "@/lib/utils";

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className="modal" onClose={onClose}>
      <div className="panel glass-strong">
        <div className="spread">
          <h2>{title}</h2>
          <button className="btn-ghost" type="button" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Rich({ text }: { text: string }) {
  return <div className="rich" dangerouslySetInnerHTML={{ __html: renderMarkdown(text || "") }} />;
}

export function Empty({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="card glass empty">
      <h2>{title}</h2>
      <p className="muted">{body}</p>
      {action}
    </div>
  );
}

export function Avatar({ name, color = "#2563eb" }: { name: string; color?: string }) {
  const letters = name.split(" ").slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return <span className="avatar" style={{ background: color }}>{letters || "?"}</span>;
}
