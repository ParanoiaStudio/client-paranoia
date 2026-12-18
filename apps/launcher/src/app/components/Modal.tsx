/**
 * Fenêtre modale accessible : fond, fermeture par Échap/clic extérieur, titre.
 */
import { ReactNode, useEffect, useId, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: string;
  maxWidth?: string;
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Clavier d'une boîte de dialogue : focus à l'ouverture puis rendu, Tab piégé, Échap. */
export function useDialog(isOpen: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  // onClose change à chaque rendu (statut du jeu relu chaque seconde) : le focus ne doit pas en dépendre.
  const close = useRef(onClose);
  close.current = onClose;
  // Lu pendant le rendu : un autoFocus passe avant les effets.
  const previous = useRef<Element | null>(null);
  if (!isOpen) previous.current = null;
  else previous.current ??= document.activeElement;

  useEffect(() => {
    if (!isOpen) return;
    const opener = previous.current;
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close.current();
      const node = ref.current;
      if (e.key !== "Tab" || !node) return;
      const active = document.activeElement;
      if (active !== document.body && !node.contains(active)) return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (active === edge || active === node || active === document.body) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    }

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [isOpen]);

  return ref;
}

export function Modal({ isOpen, onClose, children, title, maxWidth = "max-w-5xl" }: ModalProps) {
  const dialogRef = useDialog(isOpen, onClose);
  const titleId = useId();

  useEffect(() => {
    document.body.style.overflow = isOpen ? "hidden" : "auto";
    return () => {
      document.body.style.overflow = "auto";
    };
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-8">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />
          
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className={`relative z-10 w-full ${maxWidth} max-h-[90vh] overflow-hidden rounded-2xl border border-divider bg-ground shadow-2xl flex flex-col`}
          >
            {title && (
              <div className="flex items-center justify-between border-b border-well p-4 bg-surface">
                <h2 id={titleId} className="text-xl font-medium text-ink">{title}</h2>
                <button
                  onClick={onClose}
                  className="rounded-md p-2 hover:bg-well transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                  aria-label="Fermer"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6 6 18"/><path d="m6 6 12 12"/>
                  </svg>
                </button>
              </div>
            )}
            {!title && (
              <button
                onClick={onClose}
                className="absolute top-4 right-4 z-20 rounded-md p-2 bg-surface/80 hover:bg-well transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                aria-label="Fermer"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 6 6 18"/><path d="m6 6 12 12"/>
                </svg>
              </button>
            )}
            
            <div className="flex-1 overflow-y-auto p-6 bg-ground">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
