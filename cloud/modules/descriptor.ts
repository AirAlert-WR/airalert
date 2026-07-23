/**
 * Modul-Deskriptor — der neutrale Kontrakt, den jedes `module.ts` exportiert,
 * plus der generische Validator für harte Cross-Modul-Plattform-Kopplungen.
 *
 * Damit stehen die Kopplungsregeln **deklarativ am Modul** (`requiresPlatform`),
 * nicht mehr imperativ als `instanceof`-Prüfungen in der Komposition. Kein
 * Framework-Import — nur der Plattform-Namensraum aus `shared`.
 */
import type { Platform } from "@airalert/shared/targets.ts";

/**
 * Harte Kopplung: läuft das besitzende Modul auf `when`, so muss das Modul
 * `module` auf `requires` laufen — sonst scheitert die Komposition mit `reason`.
 */
export interface PlatformRequirement {
    module: string;
    when: Platform;
    requires: Platform;
    reason: string;
}

/** Der Kontrakt eines Moduls gegenüber der Sammlung. */
export interface ModuleDescriptor {
    name: string;
    platforms: Platform[];
    default: Platform;
    provides: readonly string[];
    /** Deklarative Cross-Modul-Plattform-Regeln (siehe {@link PlatformRequirement}). */
    requiresPlatform?: PlatformRequirement[];
}

/**
 * Prüft alle `requiresPlatform`-Regeln gegen die gewählte Plattformbelegung und
 * wirft mit dem hinterlegten `reason`, sobald eine Regel verletzt ist — **vor**
 * jeder Ressourcen-Konstruktion. Ersetzt die früheren `instanceof`-Prüfungen;
 * verletzte Kombinationen und der Wortlaut der Gründe bleiben unverändert.
 */
export function validatePlatformConstraints(
    descriptors: readonly ModuleDescriptor[],
    chosen: Readonly<Record<string, Platform>>,
): void {
    for (const descriptor of descriptors) {
        for (const rule of descriptor.requiresPlatform ?? []) {
            if (chosen[descriptor.name] === rule.when && chosen[rule.module] !== rule.requires) {
                throw new Error(rule.reason);
            }
        }
    }
}
