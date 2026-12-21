export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el[k] = v;
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}

const password = (placeholder) =>
  h("input", { type: "password", placeholder, required: true, autocomplete: "new-password" });

/** onUnlock(password, action) resolves to true on success. */
export function unlockForm(onUnlock) {
  const pw = password("Keyholder's password");
  const msg = h("p", { className: "msg" });
  const btn = (value, label, className = "") => h("button", { value, className }, label);
  const form = h(
    "form",
    {
      className: "unlock",
      onsubmit: async (e) => {
        e.preventDefault();
        form.inert = true;
        msg.textContent = "Checking…";
        const ok = await onUnlock(pw.value, e.submitter?.value ?? "15");
        form.inert = false;
        if (ok) return;
        msg.textContent = "Wrong password.";
        pw.value = "";
        pw.focus();
      },
    },
    pw,
    h("div", { className: "row" }, btn("15", "15 min"), btn("60", "1 hour"), btn("day", "Today")),
    btn("remove", "Remove from list", "danger"),
    msg,
  );
  return form;
}

/** A new-password form; onSave(password, current) resolves to an error message or "". */
export function passwordForm(label, withCurrent, onSave) {
  const cur = withCurrent ? password("Current password") : null;
  const pw = password("New password");
  const again = password("Repeat it");
  pw.minLength = 6;
  const msg = h("p", { className: "msg" });
  const form = h(
    "form",
    {
      onsubmit: async (e) => {
        e.preventDefault();
        if (pw.value !== again.value) {
          msg.textContent = "The passwords don't match.";
          return;
        }
        form.inert = true;
        msg.textContent = "Saving…";
        msg.textContent = await onSave(pw.value, cur?.value);
        form.inert = false;
        if (!msg.textContent) form.reset();
      },
    },
    cur,
    pw,
    again,
    h("button", {}, label),
    msg,
  );
  return form;
}
