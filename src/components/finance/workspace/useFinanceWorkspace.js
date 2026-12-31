import { useCallback, useEffect, useRef, useState } from "react";
import { fetchFinanceWorkspace } from "../../../lib/financeWorkspace";

export function useFinanceWorkspace(enabled) {
  const [state, setState] = useState({ data: null, loading: false, error: "" });
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    if (!enabled) return;
    const current = ++generation.current;
    setState((previous) => ({ ...previous, loading: true, error: "" }));
    try {
      const data = await fetchFinanceWorkspace();
      if (generation.current === current) setState({ data, loading: false, error: "" });
    } catch (error) {
      if (generation.current === current) setState({ data: null, loading: false, error: error.message || "تعذر تحميل البيانات المالية." });
    }
  }, [enabled]);
  useEffect(() => { refresh(); return () => { generation.current++; }; }, [refresh]);
  return { ...state, refresh };
}
