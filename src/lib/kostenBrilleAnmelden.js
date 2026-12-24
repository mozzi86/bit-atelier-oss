// kostenBrilleAnmelden.js — registers the cost source of the BIM studio's cost lens ("Kosten-Brille", user 23.12.2026).
//
// The lens is drawn in @designer, its amounts come from the document chain in @ava, and @designer may not import @ava. Only the app
// root may — so it registers an async loader at @core/lib/kostenQuelle.js. The dynamic import keeps the chain out of the entry chunk:
// it loads the first time somebody switches the lens on.
//
// In:  nothing (side effect on import). Out: registration in @core/lib/kostenQuelle.
import { registriereKostenQuelle } from "@core/lib/kostenQuelle";

registriereKostenQuelle(() => import("@ava/lib/kostenBrilleDaten").then((m) => m.KOSTEN_QUELLE));
