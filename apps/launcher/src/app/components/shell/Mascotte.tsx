/**
 * Le fantôme Paranoia, à moitié caché dans le coin inférieur droit de sa carte.
 * La carte doit être en `relative overflow-hidden`.
 * Il sort de sa cachette, flotte, cligne des yeux et suit la souris.
 */
import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";

export function Mascotte({ className }: { className: string }) {
	const racine = useRef<HTMLSpanElement>(null);

	useLayoutEffect(() => {
		const mm = gsap.matchMedia(racine);
		mm.add("(prefers-reduced-motion: no-preference)", () => {
			gsap.from("svg", { xPercent: 40, yPercent: 40, duration: 0.8, delay: 0.7, ease: "back.out(1.5)" });
			gsap.to(".corps", { x: -2, y: -3, duration: 1.7, ease: "sine.inOut", repeat: -1, yoyo: true });
			gsap.to(".oeil", { scaleY: 0.1, transformOrigin: "50% 50%", duration: 0.08, repeat: -1, yoyo: true, repeatDelay: 2.8, delay: 2 });

			const ex = gsap.quickTo(".yeux", "x", { duration: 0.4, ease: "power3" });
			const ey = gsap.quickTo(".yeux", "y", { duration: 0.4, ease: "power3" });
			const suivre = (e: PointerEvent) => {
				const r = racine.current!.getBoundingClientRect();
				ex(gsap.utils.clamp(-3, 3, (e.clientX - r.left - r.width / 2) / 80));
				ey(gsap.utils.clamp(-3, 3, (e.clientY - r.top - r.height / 2) / 80));
			};
			window.addEventListener("pointermove", suivre);
			return () => window.removeEventListener("pointermove", suivre);
		});
		return () => mm.revert();
	}, []);

	return (
		<span ref={racine} aria-hidden="true" className={`pointer-events-none absolute ${className}`}>
			<svg viewBox="0 0 100 100" className="size-full overflow-visible">
				<g className="corps">
					<path d="M10 68Q22 50 28 30Q48 0 72 26L94 70Q98 82 80 80Q72 100 58 86Q48 77 38 87Q22 99 20 80Q0 80 10 68Z" fill="#ffffff" />
					<g className="yeux" fill="#111111">
						<g className="oeil"><ellipse cx="49" cy="43" rx="6" ry="12" transform="rotate(-15 49 43)" /></g>
						<g className="oeil"><ellipse cx="67" cy="40" rx="6" ry="12" transform="rotate(-15 67 40)" /></g>
					</g>
				</g>
			</svg>
		</span>
	);
}
