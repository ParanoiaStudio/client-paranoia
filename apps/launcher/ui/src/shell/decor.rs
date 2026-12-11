//! Décors de saison (Halloween), affichés par le CSS selon `data-theme`.

use leptos::prelude::*;

const RAYONS: [f64; 4] = [34.0, 62.0, 92.0, 124.0];
const ANGLES: [f64; 5] = [0.0, 22.5, 45.0, 67.5, 90.0];

fn point(r: f64, angle: f64) -> (f64, f64) {
    let rad = angle.to_radians();
    (r * rad.cos(), r * rad.sin())
}

fn fils(r: f64) -> String {
    ANGLES
        .windows(2)
        .map(|w| {
            let (x1, y1) = point(r, w[0]);
            let (x2, y2) = point(r, w[1]);
            let (cx, cy) = point(r * 0.86, (w[0] + w[1]) / 2.0);
            format!("M{x1} {y1} Q{cx} {cy} {x2} {y2}")
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[component]
pub fn ToileDAraignee(#[prop(into, optional)] class: String) -> impl IntoView {
    let rayons = ANGLES.map(|a| {
        let (x, y) = point(RAYONS[3], a);
        view! { <path d=format!("M0 0 L{x} {y}")/> }
    });
    let cercles = RAYONS.map(|r| view! { <path d=fils(r)/> });
    view! {
        <svg aria-hidden="true" class=format!("decor-saison pointer-events-none absolute {class}") viewBox="0 0 130 130" fill="none">
            <g stroke="currentColor" stroke-width="1" stroke-linecap="round" opacity="0.4">{rayons.to_vec()}{cercles.to_vec()}</g>
        </svg>
    }
}

const AILE: &str = "M34.2 9.4C41.6 3.4 51 .6 61.4 2.6c-.9 5.4-3.6 10.2-8.2 14.4-1.9-3.6-2.7-6.6-2.4-9-2.5 5-5.6 8.6-9.2 11-1.2-3.6-1.6-6.7-1.3-9.3-2.2 4-4.3 6.7-6.1 8.1Z";

#[component]
fn ChauveSouris(class: &'static str, delay: &'static str) -> impl IntoView {
    view! {
        <svg aria-hidden="true" class=format!("chauve-souris pointer-events-none absolute {class}") style=format!("animation-delay: {delay}") viewBox="0 0 64 24" fill="currentColor">
            <path d="M32 7c1.8 0 3 1.5 3 3.6 0 2.7-1.2 5.5-3 7.7-1.8-2.2-3-5-3-7.7C29 8.5 30.2 7 32 7Z"/>
            <path d="M29.9 8.1 27.6 2.4l3.5 3ZM34.1 8.1l2.3-5.7-3.5 3Z"/>
            <path d=AILE/>
            <path d=AILE transform="matrix(-1 0 0 1 64 0)"/>
        </svg>
    }
}

#[component]
pub fn LuneEtChauvesSouris() -> impl IntoView {
    view! {
        <div aria-hidden="true" class="decor-saison pointer-events-none absolute inset-y-0 right-0 w-[620px] overflow-hidden">
            <div class="absolute right-[238px] top-0 size-[236px] rounded-full opacity-40"
                style="background: radial-gradient(circle, var(--color-accent-400) 0%, color-mix(in srgb, var(--color-accent-600) 55%, transparent) 38%, transparent 70%)"></div>
            <div class="absolute right-[286px] top-[40px] size-[132px] rounded-full bg-accent-300 opacity-85 shadow-[0_0_44px_2px_color-mix(in_srgb,var(--color-accent-500)_70%,transparent)]">
                <span class="absolute left-[26px] top-[34px] size-[26px] rounded-full bg-accent-400 opacity-60"></span>
                <span class="absolute left-[72px] top-[22px] size-[16px] rounded-full bg-accent-400 opacity-50"></span>
                <span class="absolute left-[54px] top-[82px] size-[20px] rounded-full bg-accent-400 opacity-45"></span>
            </div>
            <ChauveSouris class="right-[262px] top-[28px] w-[52px] text-ground" delay="0s"/>
            <ChauveSouris class="right-[392px] top-[96px] w-[36px] text-ground opacity-90" delay="-7s"/>
            <ChauveSouris class="right-[330px] top-[158px] w-[26px] text-ground opacity-70" delay="-13s"/>
        </div>
    }
}

#[component]
pub fn Citrouille(#[prop(into, optional)] class: String) -> impl IntoView {
    view! {
        <svg aria-hidden="true" class=format!("decor-saison pointer-events-none {class}") viewBox="0 0 32 32" fill="none">
            <path d="M16 9c0-3 .6-5.2 2.6-6.4" stroke="var(--color-accent-700)" stroke-width="2.4" stroke-linecap="round"/>
            <ellipse cx="10.5" cy="19.5" rx="7.5" ry="9.5" fill="var(--color-accent-600)"/>
            <ellipse cx="21.5" cy="19.5" rx="7.5" ry="9.5" fill="var(--color-accent-600)"/>
            <ellipse cx="16" cy="19.5" rx="9" ry="9.5" fill="var(--color-accent-400)"/>
            <path d="M12.6 16.4 9.5 20.2h5.2ZM19.4 16.4l3.1 3.8h-5.2Z" fill="var(--color-ground)"/>
            <path d="M10.6 23.1h10.8c-.7 2.2-2.6 3.5-5.4 3.5s-4.7-1.3-5.4-3.5Z" fill="var(--color-ground)"/>
            <path d="M13.4 23.1v1.9h1.4v-1.9Zm3.8 0v1.9h1.4v-1.9Z" fill="var(--color-accent-400)"/>
        </svg>
    }
}
