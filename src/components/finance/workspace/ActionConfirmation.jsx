import { createContext, useContext, useRef, useState } from "react";

export const ConfirmationContext = createContext(null);
export function useActionConfirmation() {
  return useContext(ConfirmationContext);
}

export function useReview() {
  const [review,setReview] = useState(null);
  const pending = useRef(null);
  const confirm = (message) => new Promise(resolve => {
    if (pending.current) return resolve(false);
    pending.current = resolve;
    setReview(message);
  });
  function answer(value) {
    const resolve = pending.current;
    pending.current = null;
    setReview(null);
    resolve?.(value);
  }
  return { review, confirm, answer };
}
