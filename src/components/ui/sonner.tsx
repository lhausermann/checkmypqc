import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      toastOptions={{ classNames: { toast: "rounded-xl border bg-card text-foreground shadow-md", description: "text-muted-foreground" } }}
    />
  );
}
