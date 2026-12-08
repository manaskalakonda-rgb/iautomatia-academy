// Registration form on /contact: sends it to POST /api/register without leaving the page,
// shows the server's per-field messages, and swaps the form for a thank-you note when it's saved.
// Without JavaScript the form still works: the browser checks required fields and posts it (the server redirects to /thanks).

interface RegisterResponse {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
}

const FALLBACK_HELP = " Please try again, or use the registration form link below.";

export function initRegisterForm(): void {
  const form = document.querySelector<HTMLFormElement>("form[data-register]");
  if (!form) return;
  const card = form.parentElement;
  const done = card?.querySelector<HTMLElement>(".reg-done");
  const status = form.querySelector<HTMLElement>(".reg-status");
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]");
  form.noValidate = true; // the server's messages replace the browser's bubbles

  const fieldError = (name: string): { input: HTMLElement | null; error: HTMLElement | null } => {
    const input = form.querySelector<HTMLElement>(`[name="${name}"]`);
    return { input, error: input ? document.getElementById(`${input.id}-error`) : null };
  };

  const clearErrors = (): void => {
    form.querySelectorAll<HTMLElement>("[aria-invalid]").forEach((el) => {
      el.removeAttribute("aria-invalid");
      el.removeAttribute("aria-describedby");
    });
    form.querySelectorAll<HTMLElement>(".reg-error").forEach((el) => {
      el.hidden = true;
      el.textContent = "";
    });
    if (status) status.hidden = true;
  };

  const showStatus = (text: string): void => {
    if (!status) return;
    status.textContent = text;
    status.hidden = false;
  };

  // Fix a field -> its message goes away.
  form.addEventListener("input", (e) => {
    const target = e.target as HTMLElement;
    if (target.getAttribute("aria-invalid") !== "true") return;
    target.removeAttribute("aria-invalid");
    const error = document.getElementById(`${target.id}-error`);
    if (error) error.hidden = true;
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (button?.disabled) return;
    clearErrors();
    const label = button?.textContent ?? "";
    if (button) {
      button.disabled = true;
      button.textContent = "Sending…";
    }

    try {
      const data = Object.fromEntries(new FormData(form).entries());
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(data),
      });
      const body = (await res.json().catch(() => ({}))) as RegisterResponse;

      if (res.ok && body.ok) {
        form.hidden = true;
        if (done) {
          done.hidden = false;
          done.focus();
          done.scrollIntoView({ block: "center", behavior: "smooth" });
        }
        return;
      }

      if (res.status === 400 && body.errors) {
        let first: HTMLElement | null = null;
        for (const [name, message] of Object.entries(body.errors)) {
          const { input, error } = fieldError(name);
          if (!input || !error) continue;
          input.setAttribute("aria-invalid", "true");
          input.setAttribute("aria-describedby", error.id);
          error.textContent = message;
          error.hidden = false;
          first ??= input;
        }
        first?.focus();
        return;
      }
      showStatus((body.message ?? "Sorry, we couldn't send your details just now.") + FALLBACK_HELP);
    } catch {
      showStatus("Couldn't reach the server. Check your internet connection." + FALLBACK_HELP);
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = label;
      }
    }
  });
}
