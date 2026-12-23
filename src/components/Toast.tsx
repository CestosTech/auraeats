import { useEffect, useRef, useState } from "react";
import { useExit } from "../lib/motion";
import { Dialog } from "./Pickers";
import { Button } from "./forms";

// Short notices ("Order confirmed") and a yes/no question dialog.
let push: (text: string) => void = () => {};
export const toast = (text: string) => push(text);

type Ask = { title: string; body: string; yes: string; resolve: (ok: boolean) => void };
let ask: (a: Ask) => void = () => {};
export const confirmDialog = (title: string, body: string, yes = "Yes") =>
  new Promise<boolean>((resolve) => ask({ title, body, yes, resolve }));

function ToastItem({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useExit(ref, 200);
  return (
    <p ref={ref} className="fx-toast rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white shadow-lg">
      {text}
    </p>
  );
}

export function Toaster() {
  const [items, setItems] = useState<{ id: number; text: string }[]>([]);
  const [question, setQuestion] = useState<Ask | null>(null);
  useEffect(() => {
    push = (text) => {
      const id = Date.now() + Math.random();
      setItems((old) => [...old.slice(-2), { id, text }]);
      setTimeout(() => setItems((old) => old.filter((i) => i.id !== id)), 4500);
    };
    ask = setQuestion;
  }, []);
  const answer = (ok: boolean) => {
    question?.resolve(ok);
    setQuestion(null);
  };
  return (
    <>
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[80] flex flex-col items-center gap-2 px-4 md:bottom-6">
        {items.map((i) => (
          <ToastItem key={i.id} text={i.text} />
        ))}
      </div>
      {question && (
        <Dialog title={question.title} onClose={() => answer(false)}>
          <p className="text-sm text-muted">{question.body}</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button tone="secondary" onClick={() => answer(false)}>
              Not now
            </Button>
            <Button tone="danger" onClick={() => answer(true)}>
              {question.yes}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
