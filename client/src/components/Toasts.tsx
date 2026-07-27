"use client";

export interface Toast {
  id: number;
  message: string;
}

export default function ToastStack({ toasts }: { toasts: Toast[] }) {
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto rounded-lg bg-black/90 px-4 py-2 text-sm text-white shadow-lg dark:bg-white/90 dark:text-black"
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
}
