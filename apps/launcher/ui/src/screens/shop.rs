//! Boutique : pas encore ouverte.

use crate::icons::Icon;
use crate::widgets::ScreenHeader;
use leptos::prelude::*;

#[component]
pub fn ShopScreen() -> impl IntoView {
    view! {
        <div class="flex min-h-0 flex-1 flex-col items-start gap-4 overflow-auto p-6">
            <ScreenHeader title="Boutique" subtitle="Capes et objets cosmétiques Paranoia."/>
            <div class="elev-sm flex items-center gap-3 rounded-lg border-2 border-divider bg-surface p-4">
                <Icon name="Storefront" class="size-[26px] shrink-0 text-accent-300"/>
                <span class="flex flex-col gap-px">
                    <span class="text-[15px] font-semibold">"Bientôt disponible"</span>
                    <span class="text-[13px] text-neutral-300">"La boutique n'est pas encore ouverte."</span>
                </span>
            </div>
        </div>
    }
}
