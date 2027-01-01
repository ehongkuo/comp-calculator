import { type ComponentType, useState } from "react";
import { usePay } from "../storage/usePay";

/**
 * The way in: one small link, under the opening questions and then below the flow.
 * Everything behind it loads when it's pressed, so the first load stays as it was.
 */
export function ReadPay({ onAdded }: { onAdded: () => void }) {
  const [Reader, setReader] =
    useState<ComponentType<{ onClose: (added: number, isTyping: boolean) => void }>>();
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [added, setAdded] = useState(0);
  const { hasData, record } = usePay();
  const hasSalary = record.jobs[0]?.pay.some((p) => p.kind === "salary");
  const open = async () => {
    setMessage("");
    setAdded(0);
    try {
      const { Reader } = await import("./Reader");
      setReader(() => Reader);
      setIsOpen(true);
    } catch {
      setMessage("That didn’t load. Check your connection and try again.");
    }
  };
  return (
    <div className="read-pay">
      <button type="button" className="home-link" onClick={open}>
        Fill in from a paystub or offer letter
      </button>
      <p role="status">
        {message}
        {/* Not after they clear it. */}
        {hasData &&
          added > 0 &&
          `Added ${added} ${added === 1 ? "value" : "values"} to your pay.${hasSalary ? "" : " Enter your salary to see your own result."}`}
      </p>
      {isOpen && Reader && (
        <Reader
          onClose={(count, isTyping) => {
            setIsOpen(false);
            setAdded(count);
            if (count) onAdded();
            if (!count && !isTyping) return;
            // What they came to see, or where to type, is at the top.
            scrollTo({ top: 0, behavior: "instant" });
            // Without a salary and state the page still asks for them, so that's what to answer next.
            const next = isTyping || !document.querySelector("[data-own]");
            const place = next
              ? ".opening input, .basics input, [data-edit=salary]"
              : "#money-flow-title";
            document.querySelector<HTMLElement>(place)?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}
