"use client";

import { useId, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { authField, authLabel } from "./AuthCard";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "id" | "className"> & { label: string; hint?: string };

/** Password field with a show/hide (eye) button. */
export function PasswordInput({ label, hint, ...input }: Props) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label htmlFor={id} className={authLabel}>{label}</label>
      <div className="relative">
        <input {...input} id={id} type={shown ? "text" : "password"} className={`${authField} pr-11`} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          aria-controls={id}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg border-0 bg-transparent p-0 text-[#8a88a0] hover:text-[#6246dc] focus-visible:text-[#6246dc] focus-visible:outline-2 focus-visible:outline-[#8c72ff]"
        >
          {shown ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </div>
      {hint && <span className="mt-1 block text-[11px] text-[#8a88a0]">{hint}</span>}
    </div>
  );
}
