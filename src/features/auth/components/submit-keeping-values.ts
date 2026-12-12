import { startTransition, type FormEvent } from "react";

/**
 * For the `onSubmit` of a form that also has `action`: sends the same data in
 * the same transition, without the reset React does when a form action ends.
 * That reset empties what the person typed (and unticks the boxes' inputs)
 * even when the answer is an error they have to fix.
 */
export function submitKeepingValues(action: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // With the button that sent it, so a `name`/`value` on that button arrives as on a plain submit.
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startTransition(() => action(data));
  };
}

/** Where the sign-up form leaves its text while it is being filled; never a box or the password. */
export const REGISTER_DRAFT_KEY = "valuo_register_form_data";
/** The address the verification link went to, for «Reenviar» on the next screen (this tab only). */
export const PENDING_EMAIL_KEY = "valuaxis_correo_por_verificar";

/** sessionStorage, or nothing in a window that blocks it: the forms work the same. */
export const tabStorage = {
  get(key: string) {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      // Private window or storage blocked.
    }
  },
  remove(key: string) {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Nothing to clear.
    }
  },
};
