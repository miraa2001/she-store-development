import { useEffect, useRef } from "react";
import "./feedback.css";

// The browser's modal layer also traps focus above existing purchase/payment dialogs.
export function useFeedback(preview) {
  const pending = useRef(null);
  useEffect(() => () => pending.current?.(false), []);

  function show(message, question) {
    if (!preview) return question ? window.confirm(message) : window.alert(message);
    if (pending.current) return Promise.resolve(false);
    return new Promise(resolve => {
      const dialog = document.createElement("dialog");
      dialog.dir = "rtl";
      dialog.className = "ss-feedback";
      dialog.setAttribute("aria-labelledby","ss-feedback-heading");
      dialog.setAttribute("aria-describedby","ss-feedback-message");
      const title = document.createElement("h2");
      title.id = "ss-feedback-heading";
      title.textContent = question ? "تأكيد العملية" : "تعذّر إتمام العملية";
      const body = document.createElement("p");
      body.id = "ss-feedback-message";
      body.textContent = message;
      const footer = document.createElement("footer");
      const finish = accepted => {
        if (pending.current !== finish) return;
        pending.current = null;
        dialog.close();
        dialog.remove();
        resolve(accepted);
      };
      pending.current = finish;
      function button(label, accepted) {
        const control = document.createElement("button");
        control.type = "button";
        control.textContent = label;
        control.onclick = () => finish(accepted);
        footer.append(control);
      }
      button(question ? "إلغاء" : "حسناً", false);
      if (question) button("تأكيد", true);
      dialog.addEventListener("cancel", e => { e.preventDefault(); finish(false); });
      dialog.onkeydown = e => e.stopPropagation();
      dialog.append(title,body,footer);
      document.body.append(dialog);
      dialog.showModal();
    });
  }
  return { notify: message => show(message,false), ask: message => show(message,true) };
}
