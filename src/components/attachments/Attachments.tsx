"use client";

import { useRef, useState } from "react";
import { FileText, Image as ImageIcon, Loader2, Paperclip, X } from "lucide-react";
import { MAX_ATTACHMENTS, type Attachment } from "@/features/attachments/schema";
import { ACCEPT, addFiles, attachmentSize } from "@/features/attachments/prepare";

/** State for attached files: add (picker, drop, paste), remove, busy and error messages. */
export function useAttachments(initial: Attachment[] | (() => Attachment[]) = []) {
  const [items, setItems] = useState<Attachment[]>(initial);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  async function add(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    const { list, errors: problems } = await addFiles(items, files, MAX_ATTACHMENTS);
    setItems(list);
    setErrors(problems);
    setBusy(false);
  }
  const remove = (index: number) => { setItems((list) => list.filter((_, i) => i !== index)); setErrors([]); };

  /** Spread onto the area that should accept drag-and-drop and pasted screenshots. */
  const dropProps = {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); },
    onDrop: (e: React.DragEvent) => { if (e.dataTransfer.files.length) { e.preventDefault(); void add(Array.from(e.dataTransfer.files)); } },
    onPaste: (e: React.ClipboardEvent) => {
      const files = Array.from(e.clipboardData.files);
      if (files.length) { e.preventDefault(); void add(files); }
    }
  };
  return { items, setItems, busy, errors, add, remove, dropProps };
}

type Tray = ReturnType<typeof useAttachments>;

/** The paperclip button. Opens the file picker. */
export function AttachButton({ tray, className, label = "Attach" }: { tray: Tray; className?: string; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const full = tray.items.length >= MAX_ATTACHMENTS;
  return (
    <>
      <button type="button" className={className ?? "attach-button"} disabled={tray.busy || full} onClick={() => input.current?.click()}
        title={full ? `Up to ${MAX_ATTACHMENTS} files` : "Attach PDF, Word, PowerPoint, text files or photos"} aria-label="Attach files or photos">
        {tray.busy ? <Loader2 size={15} className="animate-spin" /> : <Paperclip size={15} />}{label && <span>{label}</span>}
      </button>
      <input ref={input} type="file" multiple accept={ACCEPT} hidden data-testid="attach-input"
        onChange={(e) => { void tray.add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
    </>
  );
}

/** Chips for the attached files, plus any problems. Renders nothing when empty. */
export function AttachmentChips({ tray }: { tray: Tray }) {
  if (!tray.items.length && !tray.errors.length) return null;
  return (
    <div className="attachment-chips">
      {tray.items.length > 0 && (
        <ul aria-label="Attached files">
          {tray.items.map((a, i) => (
            <li key={`${a.name}-${i}`} className="attachment-chip">
              {a.kind === "binary" && a.mediaType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element -- local preview (data URL)
                <img src={`data:${a.mediaType};base64,${a.data}`} alt="" />
              ) : a.kind === "binary" ? <span className="chip-icon pdf"><FileText size={14} /></span> : <span className="chip-icon"><FileText size={14} /></span>}
              <span className="chip-text"><b title={a.name}>{a.name}</b><small>{a.kind === "binary" && a.mediaType.startsWith("image/") ? <><ImageIcon size={10} /> Photo</> : a.kind === "binary" ? "PDF" : "Text"} · {attachmentSize(a)}</small></span>
              <button type="button" aria-label={`Remove ${a.name}`} onClick={() => tray.remove(i)}><X size={13} /></button>
            </li>
          ))}
        </ul>
      )}
      {tray.errors.map((e) => <p key={e} role="alert" className="attachment-error">{e}</p>)}
    </div>
  );
}
