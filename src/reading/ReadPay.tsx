import { type ComponentType, useState } from "react";
import { usePay } from "../storage/usePay";

/**
 * The way in: one small link below the flow, off the first screen, which can't hold any more (first-visit.spec.ts).
 * Everything behind it loads when it's pressed, so the first load stays as it was.
 */
export function ReadPay({ onAdded }: { onAdded: () => void }) {
  const [Reader, setReader] = useState<ComponentType<{ onClose: (added: number) => void }>>();
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [added, setAdded] = useState(0);
  const { hasData } = usePay();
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
    <div className="home-foot read-pay">
      <button type="button" className="home-link" onClick={open}>
        Fill in from a paystub or offer letter
      </button>
      <p role="status">
        {message}
        {/* Not after they clear it. */}
        {hasData && added > 0 && `Added ${added} ${added === 1 ? "value" : "values"} to your pay.`}
      </p>
      {isOpen && Reader && (
        <Reader
          onClose={(count) => {
            setIsOpen(false);
            setAdded(count);
            if (!count) return;
            onAdded();
            // What they came to see is at the top.
            scrollTo({ top: 0, behavior: "instant" });
          }}
        />
      )}
    </div>
  );
}
