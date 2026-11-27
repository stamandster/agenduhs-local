"use client";

import { useState, type FormEvent } from "react";
import { PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  label: "title" | "description";
  value: string;
  placeholder?: string;
  editable: boolean;
  maxLength: number;
  onSave: (value: string) => Promise<boolean> | boolean;
};

export function MeetingHeadingEdit({ label, value, placeholder, editable, maxLength, onSave }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    const next = draft.trim();
    if (label === "title" && !next) return;
    if (next === value) { setEditing(false); return; }
    setSaving(true);
    try { if (await onSave(next)) setEditing(false); }
    finally { setSaving(false); }
  }

  if (editing && editable) return <form className={`heading-inline-form heading-inline-${label}`} onSubmit={(event) => void save(event)}>
    <label className="field-label">Meeting {label}
      {label === "title" ? <input autoFocus className="field" value={draft} maxLength={maxLength} required onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setEditing(false); }} /> : <textarea autoFocus className="field field-textarea" value={draft} maxLength={maxLength} placeholder="What is this meeting about?" onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setEditing(false); }} />}
    </label>
    <div className="heading-inline-actions"><Button type="submit" size="small" disabled={saving || (label === "title" && !draft.trim())}>{saving ? "Saving…" : "Save"}</Button><Button type="button" size="small" variant="secondary" disabled={saving} onClick={() => setEditing(false)}>Cancel</Button></div>
  </form>;

  return <div className={`heading-inline-display heading-inline-${label}`}>
    {label === "title" ? <h1>{value || placeholder}</h1> : <p className={value ? "heading-inline-description" : "heading-inline-placeholder"}>{value || placeholder}</p>}
    {editable && <button type="button" className="heading-edit-button" aria-label={`Edit meeting ${label}`} title={`Edit meeting ${label}`} onClick={() => { setDraft(value); setEditing(true); }}><PenLine size={16} aria-hidden="true" /></button>}
  </div>;
}
