/**
 * Interrupteur accessible (role="switch") avec libellé et description.
 */
type ToggleSwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  id: string;
};

export function ToggleSwitch({ checked, onChange, label, description, id }: ToggleSwitchProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="flex flex-col">
        <label htmlFor={id} className="text-sm font-medium text-ink cursor-pointer select-none">
          {label}
        </label>
        {description && (
          <span className="text-xs text-neutral-400 mt-0.5 select-none leading-relaxed">
            {description}
          </span>
        )}
      </div>
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border border-divider transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${checked ? "bg-accent" : "bg-well"}`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full shadow-sm transition duration-200 ease-in-out ${checked ? "translate-x-5 bg-ink" : "translate-x-0 bg-neutral-400"}`}
        />
      </button>
    </div>
  );
}