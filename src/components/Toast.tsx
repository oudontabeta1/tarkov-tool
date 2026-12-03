import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../i18n";

export interface ToastInput {
  text: string;
  /** a button on the toast, e.g. "Undo" */
  action?: { label: string; run: () => void };
  kind?: "info" | "error";
  /** stay until closed (errors are sticky by default) */
  sticky?: boolean;
}
interface Toast extends ToastInput {
  id: number;
}

const ToastContext = createContext<{ show: (t: ToastInput) => void }>({ show: () => {} });
export const useToast = () => useContext(ToastContext);

const LIFETIME_MS = 5000;

/** Small notifications stacked in the bottom-right corner. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const { tr } = useI18n();

  const close = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const show = useCallback(
    (t: ToastInput) => {
      const id = next.current++;
      setToasts((ts) => [...ts.slice(-4), { ...t, id }]);
      if (!(t.sticky ?? t.kind === "error")) setTimeout(() => close(id), LIFETIME_MS);
    },
    [close],
  );
  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind ?? "info"}`}>
            <span className="toast-text">{t.text}</span>
            {t.action && (
              <button
                className="toast-action"
                onClick={() => {
                  t.action!.run();
                  close(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button className="toast-x" title={tr("閉じる", "Close")} onClick={() => close(t.id)}>×</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
