// "Get yours": the drop-down menus and the snippet they write.

import { $, reduced } from "./context.js";
import { press } from "./indicators.js";

/** Material dropdowns, in place of the browser's: each `.tf.pick` gets a field-like button and a menu. The <select> is
    kept (hidden), and gets the value and the input and change events, so the rest of the page works as before. Arrow
    keys, Home and End, Enter or Space, typing to jump, Escape and Tab all behave as a native select does. */
export function dropdowns() {
  const CHECK = '<svg class="menu-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>';
  const CARET = '<svg class="tf-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5z"/></svg>';
  let openFn = null;
  document.querySelectorAll(".tf.pick").forEach((tf) => {
    const select = tf.querySelector("select"), label = tf.querySelector(".tf-label"), id = select.id;
    const options = [...select.options];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tf-select";
    btn.setAttribute("role", "combobox");
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", `${id}-menu`);
    btn.setAttribute("aria-labelledby", `${id}-label ${id}-value`);
    const value = document.createElement("span");
    value.className = "tf-value";
    value.id = `${id}-value`;
    btn.append(value);
    btn.insertAdjacentHTML("beforeend", CARET);
    const menu = document.createElement("ul");
    menu.className = "menu";
    menu.id = `${id}-menu`;
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-labelledby", `${id}-label`);
    const items = options.map((o, i) => {
      const li = document.createElement("li");
      li.className = "menu-item";
      li.id = `${id}-opt${i}`;
      li.setAttribute("role", "option");
      li.style.setProperty("--i", String(i));
      li.innerHTML = `<span>${o.textContent}</span>${CHECK}`;
      menu.append(li);
      return li;
    });
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");
    tf.classList.add("enhanced");
    label.after(btn, menu);

    let active = select.selectedIndex, typed = "", typedAt = 0;
    const show = () => {
      value.textContent = options[select.selectedIndex]?.textContent ?? "";
      items.forEach((li, i) => li.setAttribute("aria-selected", String(i === select.selectedIndex)));
    };
    const mark = (i) => {
      active = Math.max(0, Math.min(items.length - 1, i));
      items.forEach((li, n) => li.classList.toggle("active", n === active));
      btn.setAttribute("aria-activedescendant", items[active].id);
      items[active].scrollIntoView({ block: "nearest" });
    };
    const isOpen = () => tf.classList.contains("open");
    const close = (refocus = true) => {
      if (!isOpen()) return;
      tf.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
      btn.removeAttribute("aria-activedescendant");
      items.forEach((li) => li.classList.remove("active"));
      if (openFn === close) openFn = null;
      if (refocus) btn.focus({ preventScroll: true });
    };
    const open = () => {
      if (isOpen()) return;
      openFn?.(false);
      tf.classList.add("open");
      btn.setAttribute("aria-expanded", "true");
      openFn = close;
      mark(select.selectedIndex);
      // The list always opens downward. Near the bottom of the screen the page moves up to make room for it, never so far that
      // the field itself leaves the screen. (offsetHeight is the full size; the opening animation's scale does not shrink it.)
      const r = btn.getBoundingClientRect(), over = Math.min(r.bottom + 6 + menu.offsetHeight + 12 - innerHeight, r.top - 96);
      if (over > 0) scrollBy({ top: over, behavior: reduced ? "instant" : "smooth" });
    };
    const choose = (i) => {
      const changed = i !== select.selectedIndex;
      select.selectedIndex = i;
      show();
      close();
      if (changed) for (const type of ["input", "change"]) select.dispatchEvent(new Event(type, { bubbles: true }));
    };

    btn.addEventListener("click", () => (isOpen() ? close() : open()));
    // Pressing an option must not steal focus from the button, or the menu would close before the click lands.
    menu.addEventListener("pointerdown", (e) => e.preventDefault());
    menu.addEventListener("click", (e) => { const li = e.target.closest(".menu-item"); if (li) choose(items.indexOf(li)); });
    menu.addEventListener("pointermove", (e) => { const li = e.target.closest(".menu-item"); if (li && e.pointerType === "mouse") mark(items.indexOf(li)); });
    btn.addEventListener("blur", () => close(false));
    btn.addEventListener("keydown", (e) => {
      const k = e.key;
      if (k === "ArrowDown" || k === "ArrowUp") {
        e.preventDefault();
        if (!isOpen()) open();
        else mark(active + (k === "ArrowDown" ? 1 : -1));
      } else if (k === "Home" || k === "End") {
        if (isOpen()) { e.preventDefault(); mark(k === "Home" ? 0 : items.length - 1); }
      } else if (k === "Enter" || k === " ") {
        e.preventDefault();
        if (isOpen()) choose(active); else open();
      } else if (k === "Escape") {
        if (isOpen()) { e.preventDefault(); e.stopPropagation(); close(); }
      } else if (k === "Tab") {
        close(false);
      } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Typing jumps to the next option that starts with what was typed.
        const now = performance.now();
        typed = now - typedAt > 600 ? k.toLowerCase() : typed + k.toLowerCase();
        typedAt = now;
        const from = typed.length === 1 ? active + 1 : active;
        const hit = [...options.keys()].map((n) => (n + from) % options.length).find((n) => options[n].textContent.toLowerCase().startsWith(typed));
        if (hit !== undefined) { if (!isOpen()) open(); mark(hit); }
      }
    });
    select.addEventListener("input", show);
    show();
  });
  // A press anywhere else closes the open menu.
  document.addEventListener("pointerdown", (e) => { if (openFn && !e.target.closest(".tf.open")) openFn(false); });
}

export function generator() {
  let format = "html";
  const pre = $("snippet");
  let morphing = 0, current = "", morphed = false;
  /** Puts a new snippet in the box: the text fades out, the box eases to the new text's height (so what is below it
      glides, never jumps) and the new text fades in. Only the text fades, never the box. A newer call takes over. */
  const morph = async (next) => {
    if (reduced || !pre.isConnected || pre.textContent === next) { pre.textContent = next; return; }
    morphed = true;
    const id = ++morphing, from = pre.getBoundingClientRect().height, ink = "var(--md-on-surface)";
    pre.getAnimations().forEach((a) => a.cancel());
    pre.style.overflow = "hidden";
    pre.style.height = `${from}px`;
    const out = pre.animate([{ color: ink }, { color: "transparent" }], { duration: 110, easing: "cubic-bezier(0.3, 0, 0.8, 0.15)", fill: "forwards" });
    await out.finished.catch(() => {});
    if (id !== morphing) { out.cancel(); return; }
    pre.textContent = next;
    pre.style.height = "auto";
    const to = pre.getBoundingClientRect().height;
    pre.style.height = `${from}px`;
    pre.animate([{ color: "transparent" }, { color: ink }], { duration: 300, delay: 60, easing: "cubic-bezier(0.05, 0.7, 0.1, 1)", fill: "backwards" });
    out.cancel();
    const grow = pre.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 380, easing: "cubic-bezier(0.05, 0.7, 0.1, 1)" });
    pre.style.height = `${to}px`;
    await grow.finished.catch(() => {});
    if (id === morphing) { pre.style.height = ""; pre.style.overflow = ""; }
  };
  const update = (animate = false) => {
    let base = $("f-worker").value.trim().replace(/\/+$/, "") || "https://ode.your-account.workers.dev";
    if (!/^https?:\/\//i.test(base)) base = `https://${base}`;
    const user = $("f-user").value.trim() || "your-name";
    const p = new URLSearchParams({ user });
    if ($("f-theme").value !== "expressive") p.set("theme", $("f-theme").value);
    if ($("f-style").value !== "content") p.set("scheme", $("f-style").value);
    if ($("f-mode").value !== "auto") p.set("mode", $("f-mode").value);
    if ($("f-recent").value !== "0" && $("f-theme").value === "expressive") p.set("recent", $("f-recent").value);
    const src = `${base}/api/now?${p}`;
    // Where a click leads: the listener's profile (the default), or whatever song the card shows. The Worker sends the visitor on, so
    // the profile is the right one for the deployment's provider (ListenBrainz or Last.fm) without the page having to know which.
    const to = $("f-link").value;
    const href = to === "none" ? "" : `${base}/api/go?${new URLSearchParams({ user, to })}`;
    const height = $("f-theme").value === "minimal" ? 87 : 150;
    const img = `<img src="${src}" alt="${user} now playing" width="480" height="${height}">`;
    const text = format === "html"
      ? (href ? `<a href="${href}">${img}</a>` : img)
      : (href ? `[![${user} now playing](${src})](${href})` : `![${user} now playing](${src})`);
    current = text;
    if (animate) morph(text);
    else {
      // Typing: at once, and it ends any morph in flight (a morph that was mid-way must not leave the text faded out).
      morphing++;
      if (morphed) pre.getAnimations().forEach((a) => a.cancel()); // (asking before any morph has run would make the browser lay the section out)
      pre.style.height = "";
      pre.style.overflow = "";
      pre.textContent = text;
    }
  };
  // Typing updates the snippet at once (animating every keystroke would flicker); a choice (a menu, the format
  // switch) morphs it.
  ["f-worker", "f-user"].forEach((id) => $(id).addEventListener("input", () => update()));
  ["f-theme", "f-style", "f-mode", "f-link", "f-recent"].forEach((id) => $(id).addEventListener("change", () => update(true)));
  $("format-group").addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    press($("format-group"), btn);
    format = btn.dataset.format;
    update(true);
  });

  // Copy: the button answers the tap at once (a check, "Copied", a pop), without waiting for the clipboard; if that then fails,
  // it takes it back and says what to do.
  let reset = 0;
  const show = (done) => {
    $("copy").classList.toggle("done", done);
    $("copy-label").textContent = done ? "Copied" : "Copy snippet";
  };
  $("copy").addEventListener("click", async () => {
    clearTimeout(reset);
    $("copied").textContent = "";
    show(true);
    if (!reduced) $("copy").animate?.([{ scale: "0.93" }, { scale: "1.06", offset: 0.55 }, { scale: "1" }], { duration: 260, easing: "ease-out" });
    reset = setTimeout(() => show(false), 2000);
    try {
      await navigator.clipboard.writeText(current);
    } catch {
      clearTimeout(reset);
      show(false);
      $("copied").textContent = "Select the text and copy it";
      reset = setTimeout(() => ($("copied").textContent = ""), 2400);
    }
  });
  update();
}
