"use client";

import { forwardRef, useState, type InputHTMLAttributes } from "react";
import { useLocale } from "./LocaleProvider";

// Every password field of the site: the eye shows what was typed — a typo in a new password was
// otherwise found only at the next sign-in.
const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "type">>(
  function PasswordInput(props, ref) {
    const L = useLocale();
    const [shown, setShown] = useState(false);
    const label = shown ? (L === "en" ? "Hide password" : "Скрыть пароль") : (L === "en" ? "Show password" : "Показать пароль");
    return (
      <span className="pw-field">
        <input ref={ref} {...props} type={shown ? "text" : "password"} />
        <button type="button" className="pw-eye" data-testid="password-eye" aria-label={label} title={label} aria-pressed={shown}
          onClick={() => setShown((v) => !v)}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
            {shown && <path d="M3 3l18 18" />}
          </svg>
        </button>
      </span>
    );
  },
);

export default PasswordInput;
